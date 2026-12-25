import type { IRunner, IRunnerRun, CreateRunnerRunInput } from '@librechat/data-schemas';
import type { ConversationAccess } from './conversation';

export const IDLE_EVENT = 'conversation.idle';
export const TOOL_RECOVERED_EVENT = 'conversation.tool_recovered';
/** A tool that failed this many times in a chat and then worked is a recovery. */
export const MIN_FAILURES_FOR_RECOVERY = 2;
export const MAX_FOCUS_CHARS = 500;

export interface ToolOutcome {
  /** Unique per call; the run key names the call that completed the recovery. */
  callId: string;
  tool: string;
  ok: boolean;
}

/**
 * The tool that failed at least `min` times in a row and then succeeded, with the call that
 * recovered it. One failure then a success is not a recovery. Returns the first recovery.
 */
export function detectToolRecovery(
  calls: ToolOutcome[],
  min: number = MIN_FAILURES_FOR_RECOVERY,
): { tool: string; callId: string } | null {
  const streak = new Map<string, number>();
  for (const call of calls) {
    if (!call.ok) {
      streak.set(call.tool, (streak.get(call.tool) ?? 0) + 1);
    } else {
      if ((streak.get(call.tool) ?? 0) >= min) return { tool: call.tool, callId: call.callId };
      streak.set(call.tool, 0);
    }
  }
  return null;
}

interface StoredPart {
  type?: string;
  tool_call?: { id?: string; name?: string; output?: unknown; error?: unknown };
}

/**
 * Tool outcomes from stored message content, oldest first. A call counts as failed when it
 * carries an error or its output starts with "Error": the stored parts have no status field,
 * so this is a heuristic, and a wrong guess only means a missed or an extra review.
 */
export function toolOutcomesFromMessages(
  messages: { messageId: string; content?: StoredPart[] }[],
): ToolOutcome[] {
  const outcomes: ToolOutcome[] = [];
  for (const message of messages) {
    (message.content ?? []).forEach((part, index) => {
      const call = part?.type === 'tool_call' ? part.tool_call : undefined;
      if (!call?.name) return;
      const output = typeof call.output === 'string' ? call.output.trim() : undefined;
      const failed = call.error != null || (output != null && /^(tool )?error\b/i.test(output));
      outcomes.push({
        callId: call.id ?? `${message.messageId}:${index}`,
        tool: call.name,
        ok: !failed,
      });
    });
  }
  return outcomes;
}

export interface TriggerPolicy {
  enabled?: boolean;
  allowedTriggers?: string[];
  limits?: { idleMinutes?: number };
}

export interface TriggerHostDeps {
  listEnabledRunners: (type: IRunner['trigger']['type'], event?: string) => Promise<IRunner[]>;
  enqueueRunnerRun: (
    input: CreateRunnerRunInput & { dedupeKey: string },
  ) => Promise<{ run: IRunnerRun; created: boolean }>;
  access: ConversationAccess;
  getToolOutcomes: (user: string, conversationId: string) => Promise<ToolOutcome[]>;
  getPolicy: () => Promise<TriggerPolicy | undefined> | TriggerPolicy | undefined;
  now?: () => number;
}

const owner = (runner: IRunner) => String(runner.user);

/**
 * Starts Runner runs from conversation events. It only queues `RunnerRun` rows; the executor
 * that runs them is separate. Every start is keyed, so repeating a sweep, restarting the
 * server or running two replicas queues a given cause once.
 */
export function createTriggerHost(deps: TriggerHostDeps): TriggerHost {
  const now = () => (deps.now ? deps.now() : Date.now());

  const allowed = async (kind: string) => {
    const policy = await deps.getPolicy();
    return policy?.enabled === true && (policy.allowedTriggers ?? []).includes(kind);
  };

  async function queue(
    runner: IRunner,
    conversationId: string,
    dedupeKey: string,
    trigger: CreateRunnerRunInput['trigger'],
  ) {
    return await deps.enqueueRunnerRun({
      runnerId: runner.id,
      user: runner.user,
      templateVersion: runner.templateVersion,
      configRevision: runner.configRevision,
      conversationId,
      dedupeKey,
      trigger,
      startedAt: new Date(now()),
      status: 'queued',
      costUsd: 0,
      proposals: [],
      appliedChangeIds: [],
    });
  }

  /**
   * Chats quiet for the Runner's idle window that have messages the Runner has not reflected on.
   * One run per chat state (its last message), so a second idle window with no new messages
   * does not fire again, and a busy chat fires at most once per idle window.
   */
  async function sweepIdle(lookbackMs = 24 * 60 * 60 * 1000): Promise<number> {
    if (!(await allowed('idle'))) return 0;
    let queued = 0;
    for (const runner of await deps.listEnabledRunners('event', IDLE_EVENT)) {
      const minutes = Number(
        runner.trigger.eventParams?.idleMinutes ??
          (await deps.getPolicy())?.limits?.idleMinutes ??
          15,
      );
      const before = new Date(now() - minutes * 60_000);
      const since = new Date(now() - lookbackMs);
      for (const convo of await deps.access.listRecentConversations(
        owner(runner),
        since,
        100,
        before,
      )) {
        const slice = await deps.access.readConversationSince(
          owner(runner),
          runner.id,
          convo.conversationId,
        );
        if (!slice?.lastMessageId) continue;
        const { created } = await queue(
          runner,
          convo.conversationId,
          `chat:${convo.conversationId}:${slice.lastMessageId}`,
          { type: 'event', event: IDLE_EVENT },
        );
        if (created) queued++;
      }
    }
    return queued;
  }

  /**
   * The nightly safety net: every chat changed since the Runner last reflected on it, whatever
   * events were missed (a restart, a lost sweep). Shares the idle key, so a chat the idle
   * trigger already handled is skipped.
   */
  async function sweepSafetyNet(lookbackMs = 24 * 60 * 60 * 1000): Promise<number> {
    if (!(await allowed('schedule'))) return 0;
    let queued = 0;
    for (const runner of await deps.listEnabledRunners('schedule')) {
      const since = new Date(now() - lookbackMs);
      for (const convo of await deps.access.listRecentConversations(owner(runner), since, 200)) {
        const slice = await deps.access.readConversationSince(
          owner(runner),
          runner.id,
          convo.conversationId,
        );
        if (!slice?.lastMessageId) continue;
        const { created } = await queue(
          runner,
          convo.conversationId,
          `chat:${convo.conversationId}:${slice.lastMessageId}`,
          { type: 'schedule' },
        );
        if (created) queued++;
      }
    }
    return queued;
  }

  /** A tool that failed twice and then worked, in a chat touched since the last sweep. */
  async function sweepToolRecovery(lookbackMs = 60 * 60 * 1000): Promise<number> {
    if (!(await allowed('tool_recovery'))) return 0;
    let queued = 0;
    for (const runner of await deps.listEnabledRunners('event', TOOL_RECOVERED_EVENT)) {
      const since = new Date(now() - lookbackMs);
      for (const convo of await deps.access.listRecentConversations(owner(runner), since, 100)) {
        const found = detectToolRecovery(
          await deps.getToolOutcomes(owner(runner), convo.conversationId),
        );
        if (!found) continue;
        const { created } = await queue(
          runner,
          convo.conversationId,
          `recovery:${convo.conversationId}:${found.callId}`,
          { type: 'event', event: TOOL_RECOVERED_EVENT },
        );
        if (created) queued++;
      }
    }
    return queued;
  }

  /** The user's explicit ask (`/refine`, "review this now"): runs now, with optional focus. */
  async function fireManual(
    runner: IRunner,
    conversationId: string,
    focus: string | undefined,
    requestId: string,
  ) {
    if (!runner.enabled) return { error: 'disabled' as const };
    if (!(await allowed('manual'))) return { error: 'not_allowed' as const };
    const trimmed = focus?.trim().slice(0, MAX_FOCUS_CHARS) || undefined;
    return await queue(runner, conversationId, `manual:${conversationId}:${requestId}`, {
      type: 'manual',
      ...(trimmed ? { focus: trimmed } : {}),
    });
  }

  return { sweepIdle, sweepSafetyNet, sweepToolRecovery, fireManual };
}

export interface TriggerHost {
  sweepIdle(lookbackMs?: number): Promise<number>;
  sweepSafetyNet(lookbackMs?: number): Promise<number>;
  sweepToolRecovery(lookbackMs?: number): Promise<number>;
  fireManual(
    runner: IRunner,
    conversationId: string,
    focus: string | undefined,
    requestId: string,
  ): Promise<{ error: 'disabled' | 'not_allowed' } | { run: IRunnerRun; created: boolean }>;
}

/** Runs every sweep on an interval; each is keyed, so overlapping replicas queue each cause once. */
export function startTriggerSweeper(
  host: TriggerHost,
  log: { error: (message: string, error: unknown) => void },
  options: {
    intervalMs?: number;
    nightlyEveryMs?: number;
    /** Wraps one tick, e.g. in the system tenant context the sweep needs to read across owners. */
    run?: <T>(fn: () => Promise<T>) => Promise<T>;
  } = {},
): () => void {
  const { intervalMs = 60_000, nightlyEveryMs = 24 * 60 * 60 * 1000, run = (fn) => fn() } = options;
  let lastNightly = 0;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await run(async () => {
        await host.sweepIdle();
        await host.sweepToolRecovery();
        if (Date.now() - lastNightly >= nightlyEveryMs) {
          lastNightly = Date.now();
          await host.sweepSafetyNet();
        }
      });
    } catch (error) {
      log.error('[runners] trigger sweep failed', error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
