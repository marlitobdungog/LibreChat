import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDashboardHandlers } from './dashboard.mjs';
import { openStore } from './scheduler.mjs';

const owner = '0123456789abcdef01234567';
const now = Date.parse('2027-01-01T00:00:00Z');

function response() {
  return {
    code: 200,
    headers: {},
    set(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function fixture() {
  const db = openStore(':memory:', () => now);
  let opened = 0;
  const handlers = createDashboardHandlers({
    env: {
      AGENT_SCHEDULER_OWNER_ID: owner,
      BRUNO_SCHEDULE_DB: '/private/jobs.sqlite',
      AGENT_SCHEDULER_AGENT_LABEL: 'Test Agent',
    },
    open: () => {
      opened++;
      return { ...db, close() {} };
    },
  });
  return { db, handlers, opens: () => opened };
}

const req = (id = owner, query = {}, params = {}) => ({ user: { id }, query, params });
const add = (db, prompt, after = 2000) =>
  db.schedule({ prompt, run_at: new Date(now + after).toISOString().replace('.000Z', 'Z') });

test('no account except the owner can list or cancel jobs, even with a claimed owner in the body', () => {
  const { db, handlers, opens } = fixture();
  try {
    const job = add(db, 'private');
    for (const caller of [{}, req('aaaaaaaaaaaaaaaaaaaaaaaa'), req('0123456789abcdef01234568')]) {
      const listed = handlers.list({ ...caller, body: { userId: owner } }, response());
      assert.deepEqual(listed.body, { available: false });
      const cancelled = handlers.cancel(
        { ...caller, params: { id: job.schedule_id }, body: { userId: owner } },
        response(),
      );
      assert.equal(cancelled.code, 404);
    }
    assert.equal(opens(), 0);
    assert.equal(db.get(job.schedule_id).state, 'scheduled');
  } finally {
    db.close();
  }
});

test('owner pages through jobs without exposing event credentials or internal errors', () => {
  const { db, handlers } = fixture();
  try {
    for (let i = 0; i < 43; i++) add(db, `dummy ${i}`);
    const first = handlers.list(req(), response());
    const second = handlers.list(req(owner, { before: first.body.next }), response());
    assert.equal(first.headers['Cache-Control'], 'no-store');
    assert.equal(first.body.jobs.length, 40);
    assert.equal(second.body.jobs.length, 3);
    assert.equal(second.body.next, null);
    assert.equal(new Set([...first.body.jobs, ...second.body.jobs].map((job) => job.id)).size, 43);
    assert.equal(first.body.agent, 'Test Agent');
    assert.equal(first.body.jobs[0].destination, 'new_chat');
    assert.equal(first.body.jobs[0].reason, null);
    assert.deepEqual(Object.keys(first.body.jobs[0]).sort(), [
      'destination',
      'id',
      'prompt',
      'reason',
      'runAt',
      'state',
    ]);
    assert.equal(handlers.list(req(owner, { before: 'bad' }), response()).code, 400);
  } finally {
    db.close();
  }
});

test('dashboard exposes only allowlisted reason codes and maps unsafe legacy values to unknown', () => {
  let at = now;
  const db = openStore(':memory:', () => at);
  const handlers = createDashboardHandlers({
    env: {
      AGENT_SCHEDULER_OWNER_ID: owner,
      BRUNO_SCHEDULE_DB: '/private/jobs.sqlite',
      AGENT_SCHEDULER_AGENT_LABEL: 'Test Agent',
    },
    open: () => ({ ...db, close() {} }),
  });
  try {
    const accepted = add(db, 'dummy safe reason');
    const rejected = add(db, 'dummy unsafe reason', 3000);
    at += 5000;
    db.claim();
    db.save(accepted.schedule_id, { state: 'failed', reason: 'prepare_rejected' });
    db.claim();
    db.save(rejected.schedule_id, {
      state: 'failed',
      detail: 'private legacy detail remains internal',
      reason: 'Bearer super-secret internal exception text',
    });
    const listed = handlers.list(req(), response());
    const jobs = new Map(listed.body.jobs.map((job) => [job.prompt, job]));
    assert.equal(jobs.get('dummy safe reason').reason, 'prepare_rejected');
    assert.equal(jobs.get('dummy unsafe reason').reason, 'unknown');
    assert.doesNotMatch(JSON.stringify(listed.body), /super-secret|private legacy detail/);
  } finally {
    db.close();
  }
});

test('cancel is idempotent but cannot stop an already claimed job', () => {
  let at = now;
  const db = openStore(':memory:', () => at);
  const handlers = createDashboardHandlers({
    env: { AGENT_SCHEDULER_OWNER_ID: owner, BRUNO_SCHEDULE_DB: '/private/jobs.sqlite' },
    open: () => ({ ...db, close() {} }),
  });
  try {
    const one = add(db, 'cancel me');
    const two = add(db, 'let me run');
    const pending = req(owner, {}, { id: one.schedule_id });
    assert.equal(handlers.cancel(pending, response()).body.state, 'disabled');
    assert.equal(handlers.cancel(pending, response()).code, 200);
    at += 3000;
    assert.equal(db.claim().id, two.schedule_id);
    assert.equal(handlers.cancel(req(owner, {}, { id: two.schedule_id }), response()).code, 409);
    assert.equal(db.get(two.schedule_id).state, 'running');
  } finally {
    db.close();
  }
});
