import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const demo = `<!doctype html><html lang="en"><title>Atlas Browser Pilot</title>
<h1>Atlas Browser Pilot</h1>
<label for="sample">Demo name</label><input id="sample">
<button type="button" id="preview">Preview only</button>
<output id="result">Waiting for preview</output>
<script>
document.querySelector('#preview').addEventListener('click', () => {
  document.querySelector('#result').textContent =
    'Local preview: ' + document.querySelector('#sample').value;
});
</script></html>`;

const toolActions = [
  ["browser_navigate", { url: "http://fixture:8787/demo" }],
  ["browser_snapshot", {}],
  ["browser_type", { target: "#sample", text: "Atlas QA 42" }],
  ["browser_click", { target: "#preview" }],
  ["browser_snapshot", {}],
];

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/demo") {
    console.log("DEMO_GET");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(demo);
    return;
  }
  if (req.method === "GET" && req.url === "/v1/models") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({object:"list",data:[{id:"pilot-fixture",object:"model"}]}));
    return;
  }
  if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body;
  try { body = JSON.parse(Buffer.concat(chunks)); } catch {
    res.writeHead(400).end();
    return;
  }
  const messages = body.messages ?? [];
  const results = messages.filter(m => m.role === "tool");
  const events = body.tools?.map(t => t.function?.name).filter(Boolean) ?? [];
  const [name, args] = toolActions[results.length] ?? [];
  const granted = events.find(k => k === name || k.startsWith(name + "_"));
  const verified = !name && JSON.stringify(results.at(-1)?.content).includes("Local preview: Atlas QA 42");
  let final;
  if (name && granted) {
    console.log("PILOT_TOOL", results.length, granted);
    final = { tool_calls: [{ index:0, id:"call_pilot_" + results.length, type:"function", function:{ name: granted, arguments:JSON.stringify(args) } }] };
  } else {
    final = { content: verified ? "PILOT PASS: Local preview: Atlas QA 42" : "PILOT NOT VERIFIED: required Playwright result or tool was missing." };
    console.log("PILOT_OUTCOME", verified, "tool_results", results.length, "available", events.join(","));
  }
  const finish_reason = final.tool_calls ? "tool_calls" : "stop";
  const common = { id:"chatcmpl-atlas-" + randomUUID(), model:body.model, created:Math.floor(Date.now()/1000) };
  if (body.stream) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    const send = (delta, finish=null) => res.write("data: " + JSON.stringify({...common,object:"chat.completion.chunk",choices:[{index:0,delta,finish_reason:finish}]}) + "\n\n");
    send({role:"assistant"});
    send(final);
    send({},finish_reason);
    res.end("data: [DONE]\n\n");
  } else {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({...common,object:"chat.completion",choices:[{index:0,message:{role:"assistant",content:null,...final},finish_reason}]}));
  }
}).listen(8787, "0.0.0.0");
