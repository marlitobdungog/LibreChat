import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMethods, createModels, tenantStorage } from '@librechat/data-schemas';
import { createAgentTriggerService } from '../agents/triggers/service';
import { withCapacitySlot } from './capacity';
import { startScheduleEngine } from './engine';
import type { ScheduleEngineDeps, ScheduleLimits } from './types';

const LIMITS: ScheduleLimits = {
  enabled: true,
  maxPerUser: 10,
  minIntervalMinutes: 60,
  autoDisableAfterFailures: 5,
  admissionConcurrency: 20,
  fireConcurrency: 5,
  mcpPreflightConcurrency: 3,
  mcpPreflightTimeoutMs: 300_000,
  requireProject: false,
};

it('delivers one reply to the original chat across a scheduler restart', async () => {
  const mongo = await MongoMemoryServer.create({ instance: { args: ['--nounixsocket'] } });
  const db = new mongoose.Mongoose();
  createModels(db);
  const methods = createMethods(db);
  const user = new db.Types.ObjectId();
  const owner = { userId: user.toString(), tenantId: 'synthetic' };
  const conversationId = randomUUID();
  const id = randomUUID();
  const anchor = randomUUID();
  const ambiguousId = randomUUID();
  const missedId = randomUUID();
  const stale = new Date(Math.floor(Date.now() / 60000) * 60000 - 3600000);
  const due = new Date(Math.floor(Date.now() / 60000) * 60000);
  const replies: string[] = [];
  const worker = createAgentTriggerService({
    methods: {
      ...methods,
      getAgentTriggerDeliveryBatch: ({ id, batchMemberIds }) =>
        methods.getAgentTriggerDeliveryBatch({
          id,
          batchMemberIds: batchMemberIds?.map(
            (value) => new mongoose.Types.ObjectId(String(value)),
          ),
        }),
    },
    mintToken: () => 'synthetic',
    deliveryOptions: { tickMs: 10, concurrency: 1 },
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      replies.push(body.conversationId);
      await tenantStorage.run(owner, async () => {
        await methods.saveMessage(owner, {
          conversationId: body.conversationId,
          messageId: randomUUID(),
          parentMessageId: body.parentMessageId,
          text: 'Simulated reply',
          isCreatedByUser: false,
        });
        await methods.recordRunOutcome({
          scheduleId: id,
          scheduledFor: due,
          status: 'success',
          conversationId: body.conversationId,
          autoDisableAfterFailures: 5,
        });
      });
      return Response.json({
        fixedDispatchVersion: 1,
        conversationId: body.conversationId,
        deliveryKey: body.clientRequestId,
        status: 'started',
        generationCreatedAt: Date.now(),
      });
    },
  });
  try {
    await db.connect(mongo.getUri());
    await methods.ensureScheduleIndexes();
    await worker.initialize({ address: { address: '127.0.0.1', family: 'IPv4', port: 3080 } });
    await tenantStorage.run(owner, async () => {
      await methods.saveConvo(owner, { conversationId, endpoint: 'agents', agent_id: 'agent' });
      await methods.saveMessage(owner, {
        conversationId,
        messageId: anchor,
        text: 'Original',
        isCreatedByUser: false,
      });
      for (const staleId of [missedId, ambiguousId]) {
        await methods.createSchedule({
          id: staleId,
          user,
          name: 'Missed',
          agent_id: 'agent',
          prompt: 'Do not reply',
          target: 'new',
          timezone: 'UTC',
          cadence: {
            frequency: 'once',
            date: stale.toISOString().slice(0, 10),
            hour: stale.getUTCHours(),
            minute: stale.getUTCMinutes(),
          },
          enabled: true,
          nextRunAt: stale,
        });
      }
      // A crashed worker may have already sent this occurrence before losing its lease.
      await methods.reserveStartedRun({
        user,
        scheduleId: ambiguousId,
        conversationId: randomUUID(),
        scheduledFor: stale,
        firedAt: due,
        deliveryKey: randomUUID(),
        capacitySlot: 2,
        configRevision: 0,
      });
      await methods.createSchedule({
        id,
        user,
        name: 'Synthetic',
        agent_id: 'agent',
        prompt: 'Reply once',
        target: 'fixed',
        targetConversationId: conversationId,
        timezone: 'UTC',
        cadence: {
          frequency: 'once',
          date: due.toISOString().slice(0, 10),
          hour: due.getUTCHours(),
          minute: due.getUTCMinutes(),
        },
        enabled: true,
        nextRunAt: due,
      });
    });
    const deps = {
      methods,
      getLimits: async () => ({ ...LIMITS, fixed: true, fixedDispatch: true }),
      getUserContext: async () => ({ id: owner.userId, tenantId: owner.tenantId, role: 'USER' }),
      runInTenantContext: (_user, fn) => tenantStorage.run(owner, fn),
      enqueueTrigger: worker.enqueue,
      isOutOfBalance: async () => false,
      preflightMCP: jest.fn().mockResolvedValue([]),
      agentAccess: async () => 'ok',
      projectAccess: async () => 'ok',
      hasScheduleAccess: async () => true,
      resolveFiles: async () => [],
      getTriggerDelivery: async () => null,
      getJobStatus: async () => null,
      abortScheduledJob: async () => true,
      clearReconciledJob: async () => undefined,
      isOwnerDeleting: async () => false,
      isTermsBlocked: async () => false,
      isGloballyDisabled: async () => false,
      countActiveRunsGlobal: async () => 0,
      withGlobalCapacitySlot: (cap, claim) =>
        withCapacitySlot(cap, methods.getCapacityOccupancy, claim),
    } as ScheduleEngineDeps;
    const tick = async () => {
      const engine = startScheduleEngine(deps);
      try {
        await engine.reconcile();
        await engine.runTick();
      } finally {
        engine.stop();
      }
    };
    await tick();
    const read = () => tenantStorage.run(owner, () => methods.getScheduleById(id, owner.userId));
    for (let i = 0; i < 100 && !(await read())?.lastRun; i++)
      await new Promise((resolve) => setTimeout(resolve, 25));
    expect(await read()).toMatchObject({
      oneTimeState: 'consumed',
      lastRun: { status: 'success', scheduledFor: due, conversationId },
    });
    await tick();
    expect((await read())?.nextRunAt).toBeUndefined();
    expect(replies).toEqual([conversationId]);
    const ambiguous = await tenantStorage.run(owner, () =>
      methods.getScheduleById(ambiguousId, owner.userId),
    );
    expect(ambiguous?.oneTimeState).toBe('consumed');
    expect(ambiguous?.lastRun).toBeUndefined();
    expect(ambiguous?.nextRunAt).toBeUndefined();
    expect(
      await tenantStorage.run(owner, () => methods.getScheduleById(missedId, owner.userId)),
    ).toMatchObject({ oneTimeState: 'missed', runCount: 0 });
    expect(
      await db.models.Message.countDocuments({
        conversationId,
        parentMessageId: anchor,
        text: 'Simulated reply',
      }),
    ).toBe(1);
  } finally {
    await worker.stop();
    await db.disconnect();
    await mongo.stop();
  }
}, 30000);
