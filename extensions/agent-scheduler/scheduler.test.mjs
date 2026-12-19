import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { openStore, createEvents, tick } from './scheduler.mjs';
import { createFixedBridge } from './fixed-bridge.mjs';
const due=Date.parse('2026-12-18T09:00:00+08:00');
const input={prompt:'Check dummy PR approval',run_at:'2026-12-18T09:00:00+08:00'};

test('durable wake after worker reopen; no early or recurring runs', async () => {
  const dir=mkdtempSync(join(tmpdir(),'bruno-scheduler-'));
  let time=due-1000, store=openStore(join(dir,'test.db'),()=>time), calls=0;
  const api={create:async()=>{calls++;return {id:'d1'};},get:async()=>({status:'succeeded'})};
  try {
    const p=store.schedule(input);
    assert.deepEqual(store.schedule(input),p);
    assert.equal(p.run_at,'2026-12-18T01:00:00.000Z');
    assert.equal(await tick(store,api,()=>time),false);
    store.close();
    store=openStore(join(dir,'test.db'),()=>time);
    time=due;
    assert.equal(await tick(store,api,()=>time),true);
    assert.equal(store.disable(p.schedule_id).disabled,false);
    time=due+2000;
    assert.equal(await tick(store,api,()=>time),true);
    assert.equal(store.get(p.schedule_id).state,'delivered');
    time+=86400000;
    assert.equal(await tick(store,api,()=>time),false);
    assert.equal(calls,1);
  } finally { store.close();rmSync(dir,{recursive:true,force:true}); }
});

test('bad times, disabled schedules and unsupported recurrence fail safely', async()=>{
  const store=openStore(':memory:',()=>due-500);
  try {
    for(const run_at of ['2027-02-30T09:00:00+08:00','2026-12-18T09:00:00','2026-12-17T09:00:00Z'])
      assert.throws(()=>store.schedule({...input,run_at}));
    assert.throws(()=>store.schedule({...input,cadence:'weekly'}),/not enabled/);
    const p=store.schedule(input);
    assert.deepEqual(store.disable(p.schedule_id),{schedule_id:p.schedule_id,status:'disabled',disabled:true});
    assert.throws(()=>store.schedule(input),/already exists/);
    assert.equal(store.claim(),undefined);
  } finally {store.close();}
});

test('real HTTP wire on localhost retries the same payload and idempotency key', async()=>{
  let time=due-1000;
  const store=openStore(':memory:',()=>time);
  const calls=[];
  const server=createServer(async (req,res)=>{
    const parts=[];for await(const part of req)parts.push(part);
    calls.push([req.method,req.url,req.headers.authorization,req.headers['idempotency-key'],Buffer.concat(parts).toString()]);
    res.setHeader('Content-Type','application/json');
    res.statusCode=calls.length===1?503:200;
    res.end(JSON.stringify(calls.length<3?{id:'dummy-receipt'}:{status:'succeeded'}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const job=store.schedule(input);
    const api=createEvents({base:'http://127.0.0.1:'+server.address().port,token:'dummy-key',agentId:'dummy-agent'});
    time=due;await tick(store,api,()=>time);
    time+=2000;await tick(store,api,()=>time);
    time+=2000;await tick(store,api,()=>time);
    assert.deepEqual(calls[0],calls[1]);
    assert.equal(calls[0][3],job.schedule_id);
    assert.equal(calls[0][2],'Bearer dummy-key');
    assert.deepEqual(JSON.parse(calls[0][4]).target,{agentId:'dummy-agent'});
    assert.equal(calls[2][1],'/api/agents/v1/events/dummy-receipt');
    assert.equal(store.get(job.schedule_id).state,'delivered');
  } finally {store.close();await new Promise(resolve=>server.close(resolve));}
});

test('auth failure is visible and never retries',async()=>{
  let time=due-1000;
  const store=openStore(':memory:',()=>time);
  try{
    const job=store.schedule(input);time=due;
    const api=createEvents({base:'https://example.invalid',token:'dummy',agentId:'dummy',fetcher:async()=>new Response('{}',{status:401})});
    await tick(store,api,()=>time);
    time+=10000;
    assert.equal(await tick(store,api,()=>time),false);
    assert.equal(store.get(job.schedule_id).state,'failed');
  }finally{store.close();}
});


test('succeeded delivery does not hide failed handling',async()=>{
  let time=due-1000;
  const store=openStore(':memory:',()=>time);
  try{
    const job=store.schedule(input);time=due;
    await tick(store,{create:async()=>({id:'dummy'})},()=>time);
    time+=2000;
    await tick(store,{get:async()=>({status:'succeeded',handling:{status:'failed'}})},()=>time);
    assert.equal(store.get(job.schedule_id).state,'failed');
  }finally{store.close();}
});

test('worker can skip preserved alpha fixtures without claiming or deleting them', ()=>{
  const dir=mkdtempSync(join(tmpdir(),'bruno-scheduler-skip-'));
  const path=join(dir,'test.db');
  let time=due-1000;
  const first=openStore(path,()=>time);
  const old=first.schedule({...input,prompt:'old alpha fixture'});
  const recent=first.schedule({...input,prompt:'new schedule'});
  first.close();
  assert.throws(()=>openStore(path,()=>time,{skipJobIds:['invalid-id']}));
  const worker=openStore(path,()=>time,{skipJobIds:[old.schedule_id]});
  try {
    time=due;
    assert.equal(worker.claim()?.id,recent.schedule_id);
    assert.equal(worker.claim(),undefined);
    assert.equal(worker.get(old.schedule_id).state,'scheduled');
  }finally{worker.close();rmSync(dir,{recursive:true,force:true});}
});


test('native fixed dispatch keeps its receipt and never polls the Agent Events endpoint',async()=>{
  let time=due-1000;
  const store=openStore(':memory:',()=>time);
  try {
    const cid='f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
    const job=store.schedule({...input,destination:'current_chat',conversationId:cid,agentId:'agent_dummy'});
    const methods=[];
    const api=createEvents({base:'https://example.invalid',token:'dummy',agentId:'agent_dummy',
      fixedEnabled:true,fetcher:async(url)=>{
        methods.push(url.pathname);
        return Response.json({scheduleId:'native-receipt',conversationId:cid});
      }});
    time=due;
    await tick(store,api,()=>time);
    time+=10000;
    assert.equal(await tick(store,api,()=>time),false);
    assert.deepEqual(methods,[
      '/api/agents/v1/alpha-one-time/'+job.schedule_id+'/prepare',
      '/api/agents/v1/alpha-one-time/'+job.schedule_id+'/run',
    ]);
    assert.equal(store.get(job.schedule_id).state,'delivered');
    assert.equal(store.get(job.schedule_id).delivery,'native-receipt');
  } finally {store.close();}
});

test('legacy SQLite rows migrate with no reason and unsafe reason values are bounded', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bruno-scheduler-legacy-'));
  const path = join(dir, 'legacy.db');
  const legacy = new DatabaseSync(path);
  const id = 'once-' + 'a'.repeat(40);
  legacy.exec('CREATE TABLE jobs (id TEXT PRIMARY KEY, prompt TEXT NOT NULL, due INTEGER NOT NULL, next INTEGER NOT NULL, state TEXT NOT NULL, delivery TEXT, attempts INTEGER NOT NULL DEFAULT 0, detail TEXT)');
  legacy.prepare('INSERT INTO jobs (id,prompt,due,next,state,delivery,attempts,detail) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, 'legacy dummy', due, due, 'scheduled', null, 0, null);
  legacy.close();
  const store = openStore(path, () => due + 1000);
  try {
    assert.equal(store.get(id).reason, null);
    assert.equal(store.list(1)[0].reason, null);
    assert.equal(store.claim().id, id);
    store.save(id, { state: 'unverified', reason: 'Bearer secret raw exception' });
    assert.equal(store.get(id).reason, 'unknown');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('prepare rejection is reported before submission and never sets the dispatch fence', async () => {
  let time = due - 1000;
  const store = openStore(':memory:', () => time);
  try {
    const cid = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
    const job = store.schedule({ ...input, destination: 'current_chat', conversationId: cid, agentId: 'agent_dummy' });
    const paths = [];
    const api = createEvents({
      base: 'https://example.invalid', token: 'dummy', agentId: 'agent_dummy', fixedEnabled: true,
      fetcher: async (url) => {
        paths.push(url.pathname);
        return Response.json({ error: 'private exception text' }, { status: 409 });
      },
    });
    time = due;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).state, 'failed');
    assert.equal(store.get(job.schedule_id).fixed_attempted, 0);
    assert.equal(store.get(job.schedule_id).reason, 'prepare_rejected');
    assert.equal(await tick(store, api, () => time + 10000), false);
    assert.equal(paths.length, 1);
    assert.match(paths[0], /\/prepare$/);
  } finally {
    store.close();
  }
});

test('unconfirmed preparation is shown honestly without attempting a reply', async () => {
  let time = due - 1000;
  const store = openStore(':memory:', () => time);
  try {
    const cid = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
    const job = store.schedule({ ...input, destination: 'current_chat', conversationId: cid, agentId: 'agent_dummy' });
    let calls = 0;
    const api = createEvents({
      base: 'https://example.invalid', token: 'dummy', agentId: 'agent_dummy', fixedEnabled: true,
      fetcher: async () => { calls++; throw new Error('private network error'); },
    });
    time = due;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).state, 'unverified');
    assert.equal(store.get(job.schedule_id).reason, 'prepare_unconfirmed');
    assert.equal(store.get(job.schedule_id).fixed_attempted, 0);
    assert.equal(store.get(job.schedule_id).attempts, 1);
    assert.equal(await tick(store, api, () => time + 60000), false);
    assert.equal(calls, 1);
  } finally {
    store.close();
  }
});

test('native run rejection is distinguished from a lost receipt without resubmitting', async () => {
  let time = due - 1000;
  const store = openStore(':memory:', () => time);
  try {
    const cid = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
    const job = store.schedule({ ...input, destination: 'current_chat', conversationId: cid, agentId: 'agent_dummy' });
    const paths = [];
    const api = createEvents({
      base: 'https://example.invalid', token: 'dummy', agentId: 'agent_dummy', fixedEnabled: true,
      fetcher: async (url) => {
        paths.push(url.pathname);
        if (url.pathname.endsWith('/run')) {
          assert.equal(store.markFixedAttempt(job.schedule_id), true);
          return Response.json({ error: 'private rejected response' }, { status: 409 });
        }
        return Response.json({ state: 'running', reason: 'waiting' });
      },
    });
    time = due;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).fixed_attempted, 1);
    assert.equal(store.get(job.schedule_id).reason, 'submission_rejected');
    assert.equal(paths.filter((path) => path.endsWith('/run')).length, 1);
    time += 5000;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).reason, 'waiting');
    assert.equal(paths.filter((path) => path.endsWith('/run')).length, 1);
    assert.equal(paths.filter((path) => path.endsWith('/status')).length, 1);
    assert.doesNotMatch(JSON.stringify(store.get(job.schedule_id)), /private rejected response/);
  } finally {
    store.close();
  }
});

test('one original-chat reply survives a lost receipt and is never sent to a new chat or retried', async () => {
  let time = due - 1000;
  const dir = mkdtempSync(join(tmpdir(), 'bruno-fixed-e2e-'));
  const databasePath = join(dir, 'jobs.sqlite');
  const store = openStore(databasePath, () => time);
  const cid = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
  const owner = 'abcdefabcdefabcdefabcdef';
  const workerKey = 'alpha-worker';
  const secret = 'c'.repeat(64);
  const job = store.schedule({
    ...input,
    destination: 'current_chat',
    conversationId: cid,
    agentId: 'agent_dummy',
  });
  let nativeRow = null;
  let runCalls = 0;
  const replies = [];
  const newChats = [];
  const externalTools = [];
  const bridge = createFixedBridge({
    getConvo: async (userId, conversationId) =>
      userId === owner && conversationId === cid
        ? { agent_id: 'agent_dummy', initial_agent_id: 'agent_dummy' }
        : null,
    getNativeByRequestId: async () => nativeRow,
    native: {
      createSchedule(req, res) {
        nativeRow = {
          id: 'native-ref',
          enabled: false,
          target: req.body.target,
          targetConversationId: req.body.targetConversationId,
          agent_id: req.body.agent_id,
          lastRun: null,
        };
        return res.status(201).json({ id: nativeRow.id });
      },
      runScheduleNow(req, res) {
        runCalls++;
        assert.equal(req.params.id, 'native-ref');
        replies.push({ conversationId: nativeRow.targetConversationId, text: 'TEST OK' });
        nativeRow.lastRun = { status: 'success', conversationId: nativeRow.targetConversationId };
        return res.json({ conversationId: nativeRow.targetConversationId });
      },
    },
    env: {
      AGENT_SCHEDULER_FIXED_ENABLED: 'true',
      AGENT_SCHEDULER_PER_AGENT_ENABLED: 'true',
      AGENT_SCHEDULER_OWNER_ID: owner,
      BRUNO_SCHEDULE_DB: databasePath,
      AGENT_SCHEDULER_VALIDATE_SECRET: secret,
      AGENT_SCHEDULER_WORKER_KEY_ID: workerKey,
    },
  });

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const action = url.pathname.endsWith('/prepare')
      ? 'prepare'
      : url.pathname.endsWith('/run')
        ? 'run'
        : 'status';
    const id = job.schedule_id;
    let code = 200;
    let dropReceipt = false;
    const res = {
      set() {
        return this;
      },
      status(value) {
        code = value;
        return this;
      },
      json(body) {
        if (dropReceipt) {
          response.destroy();
          return this;
        }
        response.statusCode = code;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify(body));
        return this;
      },
    };
    const req = {
      user: { id: owner },
      apiKeyId: workerKey,
      apiKeyBound: false,
      params: { id },
      body: {},
      get: () => secret,
      socket: { remoteAddress: '127.0.0.1' },
    };
    if (action === 'run') dropReceipt = true;
    try {
      await bridge[action](req, res);
    } catch {
      if (!response.destroyed) response.destroy();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const api = createEvents({
      base: 'http://127.0.0.1:' + server.address().port,
      token: 'dummy-worker-key',
      agentId: 'agent_dummy',
      fixedEnabled: true,
      perAgent: true,
    });
    time = due;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).fixed_attempted, 1);
    assert.equal(store.get(job.schedule_id).reason, 'submission_unconfirmed');
    assert.equal(replies.length, 1);

    time += 5000;
    await tick(store, api, () => time);
    assert.equal(store.get(job.schedule_id).state, 'delivered');
    assert.equal(store.get(job.schedule_id).reason, null);
    assert.equal(runCalls, 1);
    assert.deepEqual(replies, [{ conversationId: cid, text: 'TEST OK' }]);
    assert.deepEqual(newChats, []);
    assert.deepEqual(externalTools, []);
    assert.equal(await tick(store, api, () => time + 60000), false);
  } finally {
    store.close();
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('requires-action is surfaced and running polls end at the existing bound', async () => {
  let time = due - 1000;
  const actionStore = openStore(':memory:', () => time);
  try {
    const cid = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
    const needsAction = actionStore.schedule({
      ...input,
      destination: 'current_chat',
      conversationId: cid,
      agentId: 'agent_dummy',
    });
    time = due;
    actionStore.claim();
    actionStore.markFixedAttempt(needsAction.schedule_id);
    const actionApi = { getFixed: async () => ({ state: 'unverified', reason: 'needs_action' }) };
    time += 60000;
    await tick(actionStore, actionApi, () => time);
    assert.equal(actionStore.get(needsAction.schedule_id).state, 'unverified');
    assert.equal(actionStore.get(needsAction.schedule_id).reason, 'needs_action');
  } finally {
    actionStore.close();
  }

  time = due - 1000;
  const timeoutStore = openStore(':memory:', () => time);
  try {
    const timedOut = timeoutStore.schedule({
      ...input,
      destination: 'current_chat',
      conversationId: 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5',
      agentId: 'agent_dummy',
    });
    time = due;
    timeoutStore.claim();
    timeoutStore.markFixedAttempt(timedOut.schedule_id);
    let polls = 0;
    const waitingApi = { getFixed: async () => { polls++; return { state: 'running', reason: 'waiting' }; } };
    for (let i = 0; i < 59; i++) {
      time = timeoutStore.get(timedOut.schedule_id).next;
      await tick(timeoutStore, waitingApi, () => time);
    }
    assert.equal(timeoutStore.get(timedOut.schedule_id).state, 'unverified');
    assert.equal(timeoutStore.get(timedOut.schedule_id).reason, 'timed_out');
    assert.equal(timeoutStore.get(timedOut.schedule_id).attempts, 60);
    assert.equal(timeoutStore.get(timedOut.schedule_id).fixed_attempted, 1);
    assert.equal(polls, 59);
    assert.equal(await tick(timeoutStore, waitingApi, () => time + 60000), false);
  } finally {
    timeoutStore.close();
  }
});
