import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { openStore } from './scheduler.mjs';
import { resolveDestination } from './destination.mjs';

// Both identities come from trusted operator YAML. LibreChat expands the
// caller placeholder from the authenticated request on a per-user connection.
const owner = process.env.SCHEDULER_OWNER_ID;
const caller = process.env.SCHEDULER_CALLER_ID;
const validId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id);
const fixedEnabled = process.env.AGENT_SCHEDULER_FIXED_ENABLED === 'true';
const server = new McpServer({ name:'agent-scheduler', version:'0.1.1' });

if (validId(owner) && validId(caller) && owner === caller) {
  if (!process.env.BRUNO_SCHEDULE_DB) throw new Error('Set BRUNO_SCHEDULE_DB to a private persistent path.');
  const store = openStore(process.env.BRUNO_SCHEDULE_DB);
  const reply = (fn) => async (args) => {
    try { return { content:[{ type:'text', text:JSON.stringify(await fn(args)) }] }; }
    catch (e) { return { isError:true, content:[{ type:'text', text:e.message }] }; }
  };
  server.registerTool('schedule_check',{
    description: [
      'Schedule one check for an explicit date, time, and timezone or UTC offset, only when the user requests it.',
      'Use details already supplied in the conversation; Manila time means Asia/Manila (+08:00). Ask only for missing or ambiguous details before calling.',
      'When the tool returns a schedule_id with status scheduled, the request is complete. Confirm what was scheduled and when. Do not include the schedule ID in the user-facing reply unless the user explicitly asks for it. Then end the reply without asking for any scheduling details again.',
      fixedEnabled ? 'The current chat is the default. Only set destination=new_chat if the user explicitly wants a new chat. Confirm the chosen destination after saving.' : 'Existing-chat delivery is unavailable. If the user wants the current chat, ask before switching to a new chat.',
      'Recurring creation is not supported by this tool.',
    ].join(' '),
    inputSchema:{
      prompt:z.string(),
      run_at:z.string(),
      cadence:z.literal('once').optional(),
      destination:z.enum(['current_chat','new_chat']).optional(),
    },
  },reply(async ({destination,...args})=>{
    const target = resolveDestination(destination, {
      conversationId: process.env.SCHEDULER_CHAT_ID,
      agentId: process.env.SCHEDULER_AGENT_ID,
    }, {fixedEnabled});
    if (target.destination === 'current_chat') {
      const validation = await fetch('http://127.0.0.1:3080/api/schedules/one-time/validate', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-Alpha-Scheduler-Validate':process.env.AGENT_SCHEDULER_VALIDATE_SECRET ?? ''},
        body:JSON.stringify(target),
        signal:AbortSignal.timeout(8000),
        redirect:'error',
      });
      if (!validation.ok) throw new Error('This chat could not be verified as eligible. Ask before choosing a new chat.');
    }
    return {...store.schedule({...args,...target}), destination:target.destination};
  }));
  server.registerTool('disable_schedule',{
    description:'Cancel a pending one-time schedule by its exact ID. Does not stop a dispatched run or delete history. Only call on explicit user request.',
    inputSchema:{ schedule_id:z.string() },
  },reply(({schedule_id})=>store.disable(schedule_id)));
}
await server.connect(new StdioServerTransport());
