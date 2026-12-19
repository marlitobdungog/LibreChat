import { timingSafeEqual } from 'node:crypto';
import { openStore } from './scheduler.mjs';

const idPattern = /^once-[a-f0-9]{40}$/;
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const secureEqual = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string' || right.length < 32) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};

export function createFixedBridge({ getConvo, getNativeByRequestId, native, env = process.env }) {
  const fail = (res, status, error) => res.status(status).json({ error });
  const owner = () => env.AGENT_SCHEDULER_OWNER_ID;
  const enabled = () =>
    env.AGENT_SCHEDULER_FIXED_ENABLED === 'true' &&
    /^[a-f0-9]{24}$/.test(owner() ?? '') &&
    env.BRUNO_SCHEDULE_DB?.startsWith('/');
  const keyAllowed = (req) =>
    enabled() &&
    req.user?.id === owner() &&
    req.apiKeyBound !== true &&
    typeof req.apiKeyId === 'string' &&
    req.apiKeyId === env.AGENT_SCHEDULER_WORKER_KEY_ID;
  async function eligible(conversationId, agentId) {
    if (
      !/^[a-f0-9-]{36}$/i.test(conversationId ?? '') ||
      !/^agent_[A-Za-z0-9_-]{4,100}$/.test(agentId ?? '')
    )
      return null;
    const convo = await getConvo(owner(), conversationId);
    if (
      !convo ||
      convo.isTemporary ||
      convo.expiredAt ||
      convo.isEventBound ||
      (convo.initial_agent_id ?? convo.agent_id) !== agentId
    )
      return null;
    // The native validated arm/fire path rechecks chat ownership, agent, last committed
    // assistant message, grant policy, project, and account state.
    return convo;
  }
  function readJob(id) {
    if (!idPattern.test(id ?? '')) return null;
    const store = openStore(env.BRUNO_SCHEDULE_DB);
    try {
      return store.get(id);
    } finally {
      store.close();
    }
  }
  const requestId = (id) => 'alpha-one-time:' + id;
  return {
    async validate(req, res) {
      res.set('Cache-Control', 'no-store');
      if (
        !enabled() ||
        !loopback.has(req.socket?.remoteAddress) ||
        !secureEqual(req.get('X-Alpha-Scheduler-Validate'), env.AGENT_SCHEDULER_VALIDATE_SECRET)
      ) {
        return fail(res, 404, 'Not found');
      }
      const { conversationId, agentId } = req.body ?? {};
      if (!(await eligible(conversationId, agentId))) {
        return fail(
          res,
          409,
          'This chat cannot receive scheduled replies. Ask whether a new chat is okay.',
        );
      }
      return res.json({ eligible: true });
    },
    async prepare(req, res) {
      if (!keyAllowed(req)) return fail(res, 404, 'Not found');
      const job = readJob(req.params.id);
      if (
        !job ||
        job.state !== 'running' ||
        job.destination !== 'current_chat' ||
        job.due > Date.now() ||
        job.fixed_attempted
      )
        return fail(res, 409, 'Job is not ready');
      const convo = await eligible(job.conversation_id, job.agent_id);
      if (!convo) return fail(res, 409, 'The saved chat is no longer eligible');
      // Reserve a DISABLED native record; only the single authorised worker may fire it.
      // Native validation and capacity/owner policy are used rather than bypassed.
      req.body = {
        name: 'Alpha one-time check',
        prompt:
          'Perform this one-time scheduled check. Do not use scheduling tools.\n\n' + job.prompt,
        agent_id: job.agent_id,
        cadence: { frequency: 'daily', hour: 0, minute: 0 },
        timezone: 'UTC',
        target: 'fixed',
        targetConversationId: job.conversation_id,
        ...(convo.chatProjectId && { chatProjectId: convo.chatProjectId }),
        enabled: false,
        clientRequestId: requestId(job.id),
      };
      return native.createSchedule(req, res);
    },
    async status(req, res) {
      if (!keyAllowed(req) || env.AGENT_SCHEDULER_PER_AGENT_ENABLED !== 'true') {
        return fail(res, 404, 'Not found');
      }
      res.set('Cache-Control', 'no-store');
      const job = readJob(req.params.id);
      if (!job || job.destination !== 'current_chat' || !job.fixed_attempted) {
        return fail(res, 404, 'Not found');
      }
      const row = await getNativeByRequestId(owner(), requestId(job.id));
      if (!row || row.enabled || row.target !== 'fixed' ||
          row.targetConversationId !== job.conversation_id || row.agent_id !== job.agent_id) {
        return fail(res, 404, 'Not found');
      }
      const run = row.lastRun;
      if (run?.status === 'success' && run.conversationId === job.conversation_id) {
        return res.json({ state: 'delivered', reason: null });
      }
      if (run?.status === 'requires_action') {
        return res.json({ state: 'unverified', reason: 'needs_action' });
      }
      if (run?.status === 'error') {
        return res.json({ state: 'failed', reason: 'native_failed' });
      }
      if (typeof run?.status === 'string' && run.status.startsWith('skipped')) {
        return res.json({ state: 'failed', reason: 'native_skipped' });
      }
      if (run?.status === 'started') return res.json({ state: 'running', reason: 'waiting' });
      return res.json({ state: 'running', reason: run == null ? 'waiting' : 'unknown' });
    },
    async run(req, res) {
      if (!keyAllowed(req)) return fail(res, 404, 'Not found');
      const job = readJob(req.params.id);
      if (
        !job ||
        job.state !== 'running' ||
        job.destination !== 'current_chat' ||
        job.due > Date.now() ||
        job.fixed_attempted
      )
        return fail(res, 409, 'Job is not ready');
      const row = await getNativeByRequestId(owner(), requestId(job.id));
      if (
        !row ||
        row.enabled ||
        row.target !== 'fixed' ||
        row.targetConversationId !== job.conversation_id ||
        row.agent_id !== job.agent_id
      ) {
        return fail(res, 409, 'No matching fixed schedule');
      }
      // Cross-process fence: do not replay a native manual fire if a reply was lost.
      const store = openStore(env.BRUNO_SCHEDULE_DB);
      try {
        if (!store.markFixedAttempt(job.id)) return fail(res, 409, 'Job was already submitted');
      } finally {
        store.close();
      }
      req.params = { id: row.id };
      return native.runScheduleNow(req, res);
    },
  };
}
