import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFixedBridge } from './fixed-bridge.mjs';
import { openStore } from './scheduler.mjs';

const owner = 'abcdefabcdefabcdefabcdef';
const agent = 'agent_test_fixture';
const conversationId = 'f5cfaf83-3d54-5a8b-a964-f3efed1953a5';
const workerKey = 'alpha-worker';
const secret = 'c'.repeat(64);
function response() {
  return {
    code: 200,
    headers: {},
    set(name, value) {
      this.headers[name] = value;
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

test('fixed route uses only the validated, claimed record and fences repeat dispatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'alpha-fixed-'));
  const path = join(dir, 'jobs.sqlite');
  let time = Date.now() - 5000;
  const store = openStore(path, () => time);
  const runAt = new Date(time + 2000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const job = store.schedule({
    prompt: 'Reply TEST OK',
    run_at: runAt,
    destination: 'current_chat',
    conversationId,
    agentId: agent,
  });
  time += 4000;
  store.claim();
  let calls = 0;
  let nativeRequest;
  const bridge = createFixedBridge({
    getConvo: async (user, chat) => {
      assert.equal(user, owner);
      return chat === conversationId ? { agent_id: agent } : null;
    },
    getNativeByRequestId: async (user, id) => {
      assert.equal(user, owner);
      assert.equal(id, 'alpha-one-time:' + job.schedule_id);
      return {
        id: 'native-ref',
        enabled: false,
        target: 'fixed',
        targetConversationId: conversationId,
        agent_id: agent,
      };
    },
    native: {
      createSchedule(req, res) {
        nativeRequest = req.body;
        return res.status(201).json({ id: 'native-ref' });
      },
      runScheduleNow(req, res) {
        calls++;
        assert.equal(req.params.id, 'native-ref');
        return res.json({ conversationId });
      },
    },
    env: {
      AGENT_SCHEDULER_FIXED_ENABLED: 'true',
      AGENT_SCHEDULER_OWNER_ID: owner,
      BRUNO_SCHEDULE_DB: path,
      AGENT_SCHEDULER_VALIDATE_SECRET: secret,
      AGENT_SCHEDULER_WORKER_KEY_ID: workerKey,
    },
  });
  const req = {
    user: { id: owner },
    apiKeyId: workerKey,
    params: { id: job.schedule_id },
    body: { conversationId: 'forged-target', prompt: 'forged-prompt' },
  };
  try {
    const rejected = await bridge.prepare({ ...req, apiKeyId: 'other-key' }, response());
    assert.equal(rejected.code, 404);
    const external = await bridge.validate(
      {
        socket: { remoteAddress: '1.2.3.4' },
        get: () => secret,
        body: { conversationId, agentId: agent },
      },
      response(),
    );
    assert.equal(external.code, 404);
    const local = await bridge.validate(
      {
        socket: { remoteAddress: '127.0.0.1' },
        get: () => secret,
        body: { conversationId, agentId: agent },
      },
      response(),
    );
    assert.equal(local.body.eligible, true);
    await bridge.prepare({ ...req }, response());
    assert.equal(nativeRequest.enabled, false);
    assert.equal(nativeRequest.targetConversationId, conversationId);
    assert.match(nativeRequest.prompt, /Reply TEST OK/);
    assert.doesNotMatch(nativeRequest.prompt, /forged/);
    assert.equal((await bridge.run({ ...req }, response())).body.conversationId, conversationId);
    assert.equal((await bridge.run({ ...req }, response())).code, 409);
    assert.equal(calls, 1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fixed status maps only confirmed native outcomes to bounded reason codes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'alpha-fixed-status-'));
  const path = join(dir, 'jobs.sqlite');
  let time = Date.now() - 5000;
  const store = openStore(path, () => time);
  const runAt = new Date(time + 2000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const job = store.schedule({
    prompt: 'Reply TEST OK',
    run_at: runAt,
    destination: 'current_chat',
    conversationId,
    agentId: agent,
  });
  time += 4000;
  store.claim();
  store.markFixedAttempt(job.schedule_id);
  let nativeStatus = 'started';
  const bridge = createFixedBridge({
    getConvo: async () => null,
    getNativeByRequestId: async () => ({
      id: 'private-native-id',
      enabled: false,
      target: 'fixed',
      targetConversationId: conversationId,
      agent_id: agent,
      lastRun: { status: nativeStatus },
    }),
    native: {},
    env: {
      AGENT_SCHEDULER_FIXED_ENABLED: 'true',
      AGENT_SCHEDULER_PER_AGENT_ENABLED: 'true',
      AGENT_SCHEDULER_OWNER_ID: owner,
      BRUNO_SCHEDULE_DB: path,
      AGENT_SCHEDULER_WORKER_KEY_ID: workerKey,
    },
  });
  try {
    const denied = response();
    await bridge.status(
      {
        user: { id: '0123456789abcdef01234568' },
        apiKeyId: workerKey,
        apiKeyBound: false,
        params: { id: job.schedule_id },
      },
      denied,
    );
    assert.equal(denied.code, 404);
    assert.deepEqual(denied.body, { error: 'Not found' });

    for (const [status, expected] of [
      ['started', { state: 'running', reason: 'waiting' }],
      ['requires_action', { state: 'unverified', reason: 'needs_action' }],
      ['error', { state: 'failed', reason: 'native_failed' }],
      ['skipped_balance', { state: 'failed', reason: 'native_skipped' }],
      ['provider-private-exception', { state: 'running', reason: 'unknown' }],
    ]) {
      nativeStatus = status;
      const res = response();
      await bridge.status(
        {
          user: { id: owner },
          apiKeyId: workerKey,
          apiKeyBound: false,
          params: { id: job.schedule_id },
        },
        res,
      );
      assert.deepEqual(res.body, expected);
      assert.equal(res.headers['Cache-Control'], 'no-store');
      assert.doesNotMatch(JSON.stringify(res.body), /provider-private|private-native-id/);
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
