import { createServer } from 'node:http';

const allowed = new Set(['browser_navigate', 'browser_snapshot', 'browser_click', 'browser_type', 'browser_press_key', 'browser_close']);
const origins = new Set((process.env.PLAYWRIGHT_ORIGINS ?? '').split(';').filter(Boolean).map((origin) => {
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw Error('Use exact HTTP(S) origins without paths or trailing slashes');
  return origin;
}));
if (!origins.size) throw Error('No permitted browser origin configured');
const upstream = 'http://playwright-mcp:8931/mcp';
const maxBody = 256 * 1024;
const pass = new Set(['initialize', 'notifications/initialized', 'notifications/cancelled', 'ping', 'tools/list', 'tools/call']);

function reply(res, status, object) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(object));
}
function failure(res, id, message) {
  reply(res, 200, { jsonrpc: '2.0', id, error: { code: -32602, message } });
}
function prune(message) {
  if (Array.isArray(message?.result?.tools)) {
    message.result.tools = message.result.tools.filter(({ name }) => allowed.has(name));
  }
  return message;
}
const server = createServer(async (req, res) => {
  try {
    if (req.url !== '/mcp' || !['POST', 'DELETE'].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    let body;
    let list = false;
    if (req.method === 'POST') {
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
        return reply(res, 415, { error: 'Expected application/json' });
      }
      const parts = [];
      let size = 0;
      for await (const part of req) {
        size += part.length;
        if (size > maxBody) return reply(res, 413, { error: 'Request too large' });
        parts.push(part);
      }
      try { body = JSON.parse(Buffer.concat(parts)); }
      catch { return reply(res, 400, { error: 'Invalid JSON' }); }
      if (body?.jsonrpc !== '2.0' || !pass.has(body?.method)) {
        return failure(res, body?.id ?? null, 'MCP method is not permitted');
      }
      if (body.method === 'tools/call') {
        const { name, arguments: args } = body.params ?? {};
        if (!allowed.has(name)) return failure(res, body.id ?? null, 'Browser tool is not permitted');
        if (name === 'browser_navigate') {
          let url;
          try { url = new URL(args?.url); } catch { return failure(res, body.id ?? null, 'Invalid browser URL'); }
          if (url.username || url.password || !origins.has(url.origin)) {
            return failure(res, body.id ?? null, 'Browser origin is not permitted');
          }
        }
      }
      list = body.method === 'tools/list';
    }
    const headers = { accept: 'application/json, text/event-stream' };
    for (const name of ['mcp-session-id', 'mcp-protocol-version']) {
      if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
    }
    if (body) headers['content-type'] = 'application/json';
    const result = await fetch(upstream, { method: req.method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(90000) });
    const chosen = {};
    for (const name of ['content-type', 'mcp-session-id', 'mcp-protocol-version']) {
      if (result.headers.has(name)) chosen[name] = result.headers.get(name);
    }
    let payload = result.body ? await result.text() : '';
    if (list && result.ok && payload) {
      if (chosen['content-type']?.includes('text/event-stream')) {
        payload = payload.replace(/^data: ?(.+)$/gm, (_, json) => 'data: ' + JSON.stringify(prune(JSON.parse(json))));
      } else {
        payload = JSON.stringify(prune(JSON.parse(payload)));
      }
    }
    res.writeHead(result.status, chosen).end(payload);
  } catch {
    if (!res.headersSent) reply(res, 502, { error: 'Playwright MCP unavailable' });
    else res.end();
  }
});
server.listen(8932, '0.0.0.0');
