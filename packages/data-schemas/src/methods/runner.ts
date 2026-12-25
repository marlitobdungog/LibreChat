import { randomUUID } from 'node:crypto';
import type { Model, Types } from 'mongoose';
import type {
  IRunner,
  IRunnerRun,
  IRunnerDocument,
  IRunnerRunDocument,
  IRunnerChange,
  IRunnerChangeDocument,
  RunnerCheckpoint,
  RunnerDisabledReason,
} from '~/types/runner';

/** Fields a caller supplies; the server owns identity, revision and counters. */
export type CreateRunnerInput = Omit<
  IRunner,
  | '_id'
  | 'id'
  | 'user'
  | 'tenantId'
  | 'enabled'
  | 'disabledReason'
  | 'configRevision'
  | 'failureCount'
  | 'lastRunAt'
  | 'createdAt'
  | 'updatedAt'
> & { enabled?: boolean };

/** What an owner may change after creation. Template, trigger kind and output are fixed. */
export type UpdateRunnerInput = Partial<
  Pick<
    IRunner,
    | 'name'
    | 'prompt'
    | 'variables'
    | 'tools'
    | 'modelId'
    | 'limits'
    | 'enabled'
    | 'trigger'
    | 'output'
  > & { agent_id?: string | null }
>;

export type CreateRunnerRunInput = Omit<IRunnerRun, '_id' | 'id' | 'createdAt' | 'updatedAt'>;

const OWNER_CONFIG_FIELDS = [
  'name',
  'prompt',
  'variables',
  'tools',
  'modelId',
  'limits',
  'trigger',
  'output',
] as const;

export interface RunnerMethods {
  createRunner(user: string | Types.ObjectId, input: CreateRunnerInput): Promise<IRunner>;
  /** Every read below takes the owner and matches on it: a Runner is never found by id alone. */
  getRunnerForOwner(user: string | Types.ObjectId, id: string): Promise<IRunner | null>;
  listRunnersForOwner(user: string | Types.ObjectId): Promise<IRunner[]>;
  updateRunnerForOwner(
    user: string | Types.ObjectId,
    id: string,
    patch: UpdateRunnerInput,
  ): Promise<IRunner | null>;
  disableRunner(
    user: string | Types.ObjectId,
    id: string,
    reason?: RunnerDisabledReason,
  ): Promise<IRunner | null>;
  createRunnerRun(input: CreateRunnerRunInput): Promise<IRunnerRun>;
  /**
   * The last message already reflected on, for one Runner and chat. Only a run that ended
   * `success` or `no_change` moves it, so a failed run is read again from the same point.
   */
  /**
   * Queues a run unless one with the same `dedupeKey` already exists for the Runner.
   * `created: false` returns the earlier run, so a repeated trigger is a no-op.
   */
  enqueueRunnerRun(
    input: CreateRunnerRunInput & { dedupeKey: string },
  ): Promise<{ run: IRunnerRun; created: boolean }>;
  /** System use (the trigger sweeper): every enabled Runner of one trigger type, across owners. */
  listEnabledRunners(triggerType: IRunner['trigger']['type'], event?: string): Promise<IRunner[]>;
  /** System use (the executor): a Runner by id, whoever owns it. */
  getRunnerById(id: string): Promise<IRunner | null>;
  /** Atomically takes the oldest queued run that is due, marking it `running`. */
  claimQueuedRunnerRun(now: Date): Promise<IRunnerRun | null>;
  /** Writes a run's outcome; only a run still `running` can be settled or re-queued. */
  settleRunnerRun(
    id: string,
    patch: Partial<
      Pick<
        IRunnerRun,
        | 'status'
        | 'error'
        | 'costUsd'
        | 'checkpoint'
        | 'proposals'
        | 'appliedChangeIds'
        | 'endedAt'
        | 'attempts'
        | 'notBefore'
      >
    >,
  ): Promise<IRunnerRun | null>;
  /** Counts a finished run toward the Runner's failure streak (success resets it). */
  recordRunnerOutcome(runnerId: string, ok: boolean, at: Date): Promise<IRunner | null>;
  /** The owner's own skills, for a Runner to read: name, description and body. */
  listOwnSkillsForRunner(
    user: string | Types.ObjectId,
  ): Promise<{ name: string; description: string; body: string }[]>;
  getRunnerRunForOwner(user: string | Types.ObjectId, runId: string): Promise<IRunnerRun | null>;
  /** The owner's inline skill of this name, with what an edit needs. */
  getOwnSkillByName(
    user: string | Types.ObjectId,
    name: string,
  ): Promise<{
    id: string;
    name: string;
    body: string;
    version: number;
    source?: string;
    frontmatter?: Record<string, unknown>;
  } | null>;
  /** Records an applied change. A second insert for the same proposal returns the first. */
  insertRunnerChange(
    input: Omit<IRunnerChange, '_id' | 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<{ change: IRunnerChange; created: boolean }>;
  getRunnerChangeForOwner(user: string | Types.ObjectId, id: string): Promise<IRunnerChange | null>;
  listRunnerChangesForOwner(
    user: string | Types.ObjectId,
    runnerId: string,
    limit?: number,
  ): Promise<IRunnerChange[]>;
  /** Removes a change record whose skill write did not land. */
  discardRunnerChange(id: string): Promise<void>;
  /** Marks a change undone, once. Returns null if it was already undone. */
  markRunnerChangeUndone(
    user: string | Types.ObjectId,
    id: string,
    at: Date,
  ): Promise<IRunnerChange | null>;
  /** Records the owner's decision on one proposal; a decided proposal is not decided twice. */
  decideRunnerProposal(
    user: string | Types.ObjectId,
    runId: string,
    decision: { index: number; state: 'applied' | 'rejected'; changeId?: string; at: Date },
  ): Promise<IRunnerRun | null>;
  /**
   * Proposals of this chat the owner has not decided, from successful runs of `card` Runners.
   * What the approval card in the chat shows.
   */
  listPendingProposalsForOwner(
    user: string | Types.ObjectId,
    conversationId: string,
  ): Promise<
    {
      runId: string;
      index: number;
      runnerId: string;
      runnerName: string;
      proposal: Record<string, unknown>;
      startedAt: Date;
    }[]
  >;
  /** The owner's explicit "update to the new version": swaps in the template's definition. */
  repinRunnerTemplate(
    user: string | Types.ObjectId,
    id: string,
    next: Pick<IRunner, 'templateVersion' | 'prompt' | 'tools' | 'output'> & {
      limits: IRunner['limits'];
    },
  ): Promise<IRunner | null>;
  getRunnerCheckpoint(
    user: string | Types.ObjectId,
    runnerId: string,
    conversationId: string,
  ): Promise<RunnerCheckpoint | null>;
  /** The owner's chats touched since `since`, newest first. */
  listRecentConversationsForOwner(
    user: string,
    since: Date,
    limit?: number,
    before?: Date,
  ): Promise<{ conversationId: string; title?: string; updatedAt: Date }[]>;
  listRunnerRunsForOwner(
    user: string | Types.ObjectId,
    runnerId: string,
    limit?: number,
  ): Promise<IRunnerRun[]>;
}

export function createRunnerMethods(mongoose: typeof import('mongoose')): RunnerMethods {
  const Runner = () => mongoose.models.Runner as Model<IRunnerDocument>;
  const RunnerRun = () => mongoose.models.RunnerRun as Model<IRunnerRunDocument>;

  async function createRunner(user: string | Types.ObjectId, input: CreateRunnerInput) {
    const doc = await Runner().create({
      ...input,
      id: randomUUID(),
      user,
      enabled: input.enabled ?? true,
      configRevision: 0,
      failureCount: 0,
    });
    return doc.toObject() as IRunner;
  }

  async function getRunnerForOwner(user: string | Types.ObjectId, id: string) {
    return (await Runner().findOne({ id, user }).lean()) as IRunner | null;
  }

  async function listRunnersForOwner(user: string | Types.ObjectId) {
    return (await Runner().find({ user }).sort({ createdAt: -1, _id: -1 }).lean()) as IRunner[];
  }

  async function updateRunnerForOwner(
    user: string | Types.ObjectId,
    id: string,
    patch: UpdateRunnerInput,
  ) {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ''> = {};
    let configChanged = false;
    for (const key of OWNER_CONFIG_FIELDS) {
      if (patch[key] !== undefined) {
        $set[key] = patch[key];
        configChanged = true;
      }
    }
    if (patch.agent_id === null) {
      $unset.agent_id = '';
      configChanged = true;
    } else if (patch.agent_id !== undefined) {
      $set.agent_id = patch.agent_id;
      configChanged = true;
    }
    if (patch.enabled === true) {
      $set.enabled = true;
      $set.failureCount = 0;
      $unset.disabledReason = '';
    } else if (patch.enabled === false) {
      $set.enabled = false;
      $set.disabledReason = 'owner';
    }
    const update: Record<string, unknown> = {};
    if (Object.keys($set).length > 0) update.$set = $set;
    if (Object.keys($unset).length > 0) update.$unset = $unset;
    if (configChanged) update.$inc = { configRevision: 1 };
    if (Object.keys(update).length === 0) return getRunnerForOwner(user, id);
    return (await Runner()
      .findOneAndUpdate({ id, user }, update, { new: true, runValidators: true })
      .lean()) as IRunner | null;
  }

  async function disableRunner(
    user: string | Types.ObjectId,
    id: string,
    reason: RunnerDisabledReason = 'owner',
  ) {
    return (await Runner()
      .findOneAndUpdate(
        { id, user },
        { $set: { enabled: false, disabledReason: reason } },
        { new: true },
      )
      .lean()) as IRunner | null;
  }

  async function createRunnerRun(input: CreateRunnerRunInput) {
    const doc = await RunnerRun().create({ ...input, id: randomUUID() });
    return doc.toObject() as IRunnerRun;
  }

  async function listRunnerRunsForOwner(
    user: string | Types.ObjectId,
    runnerId: string,
    limit = 50,
  ) {
    return (await RunnerRun()
      .find({ user, runnerId })
      .sort({ startedAt: -1, _id: -1 })
      .limit(Math.min(Math.max(limit, 1), 200))
      .lean()) as IRunnerRun[];
  }

  async function enqueueRunnerRun(input: CreateRunnerRunInput & { dedupeKey: string }) {
    try {
      return { run: await createRunnerRun({ ...input, status: 'queued' }), created: true };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const run = (await RunnerRun()
        .findOne({ runnerId: input.runnerId, dedupeKey: input.dedupeKey })
        .lean()) as IRunnerRun;
      return { run, created: false };
    }
  }

  async function listEnabledRunners(triggerType: IRunner['trigger']['type'], event?: string) {
    const filter: Record<string, unknown> = { enabled: true, 'trigger.type': triggerType };
    if (event) filter['trigger.event'] = event;
    return (await Runner().find(filter).lean()) as IRunner[];
  }

  async function getRunnerById(id: string) {
    return (await Runner().findOne({ id }).lean()) as IRunner | null;
  }

  async function claimQueuedRunnerRun(now: Date) {
    return (await RunnerRun()
      .findOneAndUpdate(
        {
          status: 'queued',
          $or: [{ notBefore: { $exists: false } }, { notBefore: { $lte: now } }],
        },
        { $set: { status: 'running', startedAt: now }, $inc: { attempts: 1 } },
        { sort: { createdAt: 1, _id: 1 }, new: true },
      )
      .lean()) as IRunnerRun | null;
  }

  async function settleRunnerRun(
    id: string,
    patch: Parameters<RunnerMethods['settleRunnerRun']>[1],
  ) {
    const $set: Record<string, unknown> = { ...patch };
    const $unset: Record<string, ''> = {};
    if (patch.status !== 'queued') $unset.notBefore = '';
    delete $set.attempts;
    return (await RunnerRun()
      .findOneAndUpdate(
        { id, status: 'running' },
        Object.keys($unset).length ? { $set, $unset } : { $set },
        { new: true },
      )
      .lean()) as IRunnerRun | null;
  }

  async function recordRunnerOutcome(runnerId: string, ok: boolean, at: Date) {
    return (await Runner()
      .findOneAndUpdate(
        { id: runnerId },
        ok
          ? { $set: { failureCount: 0, lastRunAt: at } }
          : { $inc: { failureCount: 1 }, $set: { lastRunAt: at } },
        { new: true },
      )
      .lean()) as IRunner | null;
  }

  async function listOwnSkillsForRunner(user: string | Types.ObjectId) {
    const Skill = mongoose.models.Skill as Model<{
      name: string;
      description: string;
      body: string;
      author: Types.ObjectId;
    }>;
    return await Skill.find({ author: user })
      .select('name description body')
      .sort({ name: 1 })
      .limit(200)
      .lean();
  }

  async function getRunnerRunForOwner(user: string | Types.ObjectId, runId: string) {
    return (await RunnerRun().findOne({ id: runId, user }).lean()) as IRunnerRun | null;
  }

  async function getOwnSkillByName(user: string | Types.ObjectId, name: string) {
    const Skill = mongoose.models.Skill as Model<{
      name: string;
      body: string;
      version: number;
      source?: string;
      frontmatter?: Record<string, unknown>;
      author: Types.ObjectId;
      deletingAt?: Date;
    }>;
    const skill = await Skill.findOne({ author: user, name, deletingAt: { $exists: false } })
      .select('name body version source frontmatter')
      .lean<{
        _id: Types.ObjectId;
        name: string;
        body: string;
        version: number;
        source?: string;
        frontmatter?: Record<string, unknown>;
      }>();
    return skill
      ? {
          id: String(skill._id),
          name: skill.name,
          body: skill.body,
          version: skill.version,
          source: skill.source,
          frontmatter: skill.frontmatter,
        }
      : null;
  }

  const RunnerChange = () => mongoose.models.RunnerChange as Model<IRunnerChangeDocument>;

  async function insertRunnerChange(
    input: Omit<IRunnerChange, '_id' | 'id' | 'createdAt' | 'updatedAt'>,
  ) {
    try {
      const doc = await RunnerChange().create({ ...input, id: randomUUID() });
      return { change: doc.toObject() as IRunnerChange, created: true };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const change = (await RunnerChange()
        .findOne({ runId: input.runId, proposalIndex: input.proposalIndex })
        .lean()) as IRunnerChange;
      return { change, created: false };
    }
  }

  async function discardRunnerChange(id: string) {
    await RunnerChange().deleteOne({ id });
  }

  async function getRunnerChangeForOwner(user: string | Types.ObjectId, id: string) {
    return (await RunnerChange().findOne({ id, user }).lean()) as IRunnerChange | null;
  }

  async function listRunnerChangesForOwner(
    user: string | Types.ObjectId,
    runnerId: string,
    limit = 50,
  ) {
    return (await RunnerChange()
      .find({ user, runnerId })
      .sort({ appliedAt: -1, _id: -1 })
      .limit(Math.min(Math.max(limit, 1), 200))
      .lean()) as IRunnerChange[];
  }

  async function markRunnerChangeUndone(user: string | Types.ObjectId, id: string, at: Date) {
    return (await RunnerChange()
      .findOneAndUpdate(
        { id, user, undoneAt: { $exists: false } },
        { $set: { undoneAt: at } },
        { new: true },
      )
      .lean()) as IRunnerChange | null;
  }

  async function decideRunnerProposal(
    user: string | Types.ObjectId,
    runId: string,
    decision: { index: number; state: 'applied' | 'rejected'; changeId?: string; at: Date },
  ) {
    return (await RunnerRun()
      .findOneAndUpdate(
        { id: runId, user, 'decisions.index': { $ne: decision.index } },
        {
          $push: { decisions: decision },
          ...(decision.changeId ? { $addToSet: { appliedChangeIds: decision.changeId } } : {}),
        },
        { new: true },
      )
      .lean()) as IRunnerRun | null;
  }

  async function listPendingProposalsForOwner(
    user: string | Types.ObjectId,
    conversationId: string,
  ) {
    const runs = (await RunnerRun()
      .find({ user, conversationId, status: 'success', 'proposals.0': { $exists: true } })
      .sort({ startedAt: -1 })
      .limit(20)
      .lean()) as IRunnerRun[];
    if (runs.length === 0) return [];
    const runners = (await Runner()
      .find({ user, id: { $in: [...new Set(runs.map((r) => r.runnerId))] } })
      .select('id name output')
      .lean()) as Pick<IRunner, 'id' | 'name' | 'output'>[];
    const byId = new Map(runners.map((r) => [r.id, r]));
    return runs.flatMap((run) => {
      const runner = byId.get(run.runnerId);
      if (!runner || runner.output.approval !== 'card') return [];
      const decided = new Set((run.decisions ?? []).map((d) => d.index));
      return run.proposals.flatMap((proposal, index) =>
        decided.has(index)
          ? []
          : [
              {
                runId: run.id,
                index,
                runnerId: runner.id,
                runnerName: runner.name,
                proposal,
                startedAt: run.startedAt,
              },
            ],
      );
    });
  }

  async function repinRunnerTemplate(
    user: string | Types.ObjectId,
    id: string,
    next: Pick<IRunner, 'templateVersion' | 'prompt' | 'tools' | 'output' | 'limits'>,
  ) {
    return (await Runner()
      .findOneAndUpdate(
        { id, user },
        {
          $set: {
            templateVersion: next.templateVersion,
            prompt: next.prompt,
            tools: next.tools,
            output: next.output,
            limits: next.limits,
          },
          $inc: { configRevision: 1 },
        },
        { new: true, runValidators: true },
      )
      .lean()) as IRunner | null;
  }

  async function getRunnerCheckpoint(
    user: string | Types.ObjectId,
    runnerId: string,
    conversationId: string,
  ) {
    const run = await RunnerRun()
      .findOne({
        user,
        runnerId,
        status: { $in: ['success', 'no_change', 'skipped'] },
        'checkpoint.conversationId': conversationId,
      })
      .sort({ startedAt: -1, _id: -1 })
      .select('checkpoint')
      .lean<{ checkpoint?: RunnerCheckpoint }>();
    return run?.checkpoint ?? null;
  }

  async function listRecentConversationsForOwner(
    user: string,
    since: Date,
    limit = 50,
    before?: Date,
  ) {
    const Conversation = mongoose.models.Conversation as Model<{
      conversationId: string;
      title?: string;
      updatedAt: Date;
    }>;
    return await Conversation.find({
      user,
      updatedAt: before ? { $gt: since, $lt: before } : { $gt: since },
    })
      .select('conversationId title updatedAt')
      .sort({ updatedAt: -1 })
      .limit(Math.min(Math.max(limit, 1), 200))
      .lean();
  }

  return {
    repinRunnerTemplate,
    listPendingProposalsForOwner,
    getRunnerRunForOwner,
    getOwnSkillByName,
    insertRunnerChange,
    discardRunnerChange,
    getRunnerChangeForOwner,
    listRunnerChangesForOwner,
    markRunnerChangeUndone,
    decideRunnerProposal,
    listOwnSkillsForRunner,
    getRunnerById,
    claimQueuedRunnerRun,
    settleRunnerRun,
    recordRunnerOutcome,
    enqueueRunnerRun,
    listEnabledRunners,
    getRunnerCheckpoint,
    listRecentConversationsForOwner,
    createRunner,
    getRunnerForOwner,
    listRunnersForOwner,
    updateRunnerForOwner,
    disableRunner,
    createRunnerRun,
    listRunnerRunsForOwner,
  };
}
