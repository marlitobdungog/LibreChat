import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { openStore } from './scheduler.mjs';

// Both identities come from trusted operator YAML. LibreChat expands the
// caller placeholder from the authenticated request on a per-user connection.
const owner = process.env.SCHEDULER_OWNER_ID;
const caller = process.env.SCHEDULER_CALLER_ID;
const validId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id);
const server = new McpServer({ name:'agent-scheduler', version:'0.1.1' });

if (validId(owner) && validId(caller) && owner === caller) {
  if (!process.env.BRUNO_SCHEDULE_DB) throw new Error('Set BRUNO_SCHEDULE_DB to a private persistent path.');
  const store = openStore(process.env.BRUNO_SCHEDULE_DB);
  const reply = (fn) => (args) => {
    try { return { content:[{ type:'text', text:JSON.stringify(fn(args)) }] }; }
    catch (e) { return { isError:true, content:[{ type:'text', text:e.message }] }; }
  };
  server.registerTool('schedule_check',{
    description:'Schedule one check for an explicit date/time and timezone. Only use when the user explicitly requests scheduling. The scheduled run opens a new chat. Recurring creation is not supported by this tool.',
    inputSchema:{ prompt:z.string(),run_at:z.string(),cadence:z.literal('once').optional() },
  },reply((args)=>store.schedule(args)));
  server.registerTool('disable_schedule',{
    description:'Cancel a pending one-time schedule by its exact ID. Does not stop a dispatched run or delete history. Only call on explicit user request.',
    inputSchema:{ schedule_id:z.string() },
  },reply(({schedule_id})=>store.disable(schedule_id)));
}
await server.connect(new StdioServerTransport());
