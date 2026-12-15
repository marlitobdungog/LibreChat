import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { openStore } from './scheduler.mjs';

if (!process.env.BRUNO_SCHEDULE_DB) throw new Error('Set BRUNO_SCHEDULE_DB to a private persistent path.');
const store = openStore(process.env.BRUNO_SCHEDULE_DB);
const server = new McpServer({ name:'bruno-schedule-tools', version:'0.1.0' });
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
await server.connect(new StdioServerTransport());
