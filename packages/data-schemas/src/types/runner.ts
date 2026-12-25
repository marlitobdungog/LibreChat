import type { Document, Types } from 'mongoose';

export const RUNNER_TRIGGER_TYPES = ['schedule', 'event', 'manual'] as const;
export type RunnerTriggerType = (typeof RUNNER_TRIGGER_TYPES)[number];

export const RUNNER_APPROVALS = ['card', 'auto-with-undo'] as const;
export type RunnerApproval = (typeof RUNNER_APPROVALS)[number];

export const RUNNER_RUN_STATUSES = [
  'queued',
  'running',
  'success',
  'no_change',
  'error',
  'timeout',
  'cost_capped',
  'skipped',
] as const;
export type RunnerRunStatus = (typeof RUNNER_RUN_STATUSES)[number];

export const RUNNER_DISABLED_REASONS = [
  'owner',
  'admin',
  'too_many_failures',
  'template_removed',
] as const;
export type RunnerDisabledReason = (typeof RUNNER_DISABLED_REASONS)[number];

export interface RunnerTrigger {
  type: RunnerTriggerType;
  /** Cron expression, `schedule` triggers only. Fired through a linked Schedule row. */
  cron?: string;
  timezone?: string;
  /** Event name such as `conversation.idle` or `tool.recovered`, `event` triggers only. */
  event?: string;
  eventParams?: Record<string, unknown>;
  debounceMs?: number;
}

export interface RunnerOutput {
  kind: 'proposals';
  /** Names the schema the code validates the model's JSON against, e.g. `skill-changes-v1`. */
  schema: string;
  approval: RunnerApproval;
}

export interface RunnerLimits {
  maxCostUsd: number;
  timeoutMs: number;
  maxChangesPerRun: number;
}

export interface IRunner {
  _id?: Types.ObjectId;
  id: string;
  user: Types.ObjectId;
  tenantId?: string;
  name: string;
  enabled: boolean;
  disabledReason?: RunnerDisabledReason;
  /** The agent the Runner is attached to, when it is attached to one. */
  agent_id?: string;
  templateId: string;
  /** Pinned: a newer template version never changes this Runner until the owner updates it. */
  templateVersion: string;
  trigger: RunnerTrigger;
  /** Id of the existing Schedule row that fires a `schedule` trigger. The scheduler stays the only queue. */
  scheduleId?: string;
  prompt: string;
  variables: Record<string, string>;
  /** Allow-list of tool keys; the Runner can call nothing else. */
  tools: string[];
  /** Stored as `modelId`: `model` is a method on every Mongoose document. The API calls it `model`. */
  modelId: string;
  output: RunnerOutput;
  limits: RunnerLimits;
  /** Bumped by every owner edit, so a run can tell which config it ran under. */
  configRevision: number;
  failureCount: number;
  lastRunAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IRunnerDocument extends Omit<IRunner, '_id'>, Document {}

export interface RunnerCheckpoint {
  conversationId: string;
  /** The last message already reflected on. Moved only when the run succeeds. */
  lastMessageId?: string;
}

export interface IRunnerRun {
  _id?: Types.ObjectId;
  id: string;
  runnerId: string;
  user: Types.ObjectId;
  tenantId?: string;
  templateVersion?: string;
  configRevision?: number;
  conversationId?: string;
  /** One run per Runner and key: the idle window, recovery or manual request that caused it. */
  dedupeKey?: string;
  /** How many times the run has been tried; a failed try re-queues it with `notBefore`. */
  attempts?: number;
  /** A queued run is not claimed before this time (the retry delay). */
  notBefore?: Date;
  trigger: { type: RunnerTriggerType; event?: string; focus?: string };
  startedAt: Date;
  endedAt?: Date;
  status: RunnerRunStatus;
  error?: string;
  costUsd: number;
  checkpoint?: RunnerCheckpoint;
  proposals: Record<string, unknown>[];
  appliedChangeIds: string[];
  /** What the owner decided about each proposal. Absent index = still waiting. */
  decisions?: RunnerDecision[];
  createdAt?: Date;
  updatedAt?: Date;
}

export interface RunnerDecision {
  /** Position in the run's `proposals`. */
  index: number;
  state: 'applied' | 'rejected';
  changeId?: string;
  at: Date;
}

/** One applied change: enough to restore the exact earlier text, and who made it. */
export interface IRunnerChange {
  _id?: Types.ObjectId;
  id: string;
  user: Types.ObjectId;
  tenantId?: string;
  runnerId: string;
  runId: string;
  /** Position in the run's proposals; with `runId` it makes applying idempotent. */
  proposalIndex: number;
  skillId: string;
  skillName: string;
  op: 'append' | 'patch';
  /** The full body before and after, so undo restores it exactly. */
  beforeBody: string;
  afterBody: string;
  reason: string;
  /** True when the user edited the proposal before approving it. */
  edited?: boolean;
  appliedAt: Date;
  undoneAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IRunnerChangeDocument extends Omit<IRunnerChange, '_id'>, Document {}

export interface IRunnerRunDocument extends Omit<IRunnerRun, '_id'>, Document {}
