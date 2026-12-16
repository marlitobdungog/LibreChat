import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function connectToMcp(db, caller, owner=OWNER) {
  const client=new Client({name:'scheduler-test',version:'1.0.0'});
  const transport=new StdioClientTransport({
    command:process.execPath,
    args:[fileURLToPath(new URL('./mcp.mjs',import.meta.url))],
    env:{...process.env,BRUNO_SCHEDULE_DB:db,SCHEDULER_OWNER_ID:owner,SCHEDULER_CALLER_ID:caller},
    stderr:'pipe',
  });
  return client.connect(transport).then(()=>client);
}

test('MCP exposes exact tools and accepts a harmless create/cancel round trip', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bruno-mcp-'));
  const client=await connectToMcp(join(dir,'test.db'), OWNER);
  try{
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t=>t.name).sort(),['disable_schedule','schedule_check']);
    const scheduling = tools.find(t=>t.name==='schedule_check');
    assert.match(scheduling.description, /Ask only for missing or ambiguous details before calling/);
    assert.match(scheduling.description, /Do not include the schedule ID in the user-facing reply unless the user explicitly asks/);
    assert.match(scheduling.description, /end the reply without asking for any scheduling details again/);
    const request={prompt:'Check dummy record',run_at:new Date(Date.now()+60000).toISOString().replace(/\.\d+Z$/,'Z')};
    const refused=await client.callTool({name:'schedule_check',arguments:{...request,destination:'current_chat'}});
    assert.equal(refused.isError,true);
    assert.match(refused.content[0].text,/unavailable/);
    const p=await client.callTool({name:'schedule_check',arguments:{...request,destination:'new_chat'}});
    assert.notEqual(p.isError,true);
    const created = JSON.parse(p.content[0].text);
    assert.equal(created.status, 'scheduled');
    assert.equal(created.destination, 'new_chat');
    assert.equal(Date.parse(created.run_at), Date.parse(request.run_at));
    const id=created.schedule_id;
    assert.match(id,/^once-/);
    const d=await client.callTool({name:'disable_schedule',arguments:{schedule_id:id}});
    assert.deepEqual(JSON.parse(d.content[0].text),{schedule_id:id,status:'disabled',disabled:true});
  }finally{await client.close();rmSync(dir,{force:true,recursive:true});}
});


test('a second user, anonymous context, and an unresolved identity cannot create or cancel owner schedules', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bruno-mcp-access-'));
  const db=join(dir,'test.db');
  const clients=[];
  try {
    const owner=await connectToMcp(db,OWNER); clients.push(owner);
    const request={prompt:'Owner-only fixture',run_at:new Date(Date.now()+120000).toISOString().replace(/\.\d+Z$/,'Z')};
    const created=await owner.callTool({name:'schedule_check',arguments:request});
    const id=JSON.parse(created.content[0].text).schedule_id;
    for (const [caller,configuredOwner] of [[OTHER,OWNER],['',OWNER],['{{LIBRECHAT_USER_ID}}',OWNER],[OWNER,'']]) {
      const denied=await connectToMcp(db,caller,configuredOwner); clients.push(denied);
      assert.equal(denied.getServerCapabilities()?.tools, undefined);
      await assert.rejects(denied.callTool({name:'schedule_check',arguments:{...request,prompt:'not authorized'}}));
      await assert.rejects(denied.callTool({name:'disable_schedule',arguments:{schedule_id:id}}));
    }
    const result=await owner.callTool({name:'disable_schedule',arguments:{schedule_id:id}});
    assert.deepEqual(JSON.parse(result.content[0].text),{schedule_id:id,status:'disabled',disabled:true});
  }finally{
    await Promise.allSettled(clients.map(c=>c.close()));
    rmSync(dir,{force:true,recursive:true});
  }
});
