import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

export function openStore(path, clock = Date.now) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, prompt TEXT NOT NULL, due INTEGER NOT NULL, next INTEGER NOT NULL, state TEXT NOT NULL, delivery TEXT, attempts INTEGER NOT NULL DEFAULT 0, detail TEXT)');
  const get = (id) => db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
  return {
    close: () => db.close(),
    get,
    schedule({ prompt, run_at, cadence = 'once' }) {
      if (cadence !== 'once') throw new Error('Recurring creation is not enabled; use native LibreChat Automations.');
      prompt = typeof prompt === 'string' ? prompt.trim() : '';
      if (!prompt || prompt.length > 4000) throw new Error('Enter a check between 1 and 4000 characters.');
      const match = typeof run_at === 'string' && /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(run_at);
      const due = Date.parse(run_at);
      const day = match && new Date(match[1]+'-'+match[2]+'-'+match[3]+'T00:00:00Z');
      if (!match || !Number.isFinite(due) || !Number.isFinite(day.valueOf()) ||
          day.toISOString().slice(0,10) !== match[1]+'-'+match[2]+'-'+match[3])
        throw new Error('Use a valid timestamp with an explicit timezone offset.');
      if (due <= clock() || due - clock() > 366 * 86400000)
        throw new Error('Choose a future time within 366 days.');
      const id = 'once-' + createHash('sha256').update(JSON.stringify([due,prompt])).digest('hex').slice(0,40);
      db.prepare("INSERT OR IGNORE INTO jobs (id,prompt,due,next,state) VALUES (?,?,?,?,'scheduled')").run(id,prompt,due,due);
      const saved = get(id);
      if (saved.state !== 'scheduled') throw new Error('An identical check already exists with status '+saved.state+'.');
      return { schedule_id:id, run_at:new Date(due).toISOString(), status:saved.state };
    },
    disable(id) {
      if (typeof id !== 'string' || !/^once-[0-9a-f]{40}$/.test(id)) throw new Error('Use a one-time schedule ID.');
      const r=db.prepare("UPDATE jobs SET state='disabled' WHERE id=? AND state='scheduled'").run(id);
      const state=get(id)?.state;
      if (!state) throw new Error('Unknown schedule.');
      return {schedule_id:id,status:state,disabled:r.changes===1 || state==='disabled'};
    },
    claim() {
      const now=clock();
      return db.prepare("UPDATE jobs SET state='running', next=?, attempts=attempts+1 WHERE id=(SELECT id FROM jobs WHERE state IN ('scheduled','running') AND next<=? ORDER BY next,due,id LIMIT 1) RETURNING *").get(now+60000,now);
    },
    save(id, {state='running',next=clock(),delivery=null,detail=null,reset=false}) {
      db.prepare("UPDATE jobs SET state=?,next=?,delivery=COALESCE(?,delivery),detail=?,attempts=CASE WHEN ? THEN 0 ELSE attempts END WHERE id=? AND state='running'").run(state,next,delivery,detail,Number(reset),id);
    },
  };
}

export function createEvents({base,token,agentId,fetcher=fetch}) {
  const url=new URL(base);
  if ((url.protocol!=='https:' && !(url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname))) || url.username || url.password || url.pathname!=='/' || url.search || url.hash)
    throw new Error('Set LIBRECHAT_BASE_URL to the trusted HTTPS origin, or HTTP localhost for testing.');
  if (!token || !agentId) throw new Error('Set a restricted Agents API key and one allowed agent ID.');
  const call=async(path,opts={})=>{
    const res=await fetcher(new URL(path,url),{...opts,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...opts.headers}});
    if (!res.ok) {
      const err=new Error('Agent Events HTTP '+res.status);
      err.permanent=res.status>=400 && res.status<500 && ![408,429].includes(res.status);
      throw err;
    }
    return res.json();
  };
  const root='/api/agents/v1/events';
  return {
    create(job) {
      return call(root,{method:'POST',headers:{'Idempotency-Key':job.id},body:JSON.stringify({
        mode:'fire',event:{id:job.id,type:'bruno.schedule.due',occurredAt:job.due,payload:{scheduledFor:new Date(job.due).toISOString()}},
        target:{agentId},input:'Perform the following scheduled check now. Do not create, disable, or reschedule any automation. Report what you verified and cite the record when available.\n\n'+job.prompt,
      })});
    },
    get(id){ return call(root+'/'+encodeURIComponent(id)); },
  };
}

export async function tick(store, api, now=Date.now) {
  const job=store.claim();
  if (!job) return false;
  try {
    if (!job.delivery) {
      const reply=await api.create(job);
      if (typeof reply.id!=='string' || !reply.id) throw new Error('No delivery receipt.');
      store.save(job.id,{delivery:reply.id,next:now()+2000,reset:true});
    } else {
      const reply=await api.get(job.delivery);
      const handling=reply.handling?.status;
      if (reply.status==='dead' || handling==='failed' || handling==='cancelled')
        store.save(job.id,{state:'failed',detail:'LibreChat reported failed or cancelled handling.'});
      else if (reply.status==='succeeded' && handling!=='started')
        store.save(job.id,{state:'delivered',detail:'LibreChat acknowledged event delivery; the check result must be verified separately.'});
      else if (job.attempts>=60) store.save(job.id,{state:'unverified',detail:'Delivery did not reach a terminal state within the polling window.'});
      else store.save(job.id,{next:now()+5000});
    }
  } catch (error) {
    if (error.permanent || job.attempts>=5)
      store.save(job.id,{state:job.delivery || !error.permanent?'unverified':'failed',detail:'Agent Events did not confirm delivery.'});
    else store.save(job.id,{next:now()+Math.min(60000,1000*2**job.attempts)});
  }
  return true;
}
