import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('MCP exposes exact tools and accepts a harmless create/cancel round trip', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'bruno-mcp-'));
  const client=new Client({name:'scheduler-test',version:'1.0.0'});
  const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('./mcp.mjs',import.meta.url))],
    env:{...process.env,BRUNO_SCHEDULE_DB:join(dir,'test.db')},stderr:'pipe'});
  try{
    await client.connect(transport);
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name).sort(),['disable_schedule','schedule_check']);
    const request={prompt:'Check dummy record',run_at:new Date(Date.now()+60000).toISOString().replace(/\.\d+Z$/,'Z')};
    const p=await client.callTool({name:'schedule_check',arguments:request});
    assert.notEqual(p.isError,true);
    const id=JSON.parse(p.content[0].text).schedule_id;
    assert.match(id,/^once-/);
    const d=await client.callTool({name:'disable_schedule',arguments:{schedule_id:id}});
    assert.deepEqual(JSON.parse(d.content[0].text),{schedule_id:id,status:'disabled',disabled:true});
  }finally{await client.close();rmSync(dir,{force:true,recursive:true});}
});
