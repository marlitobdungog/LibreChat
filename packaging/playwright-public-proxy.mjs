import { createServer, request } from 'node:http';
import { createConnection } from 'node:net';
import { publicAddress, website } from './playwright-public-policy.mjs';

const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
  const fail = (status) => {
    if (!res.headersSent) res.writeHead(status);
    res.end();
  };
  if (!['GET', 'HEAD'].includes(req.method) || req.headers.upgrade ||
      req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) return fail(405);
  let url, ip;
  try {
    url = website(req.url);
    if (url.protocol !== 'http:') return fail(403);
    ip = await publicAddress(url);
  } catch { return fail(403); }
  const headers = { host: url.host };
  for (const key of ['accept', 'accept-encoding', 'accept-language', 'user-agent', 'if-none-match', 'if-modified-since']) {
    if (typeof req.headers[key] === 'string') headers[key] = req.headers[key];
  }
  // Dial the already-validated numeric address, not the hostname.
  const target = request({ hostname: ip, port: 80, method: req.method, path: url.pathname + url.search, headers }, (upstream) => {
    const responseHeaders = { ...upstream.headers };
    for (const key of ['connection', 'proxy-authenticate', 'proxy-authorization', 'keep-alive', 'transfer-encoding', 'upgrade', 'set-cookie']) delete responseHeaders[key];
    res.writeHead(upstream.statusCode, responseHeaders);
    upstream.pipe(res);
  });
  target.setTimeout(20000, () => target.destroy());
  target.on('error', () => fail(502));
  res.on('close', () => target.destroy());
  target.end();
});
server.on('connect', async (req, client, head) => {
  const fail = (status) => client.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  client.on('error', () => client.destroy());
  let ip;
  try {
    if (!/^[a-zA-Z0-9.-]+:443$/.test(req.url)) return fail('403 Forbidden');
    ip = await publicAddress('https://' + req.url);
  } catch { return fail('403 Forbidden'); }
  if (client.destroyed) return;
  const remote = createConnection({ host: ip, port: 443, family: 4 });
  const deadline = setTimeout(() => { remote.destroy(); client.destroy(); }, 60000);
  deadline.unref();
  client.on('close', () => { clearTimeout(deadline); remote.destroy(); });
  remote.on('error', () => client.destroy());
  remote.on('close', () => client.destroy());
  remote.once('connect', () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) remote.write(head);
    client.pipe(remote).pipe(client);
  });
});
server.on('upgrade', (_req, socket) => socket.destroy());
server.maxConnections = 100;
server.listen(8933, '0.0.0.0');
