import { normalizeDiagnosticReason, openStore } from './scheduler.mjs';

const userId = /^[a-f0-9]{24}$/;
const jobId = /^once-[a-f0-9]{40}$/;
const pageSize = 40;

/** Use the authenticated LibreChat identity, never an ID from the request body. */
export function createDashboardHandlers({ env = process.env, open = openStore } = {}) {
  const permitted = (req) =>
    typeof env.AGENT_SCHEDULER_OWNER_ID === 'string' &&
    userId.test(env.AGENT_SCHEDULER_OWNER_ID) &&
    req.user?.id === env.AGENT_SCHEDULER_OWNER_ID &&
    typeof env.BRUNO_SCHEDULE_DB === 'string' &&
    env.BRUNO_SCHEDULE_DB.startsWith('/');
  const agent = () => env.AGENT_SCHEDULER_AGENT_LABEL?.trim().slice(0, 100) || null;
  const withStore = (res, action) => {
    let store;
    try {
      store = open(env.BRUNO_SCHEDULE_DB);
      return action(store);
    } catch {
      return res.status(503).json({ error: 'scheduler_unavailable' });
    } finally {
      store?.close();
    }
  };

  return {
    list(req, res) {
      res.set('Cache-Control', 'no-store');
      if (!permitted(req)) return res.json({ available: false });
      const before = req.query.before;
      const match = typeof before === 'string' && /^(\d{1,15}):(once-[a-f0-9]{40})$/.exec(before);
      if (before !== undefined && !match) return res.status(400).json({ error: 'invalid_cursor' });
      return withStore(res, (store) => {
        const cursor = match ? { due: Number(match[1]), id: match[2] } : null;
        const results = store.list(pageSize + 1, cursor);
        const jobs = results.slice(0, pageSize).map(({ id, due, state, prompt, destination, reason }) => ({
          id,
          runAt: new Date(due).toISOString(),
          state,
          prompt,
          destination,
          reason: normalizeDiagnosticReason(reason),
        }));
        const last = results[pageSize - 1];
        return res.json({
          available: true,
          agent: agent(),
          jobs,
          next: results.length > pageSize ? `${last.due}:${last.id}` : null,
        });
      });
    },
    cancel(req, res) {
      res.set('Cache-Control', 'no-store');
      if (!permitted(req)) return res.status(404).json({ error: 'not_found' });
      const { id } = req.params;
      if (typeof id !== 'string' || !jobId.test(id)) {
        return res.status(404).json({ error: 'not_found' });
      }
      return withStore(res, (store) => {
        if (!store.get(id)) return res.status(404).json({ error: 'not_found' });
        const result = store.disable(id);
        if (!result.disabled) return res.status(409).json({ error: 'not_pending' });
        return res.json({ id, state: 'disabled' });
      });
    },
  };
}
