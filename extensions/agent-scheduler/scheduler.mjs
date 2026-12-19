import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

export const DIAGNOSTIC_REASONS = Object.freeze([
  'prepare_rejected',
  'prepare_unconfirmed',
  'submission_rejected',
  'submission_unconfirmed',
  'waiting',
  'needs_action',
  'timed_out',
  'native_failed',
  'native_skipped',
  'event_rejected',
  'event_unconfirmed',
  'unknown',
]);
const diagnosticReasonSet = new Set(DIAGNOSTIC_REASONS);

/** Persist and expose only bounded diagnostic codes; never exception or request text. */
export function normalizeDiagnosticReason(reason) {
  if (reason == null) return null;
  return diagnosticReasonSet.has(reason) ? reason : 'unknown';
}

const isDefiniteHttpRejection = (error) =>
  error.status >= 400 && error.status < 500 && error.status !== 408;

export function openStore(path, clock = Date.now, { skipJobIds = [] } = {}) {
  if (!Array.isArray(skipJobIds) || skipJobIds.length > 100 ||
      skipJobIds.some((id) => typeof id !== 'string' || !/^once-[0-9a-f]{40}$/.test(id))) {
    throw new Error('Invalid startup job exclusion list.');
  }
  const excluded = skipJobIds.length
    ? ` AND id NOT IN (${skipJobIds.map(() => '?').join(',')})`
    : '';
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, prompt TEXT NOT NULL, due INTEGER NOT NULL, next INTEGER NOT NULL, state TEXT NOT NULL, delivery TEXT, attempts INTEGER NOT NULL DEFAULT 0, detail TEXT)');
  db.exec('CREATE INDEX IF NOT EXISTS jobs_due_id ON jobs(due DESC, id DESC)');
  const columns = {
    destination: "TEXT NOT NULL DEFAULT 'new_chat'",
    conversation_id: 'TEXT',
    agent_id: 'TEXT',
    fixed_attempted: 'INTEGER NOT NULL DEFAULT 0',
    reason: 'TEXT',
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const names = new Set(db.prepare('PRAGMA table_info(jobs)').all().map(row => row.name));
    for (const [name, type] of Object.entries(columns)) {
      if (!names.has(name)) db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${type}`);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }

  const get = (id) => db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
  return {
    close: () => db.close(),
    get,
    list(limit, before = null) {
      if (before) {
        return db.prepare('SELECT id,prompt,due,state,destination,reason FROM jobs WHERE due < ? OR (due = ? AND id < ?) ORDER BY due DESC, id DESC LIMIT ?')
          .all(before.due, before.due, before.id, limit);
      }
      return db.prepare('SELECT id,prompt,due,state,destination,reason FROM jobs ORDER BY due DESC, id DESC LIMIT ?').all(limit);
    },
    schedule({ prompt, run_at, cadence = 'once', destination = 'new_chat', conversationId = null, agentId = null }) {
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
      if (destination !== 'new_chat' && (destination !== 'current_chat' || !conversationId || !agentId)) {
        throw new Error('A valid schedule destination is required.');
      }
      if (agentId !== null && !/^agent_[A-Za-z0-9_-]{4,100}$/.test(agentId)) {
        throw new Error('A valid scheduling agent is required.');
      }
      const identity = destination === 'new_chat'
        ? (agentId ? [due, prompt, 'new_chat', agentId] : [due, prompt])
        : [due, prompt, conversationId, agentId];
      const id = 'once-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,40);
      db.prepare("INSERT OR IGNORE INTO jobs (id,prompt,due,next,state,destination,conversation_id,agent_id) VALUES (?,?,?,?,'scheduled',?,?,?)")
        .run(id,prompt,due,due,destination,conversationId,agentId);
      const saved = get(id);
      if (saved.state !== 'scheduled') throw new Error('An identical check already exists with status '+saved.state+'.');
      return { schedule_id:id, run_at:new Date(due).toISOString(), status:saved.state };
    },
    markFixedAttempt(id) {
      return db.prepare("UPDATE jobs SET fixed_attempted=1 WHERE id=? AND state='running' AND destination='current_chat' AND fixed_attempted=0").run(id).changes === 1;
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
      return db.prepare(`UPDATE jobs SET state='running', next=?, attempts=attempts+1 WHERE id=(SELECT id FROM jobs WHERE (state IN ('scheduled','running') OR (state='unverified' AND destination='current_chat' AND fixed_attempted=1 AND attempts<60)) AND next<=?${excluded} ORDER BY next,due,id LIMIT 1) RETURNING *`).get(now+60000,now,...skipJobIds);
    },
    save(id, {state='running',next=clock(),delivery=null,detail=null,reason=null,reset=false}) {
      db.prepare("UPDATE jobs SET state=?,next=?,delivery=COALESCE(?,delivery),detail=?,reason=?,attempts=CASE WHEN ? THEN 0 ELSE attempts END WHERE id=? AND state='running'").run(state,next,delivery,detail,normalizeDiagnosticReason(reason),Number(reset),id);
    },
  };
}

export function createEvents({base,token,agentId,fixedEnabled=false,perAgent=false,fetcher=fetch}) {
  const url=new URL(base);
  if ((url.protocol!=='https:' && !(url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname))) || url.username || url.password || url.pathname!=='/' || url.search || url.hash)
    throw new Error('Set LIBRECHAT_BASE_URL to the trusted HTTPS origin, or HTTP localhost for testing.');
  if (!token || (!agentId && !perAgent)) throw new Error('Set a restricted Agents API key and one allowed agent ID, or enable per-agent routing.');
  const call=async(path,opts={})=>{
    const res=await fetcher(new URL(path,url),{...opts,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...opts.headers}});
    if (!res.ok) {
      const err=new Error('Agent Events HTTP '+res.status);
      err.status = res.status;
      err.permanent=res.status>=400 && res.status<500 && ![408,429].includes(res.status);
      throw err;
    }
    return res.json();
  };
  const root='/api/agents/v1/events';
  return {
    async create(job) {
      if (job.destination === 'current_chat') {
        if (!fixedEnabled) throw Object.assign(new Error('Existing-chat delivery is unavailable.'), { permanent: true, diagnosticReason: 'prepare_rejected' });
        const fixedPath = '/api/agents/v1/alpha-one-time/' + encodeURIComponent(job.id);
        try {
          await call(fixedPath+'/prepare', {method:'POST'});
        } catch (error) {
          error.diagnosticReason = isDefiniteHttpRejection(error) ? 'prepare_rejected' : 'prepare_unconfirmed';
          throw error;
        }
        let receipt;
        try {
          receipt = await call(fixedPath+'/run', {method:'POST'});
        } catch (error) {
          error.diagnosticReason = isDefiniteHttpRejection(error)
            ? 'submission_rejected'
            : 'submission_unconfirmed';
          throw error;
        }
        if (receipt.conversationId !== job.conversation_id) {
          throw Object.assign(new Error('Fixed destination not confirmed.'), { diagnosticReason: 'submission_unconfirmed' });
        }
        return {id:receipt.scheduleId, fixed:true, poll:perAgent};
      }
      const targetAgent = perAgent && job.agent_id ? job.agent_id : agentId;
      if (!targetAgent || (perAgent && !/^agent_[A-Za-z0-9_-]{4,100}$/.test(targetAgent))) {
        throw Object.assign(new Error('No verified agent is available for this schedule.'), { permanent: true });
      }
      return call(root,{method:'POST',headers:{'Idempotency-Key':job.id},body:JSON.stringify({
        mode:'fire',event:{id:job.id,type:'bruno.schedule.due',occurredAt:job.due,payload:{scheduledFor:new Date(job.due).toISOString()}},
        target:{agentId:targetAgent},input:'Perform the following scheduled check now. Do not create, disable, or reschedule any automation. Report what you verified and cite the record when available.\n\n'+job.prompt,
      })});
    },
    get(id){ return call(root+'/'+encodeURIComponent(id)); },
    getFixed(id) {
      return call('/api/agents/v1/alpha-one-time/' + encodeURIComponent(id) + '/status');
    },
  };
}

export async function tick(store, api, now=Date.now) {
  const job=store.claim();
  if (!job) return false;
  try {
    if (!job.delivery && !(job.destination === 'current_chat' && job.fixed_attempted)) {
      const reply=await api.create(job);
      if (typeof reply.id!=='string' || !reply.id) throw new Error('No delivery receipt.');
      if (reply.fixed === true && reply.poll === true) {
        store.save(job.id,{delivery:'fixed:'+reply.id,next:now()+2000,reset:true});
      } else if (reply.fixed === true) {
        store.save(job.id,{state:'delivered',delivery:reply.id,detail:'LibreChat confirmed dispatch to the original chat; check the chat for the result.',reason:null});
      } else {
        store.save(job.id,{delivery:reply.id,next:now()+2000,reset:true,reason:null});
      }
    } else if (job.destination === 'current_chat' && job.fixed_attempted && !job.delivery) {
      // The run endpoint may accept a fixed-chat submission while its response is
      // lost. The durable fence means it must never be submitted again; recover by
      // reading the native run status instead of immediately abandoning it.
      const reply = await api.getFixed(job.id);
      if (reply.state === 'delivered') {
        store.save(job.id, { state: 'delivered', detail: 'LibreChat confirmed the original-chat run completed.', reason: null });
      } else if (reply.state === 'failed') {
        store.save(job.id, {
          state: 'failed',
          detail: 'LibreChat reported that the original-chat run failed.',
          reason: reply.reason ?? 'native_failed',
        });
      } else if (reply.state === 'unverified' || job.attempts >= 60) {
        store.save(job.id, {
          state: 'unverified',
          detail: 'Original-chat run needs attention or did not finish in time.',
          reason:
            reply.state === 'unverified'
              ? (reply.reason ?? 'unknown')
              : (job.attempts >= 60 ? 'timed_out' : 'unknown'),
        });
      } else {
        store.save(job.id, { next: now() + 5000, reason: reply.reason ?? 'waiting' });
      }
    } else if (job.delivery.startsWith('fixed:')) {
      const reply = await api.getFixed(job.id);
      if (reply.state === 'delivered') {
        store.save(job.id, { state: 'delivered', detail: 'LibreChat confirmed the original-chat run completed.', reason: null });
      } else if (reply.state === 'failed') {
        store.save(job.id, { state: 'failed', detail: 'LibreChat reported that the original-chat run failed.', reason: reply.reason ?? 'native_failed' });
      } else if (reply.state === 'unverified' || job.attempts >= 60) {
        store.save(job.id, {
          state: 'unverified',
          detail: 'Original-chat run needs attention or did not finish in time.',
          reason:
            reply.state === 'unverified'
              ? (reply.reason ?? 'unknown')
              : (job.attempts >= 60 ? 'timed_out' : 'unknown'),
        });
      } else {
        store.save(job.id, { next: now() + 5000, reason: reply.reason ?? 'waiting' });
      }
    } else {
      const reply=await api.get(job.delivery);
      const handling=reply.handling?.status;
      if (reply.status==='dead' || handling==='failed' || handling==='cancelled')
        store.save(job.id,{state:'failed',detail:'LibreChat reported failed or cancelled handling.',reason:'native_failed'});
      else if (reply.status==='succeeded' && handling!=='started')
        store.save(job.id,{state:'delivered',detail:'LibreChat acknowledged event delivery; the check result must be verified separately.',reason:null});
      else if (job.attempts>=60) store.save(job.id,{state:'unverified',detail:'Delivery did not reach a terminal state within the polling window.',reason:'timed_out'});
      else store.save(job.id,{next:now()+5000,reason:'waiting'});
    }
  } catch (error) {
    if (job.destination === 'current_chat' && !job.delivery && store.get(job.id)?.fixed_attempted) {
      if (job.attempts >= 60)
        store.save(job.id, {
          state: 'unverified',
          detail: 'Original-chat run needs attention or did not finish in time.',
          reason: 'timed_out',
        });
      else store.save(job.id,{next:now()+5000,reason:error.diagnosticReason ?? 'submission_unconfirmed'});
    } else if (job.destination === 'current_chat' && !job.delivery && !error.permanent)
      store.save(job.id,{state:'unverified',detail:'Could not confirm fixed-chat delivery; not retried.',reason:error.diagnosticReason ?? 'prepare_unconfirmed'});
    else if (error.permanent || job.attempts>=5)
      store.save(job.id,{state:job.delivery || !error.permanent?'unverified':'failed',detail:'Agent Events did not confirm delivery.',reason:error.diagnosticReason ?? (error.permanent?'event_rejected':'event_unconfirmed')});
    else store.save(job.id,{next:now()+Math.min(60000,1000*2**job.attempts),reason:error.diagnosticReason ?? 'event_unconfirmed'});
  }
  return true;
}
