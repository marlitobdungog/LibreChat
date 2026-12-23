import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { RunnerMethods, CreateRunnerInput } from './runner';
import { createRunnerMethods } from './runner';
import { createRunnerIndexes } from '~/migrations/runnerIndexes';
import { createModels } from '../models';

jest.mock('~/config/winston', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}));

let mongoServer: MongoMemoryServer;
let methods: RunnerMethods;

const alice = new mongoose.Types.ObjectId().toString();
const bob = new mongoose.Types.ObjectId().toString();

const input = (over: Partial<CreateRunnerInput> = {}): CreateRunnerInput => ({
  name: 'Skill reflection',
  templateId: 'skill-reflection',
  templateVersion: '1.2',
  trigger: { type: 'event', event: 'conversation.idle', debounceMs: 900_000 },
  prompt: 'Review {{conversation}}',
  variables: { focus: 'tone' },
  tools: ['skills_read', 'skills_search'],
  modelId: 'claude-haiku-5-5',
  output: { kind: 'proposals', schema: 'skill-changes-v1', approval: 'card' },
  limits: { maxCostUsd: 0.05, timeoutMs: 120_000, maxChangesPerRun: 3 },
  ...over,
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  createModels(mongoose);
  await Promise.all([mongoose.models.Runner.init(), mongoose.models.RunnerRun.init()]);
  methods = createRunnerMethods(mongoose);
}, 60_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

afterEach(async () => {
  await mongoose.models.Runner.deleteMany({});
  await mongoose.models.RunnerRun.deleteMany({});
});

describe('runner methods', () => {
  it('creates a runner, enabled and pinned to its template version', async () => {
    const runner = await methods.createRunner(alice, input());
    expect(runner.id).toBeTruthy();
    expect(runner.enabled).toBe(true);
    expect(runner.templateVersion).toBe('1.2');
    expect(runner.configRevision).toBe(0);
    expect(await methods.getRunnerForOwner(alice, runner.id)).toMatchObject({
      name: 'Skill reflection',
    });
  });

  it("never returns another user's runner", async () => {
    const runner = await methods.createRunner(alice, input());
    expect(await methods.getRunnerForOwner(bob, runner.id)).toBeNull();
    expect(await methods.listRunnersForOwner(bob)).toEqual([]);
    expect(await methods.updateRunnerForOwner(bob, runner.id, { enabled: false })).toBeNull();
    expect((await methods.getRunnerForOwner(alice, runner.id))?.enabled).toBe(true);
  });

  it('disables and re-enables, recording who disabled it', async () => {
    const runner = await methods.createRunner(alice, input());
    const off = await methods.disableRunner(alice, runner.id);
    expect(off).toMatchObject({ enabled: false, disabledReason: 'owner' });
    const on = await methods.updateRunnerForOwner(alice, runner.id, { enabled: true });
    expect(on?.enabled).toBe(true);
    expect(on?.disabledReason).toBeUndefined();
  });

  it('bumps configRevision on config edits only, and keeps the template pin', async () => {
    const runner = await methods.createRunner(alice, input());
    const edited = await methods.updateRunnerForOwner(alice, runner.id, { prompt: 'New' });
    expect(edited).toMatchObject({ configRevision: 1, templateVersion: '1.2', prompt: 'New' });
    const toggled = await methods.updateRunnerForOwner(alice, runner.id, { enabled: false });
    expect(toggled?.configRevision).toBe(1);
  });

  it('rejects an invalid trigger type and a missing limit', async () => {
    await expect(
      methods.createRunner(alice, input({ trigger: { type: 'bogus' } as never })),
    ).rejects.toThrow();
    await expect(
      methods.createRunner(alice, input({ limits: undefined as never })),
    ).rejects.toThrow();
  });

  it('logs runs with cost, checkpoint and proposals, scoped to the owner', async () => {
    const runner = await methods.createRunner(alice, input());
    await methods.createRunnerRun({
      runnerId: runner.id,
      user: new mongoose.Types.ObjectId(alice),
      trigger: { type: 'event', event: 'conversation.idle' },
      startedAt: new Date(),
      status: 'success',
      costUsd: 0.01,
      checkpoint: { conversationId: 'c1', lastMessageId: 'm9' },
      proposals: [{ skill: 'tasks', op: 'append' }],
      appliedChangeIds: ['chg1'],
    });
    const runs = await methods.listRunnerRunsForOwner(alice, runner.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ costUsd: 0.01, checkpoint: { lastMessageId: 'm9' } });
    expect(await methods.listRunnerRunsForOwner(bob, runner.id)).toEqual([]);
  });

  it('moves the checkpoint only on a successful run', async () => {
    const runner = await methods.createRunner(alice, input());
    const run = (status: 'success' | 'error', lastMessageId: string, at: number) =>
      methods.createRunnerRun({
        runnerId: runner.id,
        user: new mongoose.Types.ObjectId(alice),
        trigger: { type: 'manual' },
        startedAt: new Date(at),
        status,
        costUsd: 0,
        checkpoint: { conversationId: 'c1', lastMessageId },
        proposals: [],
        appliedChangeIds: [],
      });
    await run('success', 'm5', 1000);
    await run('error', 'm9', 2000);
    expect(await methods.getRunnerCheckpoint(alice, runner.id, 'c1')).toMatchObject({
      lastMessageId: 'm5',
    });
    expect(await methods.getRunnerCheckpoint(bob, runner.id, 'c1')).toBeNull();
    expect(await methods.getRunnerCheckpoint(alice, runner.id, 'other')).toBeNull();
  });

  it('claims queued runs once, honouring notBefore, and settles only running runs', async () => {
    const runner = await methods.createRunner(alice, input());
    const base = {
      runnerId: runner.id,
      user: new mongoose.Types.ObjectId(alice),
      trigger: { type: 'manual' as const },
      startedAt: new Date(),
      costUsd: 0,
      proposals: [],
      appliedChangeIds: [],
    };
    await methods.enqueueRunnerRun({ ...base, status: 'queued', dedupeKey: 'a' });
    const dup = await methods.enqueueRunnerRun({ ...base, status: 'queued', dedupeKey: 'a' });
    expect(dup.created).toBe(false);
    const later = await methods.enqueueRunnerRun({
      ...base,
      status: 'queued',
      dedupeKey: 'b',
      notBefore: new Date(Date.now() + 60_000),
    } as never);
    expect(later.created).toBe(true);

    const first = await methods.claimQueuedRunnerRun(new Date());
    expect(first).toMatchObject({ status: 'running', attempts: 1 });
    expect(await methods.claimQueuedRunnerRun(new Date())).toBeNull();

    const done = await methods.settleRunnerRun(first!.id, { status: 'success', costUsd: 0.01 });
    expect(done?.status).toBe('success');
    expect(await methods.settleRunnerRun(first!.id, { status: 'error' })).toBeNull();
  });

  it('counts failures and resets them on success', async () => {
    const runner = await methods.createRunner(alice, input());
    await methods.recordRunnerOutcome(runner.id, false, new Date());
    expect((await methods.recordRunnerOutcome(runner.id, false, new Date()))?.failureCount).toBe(2);
    expect((await methods.recordRunnerOutcome(runner.id, true, new Date()))?.failureCount).toBe(0);
  });

  it('journals one change per proposal and marks undo once', async () => {
    const runner = await methods.createRunner(alice, input());
    const change = {
      user: new mongoose.Types.ObjectId(alice),
      runnerId: runner.id,
      runId: 'run1',
      proposalIndex: 0,
      skillId: 's1',
      skillName: 'tasks',
      op: 'append' as const,
      beforeBody: 'a',
      afterBody: 'a\n\nb',
      reason: 'r',
      appliedAt: new Date(),
    };
    const first = await methods.insertRunnerChange(change);
    expect(first.created).toBe(true);
    const second = await methods.insertRunnerChange(change);
    expect(second).toMatchObject({ created: false, change: { id: first.change.id } });
    expect(await methods.getRunnerChangeForOwner(bob, first.change.id)).toBeNull();
    expect(await methods.markRunnerChangeUndone(alice, first.change.id, new Date())).toBeTruthy();
    expect(await methods.markRunnerChangeUndone(alice, first.change.id, new Date())).toBeNull();
  });

  it('records one decision per proposal', async () => {
    const runner = await methods.createRunner(alice, input());
    const { run } = await methods.enqueueRunnerRun({
      runnerId: runner.id,
      user: new mongoose.Types.ObjectId(alice),
      trigger: { type: 'manual' },
      startedAt: new Date(),
      status: 'queued',
      costUsd: 0,
      proposals: [{}, {}],
      appliedChangeIds: [],
      dedupeKey: 'd',
    });
    const at = new Date();
    expect(
      await methods.decideRunnerProposal(alice, run.id, {
        index: 0,
        state: 'applied',
        changeId: 'c1',
        at,
      }),
    ).toBeTruthy();
    expect(
      await methods.decideRunnerProposal(alice, run.id, { index: 0, state: 'rejected', at }),
    ).toBeNull();
    expect(
      await methods.decideRunnerProposal(bob, run.id, { index: 1, state: 'rejected', at }),
    ).toBeNull();
    expect((await methods.getRunnerRunForOwner(alice, run.id))?.appliedChangeIds).toEqual(['c1']);
  });

  it('lists only undecided proposals of card Runners, for the owner', async () => {
    const card = await methods.createRunner(alice, input());
    const auto = await methods.createRunner(
      alice,
      input({
        output: { kind: 'proposals', schema: 'skill-changes-v1', approval: 'auto-with-undo' },
      }),
    );
    const mk = (runnerId: string, key: string) =>
      methods.enqueueRunnerRun({
        runnerId,
        user: new mongoose.Types.ObjectId(alice),
        trigger: { type: 'manual' },
        conversationId: 'c1',
        startedAt: new Date(),
        status: 'success',
        costUsd: 0,
        proposals: [{ skill: 'a' }, { skill: 'b' }],
        appliedChangeIds: [],
        dedupeKey: key,
      });
    const { run } = await mk(card.id, 'k1');
    await mk(auto.id, 'k2');
    await methods.decideRunnerProposal(alice, run.id, {
      index: 0,
      state: 'rejected',
      at: new Date(),
    });
    const pending = await methods.listPendingProposalsForOwner(alice, 'c1');
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ runId: run.id, index: 1, runnerName: 'Skill reflection' });
    expect(await methods.listPendingProposalsForOwner(bob, 'c1')).toEqual([]);
    expect(await methods.listPendingProposalsForOwner(alice, 'other')).toEqual([]);
  });

  it('builds the indexes through the migration, idempotently', async () => {
    const first = await createRunnerIndexes(mongoose.connection);
    const second = await createRunnerIndexes(mongoose.connection);
    expect([...first.collections].sort()).toEqual(['runnerchanges', 'runnerruns', 'runners']);
    expect(second).toEqual(first);
    const names = (await mongoose.models.Runner.collection.indexes()).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['id_1_tenantId_1', 'user_1_createdAt_-1']));
  });
});
