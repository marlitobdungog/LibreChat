import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { openStore, createEvents, tick } from './scheduler.mjs';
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
