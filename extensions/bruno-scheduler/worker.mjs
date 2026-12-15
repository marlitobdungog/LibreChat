import { setTimeout as sleep } from 'node:timers/promises';
import { openStore, createEvents, tick } from './scheduler.mjs';
const { BRUNO_SCHEDULE_DB, LIBRECHAT_BASE_URL, LIBRECHAT_AGENTS_KEY, BRUNO_AGENT_ID }=process.env;
if (!BRUNO_SCHEDULE_DB) throw new Error('Set BRUNO_SCHEDULE_DB to the same private persistent path the MCP server uses.');
const api=createEvents({base:LIBRECHAT_BASE_URL,token:LIBRECHAT_AGENTS_KEY,agentId:BRUNO_AGENT_ID});
const db=openStore(BRUNO_SCHEDULE_DB);
let stop=false;
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{stop=true;});
try { while (!stop) { await tick(db,api); if (!stop) await sleep(1000); } }
finally { db.close(); }
