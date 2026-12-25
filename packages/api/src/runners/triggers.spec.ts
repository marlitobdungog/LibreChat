import type { IRunner } from '@librechat/data-schemas';
import {
  createTriggerHost,
  detectToolRecovery,
  toolOutcomesFromMessages,
  IDLE_EVENT,
  TOOL_RECOVERED_EVENT,
} from './triggers';

const runner = (over: Partial<IRunner> = {}) =>
  ({
    id: 'r1',
    user: 'u1',
    enabled: true,
    templateVersion: '1.2',
    configRevision: 0,
    trigger: { type: 'event', event: IDLE_EVENT },
    ...over,
  }) as unknown as IRunner;

function host(opts: {
  runners?: IRunner[];
  last?: string | undefined;
  outcomes?: { callId: string; tool: string; ok: boolean }[];
  policy?: object;
}) {
  const keys = new Set<string>();
  const enqueue = jest.fn(async (input: { dedupeKey: string; trigger?: { focus?: string } }) => {
    const created = !keys.has(input.dedupeKey);
    keys.add(input.dedupeKey);
    return { run: { id: 'run' } as never, created };
  });
  const access = {
    listRecentConversations: jest
      .fn()
      .mockResolvedValue([{ conversationId: 'c1', updatedAt: new Date() }]),
    readConversationSince: jest.fn().mockImplementation(async () => ({
      conversationId: 'c1',
      messages: [],
      lastMessageId: opts.last,
    })),
  };
  const h = createTriggerHost({
    listEnabledRunners: jest.fn().mockResolvedValue(opts.runners ?? [runner()]),
    enqueueRunnerRun: enqueue as never,
    access: access as never,
    getToolOutcomes: jest.fn().mockResolvedValue(opts.outcomes ?? []),
    getPolicy: () =>
      opts.policy ?? {
        enabled: true,
        allowedTriggers: ['idle', 'tool_recovery', 'manual', 'schedule'],
        limits: { idleMinutes: 15 },
      },
    now: () => 1_000_000_000,
  });
  return { h, enqueue, access };
}

describe('detectToolRecovery', () => {
  const call = (callId: string, ok: boolean, tool = 'search') => ({ callId, tool, ok });
  it('fires when a tool fails twice and then works', () => {
    expect(detectToolRecovery([call('1', false), call('2', false), call('3', true)])).toEqual({
      tool: 'search',
      callId: '3',
    });
  });
  it('does not fire for one failure then success', () => {
    expect(detectToolRecovery([call('1', false), call('2', true)])).toBeNull();
  });
  it('does not mix tools', () => {
    expect(
      detectToolRecovery([call('1', false, 'a'), call('2', false, 'b'), call('3', true, 'a')]),
    ).toBeNull();
  });
  it('reads outcomes from stored content parts', () => {
    const out = toolOutcomesFromMessages([
      {
        messageId: 'm1',
        content: [
          { type: 'tool_call', tool_call: { name: 'x', output: 'Error: boom' } },
          { type: 'tool_call', tool_call: { name: 'x', output: 'ok' } },
        ],
      },
    ]);
    expect(out.map((o) => o.ok)).toEqual([false, true]);
  });
});

describe('trigger host', () => {
  it('queues one idle run per chat state; a second sweep does nothing', async () => {
    const { h, enqueue } = host({ last: 'm9' });
    expect(await h.sweepIdle()).toBe(1);
    expect(await h.sweepIdle()).toBe(0);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ dedupeKey: 'chat:c1:m9' }));
  });

  it('skips chats with nothing new since the checkpoint', async () => {
    const { h, enqueue } = host({ last: undefined });
    expect(await h.sweepIdle()).toBe(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('asks only for chats quiet for the idle window', async () => {
    const { h, access } = host({ last: 'm1' });
    await h.sweepIdle();
    const before = access.listRecentConversations.mock.calls[0][3] as Date;
    expect(before.getTime()).toBe(1_000_000_000 - 15 * 60_000);
  });

  it('fires nothing when the admin switch or trigger kind is off', async () => {
    expect(await host({ last: 'm1', policy: { enabled: false } }).h.sweepIdle()).toBe(0);
    expect(
      await host({
        last: 'm1',
        policy: { enabled: true, allowedTriggers: ['manual'] },
      }).h.sweepIdle(),
    ).toBe(0);
  });

  it('the safety net shares the idle key, so handled chats are skipped', async () => {
    const idle = host({ last: 'm9' });
    await idle.h.sweepIdle();
    const keys = idle.enqueue.mock.calls.map((c) => c[0].dedupeKey);
    const net = host({
      last: 'm9',
      runners: [runner({ trigger: { type: 'schedule', cron: '0 3 * * *' } })],
    });
    await net.h.sweepSafetyNet();
    expect(net.enqueue.mock.calls[0][0].dedupeKey).toBe(keys[0]);
  });

  it('queues a tool-recovery run once per recovering call', async () => {
    const { h } = host({
      runners: [runner({ trigger: { type: 'event', event: TOOL_RECOVERED_EVENT } })],
      outcomes: [
        { callId: '1', tool: 't', ok: false },
        { callId: '2', tool: 't', ok: false },
        { callId: '3', tool: 't', ok: true },
      ],
    });
    expect(await h.sweepToolRecovery()).toBe(1);
    expect(await h.sweepToolRecovery()).toBe(0);
  });

  it('manual runs always queue (own request id), refuse a disabled Runner, and trim focus', async () => {
    const { h, enqueue } = host({});
    await h.fireManual(runner(), 'c1', ` ${'x'.repeat(600)} `, 'req1');
    await h.fireManual(runner(), 'c1', undefined, 'req2');
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue.mock.calls[0][0].trigger?.focus).toHaveLength(500);
    expect(await h.fireManual(runner({ enabled: false }), 'c1', undefined, 'r3')).toEqual({
      error: 'disabled',
    });
  });
});
