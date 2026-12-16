import { setTimeout as sleep } from 'node:timers/promises';
import { openStore, createEvents, tick } from './scheduler.mjs';
const { BRUNO_SCHEDULE_DB, LIBRECHAT_BASE_URL, LIBRECHAT_AGENTS_KEY, BRUNO_AGENT_ID }=process.env;
if (!BRUNO_SCHEDULE_DB) throw new Error('Set BRUNO_SCHEDULE_DB to the same private persistent path the MCP server uses.');
const api=createEvents({base:LIBRECHAT_BASE_URL,token:LIBRECHAT_AGENTS_KEY,agentId:BRUNO_AGENT_ID,fixedEnabled:process.env.AGENT_SCHEDULER_FIXED_ENABLED==='true',perAgent:process.env.AGENT_SCHEDULER_PER_AGENT_ENABLED==='true'});
const skipJobIds = process.env.AGENT_SCHEDULER_SKIP_JOB_IDS?.split(',').filter(Boolean) ?? [];
const db=openStore(BRUNO_SCHEDULE_DB, Date.now, { skipJobIds });
let stop=false;
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{stop=true;});
try { while (!stop) { await tick(db,api); if (!stop) await sleep(1000); } }
finally { db.close(); }
