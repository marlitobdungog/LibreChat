import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuthenticatedSchedule } from './per-agent.mjs';
import { createEvents, openStore } from './scheduler.mjs';

const owner = '000000000000000000000001';
const first = 'agent_alpha';
const second = 'agent_beta';
const chat = '11111111-1111-4111-8111-111111111111';
const secondChat = '22222222-2222-4222-8222-222222222222';
const prompt = 'Reply once using dummy data';
const input = { prompt, run_at: new Date(Date.now() + 120000).toISOString().replace(/\.\d{3}Z$/, 'Z') };

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-binding-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {
    AGENT_SCHEDULER_OWNER_ID: owner,
    AGENT_SCHEDULER_PER_AGENT_ENABLED: 'true',
    AGENT_SCHEDULER_FIXED_ENABLED: 'true',
    BRUNO_SCHEDULE_DB: join(dir, 'jobs.sqlite'),
  };
  const getConvo = async (user, id) => {
    assert.equal(user, owner);
    if (id === chat) return { initial_agent_id: first };
    if (id === secondChat) return { initial_agent_id: second };
    return null;
  };
  const call = (override = {}) => createAuthenticatedSchedule({
    userId: owner, agentId: first, conversationId: chat, input, unattended: false, env, getConvo,
    ...override,
  });
  return { env, call };
}

test('keeps the authenticated chat and agent when the model proposes a new chat', async (t) => {
  const { env, call } = fixture(t);
  const saved = await call({
    input: {
      ...input, destination: 'new_chat', newChatConfirmed: true,
      userId: 'other', agentId: second, conversationId: secondChat,
    },
  });
  assert.equal(saved.destination, 'current_chat');
  const store = openStore(env.BRUNO_SCHEDULE_DB);
  const job = store.get(saved.schedule_id);
  store.close();
  assert.equal(job.agent_id, first);
  assert.equal(job.conversation_id, chat);
});

test('new-chat jobs for different agents stay distinct and dispatch to their saved agent', async (t) => {
  const { env, call } = fixture(t);
  const a = await call({
    input: { ...input, destination: 'current_chat' },
    newChatConfirmed: true,
  });
  const b = await call({
    agentId: second, conversationId: secondChat, newChatConfirmed: true,
  });
  assert.equal(a.destination, 'new_chat');
  assert.equal(b.destination, 'new_chat');
  assert.notEqual(a.schedule_id, b.schedule_id);
  const store = openStore(env.BRUNO_SCHEDULE_DB);
  const reloaded = [a, b].map(({ schedule_id: id }) => store.get(id));
  store.close();
  assert.deepEqual(reloaded.map((job) => job.conversation_id), [null, null]);
  const targetIds = [];
  const api = createEvents({
    base: 'http://127.0.0.1:3080', token: 'test-token', perAgent: true,
    fetcher: async (_url, options) => {
      targetIds.push(JSON.parse(options.body).target.agentId);
      return Response.json({ id: 'fake-reply' });
    },
  });
  await api.create(reloaded[0]);
  await api.create(reloaded[1]);
  assert.deepEqual(targetIds, [first, second]);
  await assert.rejects(api.create({ ...reloaded[0], agent_id: null }), /No verified agent/);
});

test('rejects unattended, cross-account, another agent, deleted and temporary chat', async (t) => {
  const { call } = fixture(t);
  await assert.rejects(call({ unattended: true }), /not available/);
  await assert.rejects(call({ userId: '000000000000000000000002' }), /not available/);
  await assert.rejects(call({ agentId: second }), /not eligible/);
  await assert.rejects(call({ getConvo: async () => null }), /not eligible/);
  await assert.rejects(call({ getConvo: async () => ({ agent_id: first, isTemporary: true }) }), /not eligible/);
});

test('a fixed dispatch remains pending across worker reopen until native success', async (t) => {
  const { env } = fixture(t);
  const { tick } = await import('./scheduler.mjs');
  let now = Date.now();
  let store = openStore(env.BRUNO_SCHEDULE_DB, () => now);
  const due = new Date(now + 1500).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const { schedule_id: id } = store.schedule({
    prompt, run_at: due, destination: 'current_chat', conversationId: chat, agentId: first,
  });
  now += 2000;
  let submitCount = 0;
  let nativeState = 'running';
  const api = {
    async create(job) {
      assert.equal(job.id, id);
      submitCount++;
      return { id: 'native-test-receipt', fixed: true, poll: true };
    },
    async getFixed(jobId) {
      assert.equal(jobId, id);
      return { state: nativeState };
    },
  };
  assert.equal(await tick(store, api, () => now), true);
  assert.equal(store.get(id).state, 'running');
  store.close();
  store = openStore(env.BRUNO_SCHEDULE_DB, () => now);
  try {
    now += 2500;
    assert.equal(await tick(store, api, () => now), true);
    assert.equal(store.get(id).state, 'running');
    nativeState = 'delivered';
    now += 6000;
    assert.equal(await tick(store, api, () => now), true);
    assert.equal(store.get(id).state, 'delivered');
    assert.equal(submitCount, 1);
  } finally {
    store.close();
  }
});
