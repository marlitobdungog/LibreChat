import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = 'http://localhost:18380';
const email = 'atlas-pilot@example.test';
const password = 'AtlasLocalPilot-42!NoProduction';
const send = (path, {method = 'GET', body, token} = {}) => fetch(base + path, {
  method,
  headers: { 'User-Agent': 'Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36', ...(body ? {'Content-Type':'application/json'} : {}), ...(token ? {Authorization:'Bearer ' + token} : {}) },
  body: body ? JSON.stringify(body) : undefined,
  signal: AbortSignal.timeout(120000),
});
async function authenticate({name,username,email,password}) {
  const tryLogin = () => send('/api/auth/login',{method:'POST',body:{email,password}});
  let login = await tryLogin();
  if (login.status === 404) {
    const reg = await send('/api/auth/register',{method:'POST',body:{name,username,email,password,confirm_password:password}});
    assert.ok(reg.ok, 'Synthetic registration failed: HTTP ' + reg.status);
    login = await tryLogin();
  }
  assert.equal(login.status,200,'Synthetic login failed');
  const {token} = await login.json();
  assert.ok(token,'Missing synthetic auth token');
  return token;
}
const token = await authenticate({name:'Atlas Pilot',username:'atlas-pilot',email,password});

const request = async (path, options={}) => {
  const r = await send(path,{...options,token});
  const raw = await r.text();
  if (!r.ok) throw new Error(path + ' HTTP ' + r.status + ' ' + raw.slice(0, 700));
  try { return JSON.parse(raw); } catch { throw new Error(path + ' unexpected response: ' + raw.slice(0, 650)); }
};
const names = ['browser_navigate','browser_snapshot','browser_type','browser_click'];
const makeAgent = (name, tools) => request('/api/agents', {method:'POST',body:{
  name, provider:'Pilot Fixture', model:'pilot-fixture', tools,
  instructions:'Use the named browser tools only on the local demo fixture, without submitting anything.',
}});

const ask = async (id) => {
  const data = {text:'Use the browser to fill Atlas QA 42 and click Preview only on the private demo page.',sender:'User',isCreatedByUser:true,parentMessageId:'00000000-0000-0000-0000-000000000000',messageId:randomUUID(),endpoint:'agents',agent_id:id,key:'never',isTemporary:false,isRegenerate:false,isContinued:false};
  const r = await send('/api/agents/chat/agents',{method:'POST',body:data,token});
  if (!r.ok) throw new Error('Chat admission HTTP '+r.status+' '+(await r.text()).slice(0,600));
  const type = r.headers.get('Content-Type') ?? '';
  if (type.includes('text/event-stream')) return r.text();
  const {streamId,conversationId} = await r.json();
  assert.ok(streamId && conversationId,'No chat stream');
  const stream = await send('/api/agents/chat/stream/'+encodeURIComponent(streamId)+'?resume=true',{token});
  assert.equal(stream.status,200,'Stream failed');
  return (await stream.text()) + JSON.stringify(await request('/api/messages/'+encodeURIComponent(conversationId)));
};
const negative = await makeAgent('No Browser Control', []);
if (process.argv.includes('--rollback')) {
  assert.match(await ask(negative.id), /PILOT NOT VERIFIED/);
  console.log('PASS: LibreChat still chats with Playwright stopped.');
  process.exit(0);
}
const agent = await makeAgent('Bruno Test', names.map(n => n+'_mcp_playwright'));
assert.ok(agent.id);
const positive = await ask(agent.id);
if (!/PILOT PASS: Local preview: Atlas QA 42/.test(positive)) {
  const completed = positive.split('\n').filter(l => l.includes('on_run_step_completed') || l.includes('event: error'));
  throw new Error('Positive case did not verify. Tool results: ' + completed.join(' ').slice(0,2400));
}
assert.match(await ask(negative.id),/PILOT NOT VERIFIED/);
console.log('PASS: Local Bruno agent ran the real browser tool chain and read back the demo preview.');
console.log('PASS: Control agent without Playwright could not run the browser tool chain.');
const outsiderToken = await authenticate({
  name:'Pilot Second',username:'pilotsecond',email:'atlas-pilot-outsider@example.test',
  password:'LocalPilot-Outsider43!NoProduction'
});
const privateAgent = await send('/api/agents/'+encodeURIComponent(agent.id), {token:outsiderToken});
assert.ok([403,404].includes(privateAgent.status), 'Private agent was not inaccessible to the other test user: HTTP '+privateAgent.status);
console.log('PASS: The second synthetic user could not read the private Bruno test agent.');
