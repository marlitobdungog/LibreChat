import { z } from 'zod';
import type { Request, Response } from 'express';
import type { ConversationAccess } from './conversation';
import type { TriggerHost } from './triggers';
import type { ChangeEngine } from './changes';
import { getTemplate, instantiateTemplate, listTemplates, templateUpdateFor } from './templates';
import { IDLE_EVENT, TOOL_RECOVERED_EVENT } from './triggers';
import type {
  IRunner,
  IRunnerRun,
  CreateRunnerInput,
  UpdateRunnerInput,
} from '@librechat/data-schemas';

const triggerType = z.enum(['schedule', 'event', 'manual']);

const trigger = z
  .object({
    type: triggerType,
    cron: z.string().trim().min(1).max(256).optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    event: z.string().trim().min(1).max(128).optional(),
    eventParams: z.record(z.string(), z.unknown()).optional(),
    debounceMs: z.number().int().min(0).max(86_400_000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.type === 'schedule' && !value.cron) {
      ctx.addIssue({ code: 'custom', path: ['cron'], message: 'A schedule trigger needs cron' });
    }
    if (value.type === 'event' && !value.event) {
      ctx.addIssue({ code: 'custom', path: ['event'], message: 'An event trigger needs event' });
    }
    if (value.type !== 'schedule' && (value.cron || value.timezone)) {
      ctx.addIssue({ code: 'custom', path: ['cron'], message: 'cron belongs to schedule only' });
    }
    if (value.type !== 'event' && (value.event || value.eventParams || value.debounceMs != null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['event'],
        message: 'event fields belong to event only',
      });
    }
  });

const variables = z.record(z.string().max(128), z.string().max(4000));
const limits = z
  .object({
    maxCostUsd: z.number().min(0).max(100),
    timeoutMs: z.number().int().min(1000).max(3_600_000),
    maxChangesPerRun: z.number().int().min(0).max(100),
  })
  .strict();
const tools = z.array(z.string().min(1).max(256)).max(64);

const createRunnerSchema = z
  .object({
    name: z.string().trim().min(1).max(256),
    agent_id: z.string().trim().min(1).max(128).optional(),
    templateId: z.string().trim().min(1).max(128),
    templateVersion: z.string().trim().min(1).max(32),
    trigger,
    prompt: z.string().min(1).max(32_000),
    variables: variables.default({}),
    tools: tools.default([]),
    model: z.string().trim().min(1).max(128),
    output: z
      .object({
        kind: z.literal('proposals'),
        schema: z.string().trim().min(1).max(128),
        approval: z.enum(['card', 'auto-with-undo']),
      })
      .strict(),
    limits,
    enabled: z.boolean().optional(),
  })
  .strict();

const updateRunnerSchema = z
  .object({
    name: z.string().trim().min(1).max(256).optional(),
    prompt: z.string().min(1).max(32_000).optional(),
    variables: variables.optional(),
    tools: tools.optional(),
    model: z.string().trim().min(1).max(128).optional(),
    limits: limits.optional(),
    enabled: z.boolean().optional(),
    agent_id: z.string().trim().min(1).max(128).nullable().optional(),
    /** Which of the template's triggers the Runner starts on. */
    triggerIndex: z.number().int().min(0).max(10).optional(),
    approval: z.enum(['card', 'auto-with-undo']).optional(),
  })
  .strict();

/** The slice of `RunnersConfig` the handlers enforce. */
export interface RunnersPolicy {
  enabled?: boolean;
  allowedTriggers?: string[];
  userCanCreate?: boolean;
  defaultModel?: { model?: string };
  limits?: { maxCostPerRun?: number; timeoutSec?: number };
}

/** Maps a Runner trigger onto the admin's trigger names (`idle`, `tool_recovery`, ...). */
function triggerKind(trigger: { type: string; event?: string }): string {
  if (trigger.type !== 'event') return trigger.type;
  const alias: Record<string, string> = {
    [IDLE_EVENT]: 'idle',
    [TOOL_RECOVERED_EVENT]: 'tool_recovery',
    'conversation.pre_compaction': 'pre_compaction',
    'conversation.tool_calls': 'tool_calls',
  };
  return alias[trigger.event ?? ''] ?? String(trigger.event);
}

function changeHttpStatus(status: string): number {
  switch (status) {
    case 'not_found':
      return 404;
    case 'invalid':
      return 400;
    case 'unsupported':
      return 422;
    case 'skill_read_only':
    case 'note_only':
      return 403;
    default:
      /* already decided, duplicate, stale, conflict, modified since, already undone, skill gone */
      return 409;
  }
}

export interface RunnerHandlerDeps {
  createRunner: (user: string, input: CreateRunnerInput) => Promise<IRunner>;
  getRunnerForOwner: (user: string, id: string) => Promise<IRunner | null>;
  listRunnersForOwner: (user: string) => Promise<IRunner[]>;
  updateRunnerForOwner: (
    user: string,
    id: string,
    patch: UpdateRunnerInput,
  ) => Promise<IRunner | null>;
  listRunnerRunsForOwner: (user: string, runnerId: string, limit?: number) => Promise<IRunnerRun[]>;
  /** The admin policy (`runners:` in librechat.yaml) for this request. Absent means no policy: off. */
  /** Read-only chat access for the owner's Runners. */
  conversations?: ConversationAccess;
  triggers?: TriggerHost;
  changes?: ChangeEngine;
  listPendingProposalsForOwner?: (user: string, conversationId: string) => Promise<unknown[]>;
  listRunnerChangesForOwner?: (
    user: string,
    runnerId: string,
    limit?: number,
  ) => Promise<unknown[]>;
  newRequestId?: () => string;
  repinRunnerTemplate?: (
    user: string,
    id: string,
    next: Pick<IRunner, 'templateVersion' | 'prompt' | 'tools' | 'output' | 'limits'>,
  ) => Promise<IRunner | null>;
  getPolicy?: (req: Request) => RunnersPolicy | undefined;
  /** The agent a Runner is attached to must be one the owner can use. */
  canViewAgent?: (agentId: string, req: Request) => Promise<boolean>;
}

type Handler = (req: Request, res: Response) => Promise<unknown>;

export type RunnerHandlers = Record<
  | 'createRunner'
  | 'listRunners'
  | 'getRunner'
  | 'updateRunner'
  | 'disableRunner'
  | 'listRecentConversations'
  | 'getConversationSince'
  | 'runNow'
  | 'applyProposal'
  | 'rejectProposal'
  | 'undoChange'
  | 'listPendingProposals'
  | 'listChanges'
  | 'listTemplates'
  | 'createFromTemplate'
  | 'updateTemplate'
  | 'listRunnerRuns',
  Handler
>;

/** The wire shape: ids and fields a client needs, never the Mongo `_id` or the owner. */
function project(runner: IRunner) {
  const { _id: _omitId, user: _omitUser, tenantId: _omitTenant, modelId, ...rest } = runner;
  return { ...rest, model: modelId, templateUpdate: templateUpdateFor(runner) };
}

function projectRun(run: IRunnerRun) {
  const { _id: _omitId, user: _omitUser, tenantId: _omitTenant, ...rest } = run;
  return rest;
}

export function createRunnerHandlers(deps: RunnerHandlerDeps): RunnerHandlers {
  const owner = (req: Request): string | undefined => (req.user as { id?: string } | undefined)?.id;

  const guard =
    (fn: (req: Request, res: Response, user: string) => Promise<unknown>): Handler =>
    async (req, res) => {
      if (deps.getPolicy?.(req)?.enabled !== true) {
        return res.status(404).json({ error: 'Runners are not enabled' });
      }
      const user = owner(req);
      if (!user) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      try {
        return await fn(req, res, user);
      } catch {
        return res.status(500).json({ error: 'Runner request failed' });
      }
    };

  const idOf = (req: Request): string => String(req.params.id ?? '');

  const pending: Handler = guard(async (req, res, user) => {
    const conversationId = String(req.query.conversationId ?? '');
    if (!deps.listPendingProposalsForOwner || !conversationId) {
      return res.status(400).json({ error: 'conversationId is required' });
    }
    return res.json({ proposals: await deps.listPendingProposalsForOwner(user, conversationId) });
  });

  return {
    createRunner: guard(async (req, res, user) => {
      if (deps.getPolicy?.(req)?.userCanCreate !== true) {
        return res.status(403).json({ error: 'Creating Runners is not allowed' });
      }
      const parsed = createRunnerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid runner', issues: parsed.error.issues });
      }
      const policy = deps.getPolicy?.(req);
      if (policy?.userCanCreate !== true) {
        return res.status(403).json({ error: 'Creating Runners is not allowed' });
      }
      if (
        policy.allowedTriggers &&
        !policy.allowedTriggers.includes(triggerKind(parsed.data.trigger))
      ) {
        return res.status(403).json({ error: 'This trigger is not allowed' });
      }
      const { model, ...fields } = parsed.data;
      const runner = await deps.createRunner(user, {
        ...fields,
        modelId: model,
      } as CreateRunnerInput);
      return res.status(201).json(project(runner));
    }),
    listRunners: guard(async (_req, res, user) => {
      const runners = await deps.listRunnersForOwner(user);
      return res.json({ runners: runners.map(project) });
    }),
    getRunner: guard(async (req, res, user) => {
      const runner = await deps.getRunnerForOwner(user, idOf(req));
      return runner ? res.json(project(runner)) : res.status(404).json({ error: 'Not found' });
    }),
    updateRunner: guard(async (req, res, user) => {
      const parsed = updateRunnerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid runner', issues: parsed.error.issues });
      }
      const { model, triggerIndex, approval, ...fields } = parsed.data;
      if (
        fields.agent_id &&
        deps.canViewAgent &&
        !(await deps.canViewAgent(fields.agent_id, req))
      ) {
        return res.status(403).json({ error: 'You cannot use that agent' });
      }
      let current: IRunner | null = null;
      if (triggerIndex !== undefined || approval !== undefined) {
        current = await deps.getRunnerForOwner(user, idOf(req));
        if (!current) return res.status(404).json({ error: 'Not found' });
      }
      const nextTrigger =
        triggerIndex === undefined || !current
          ? undefined
          : getTemplate(current.templateId, current.templateVersion)?.triggers[triggerIndex];
      if (triggerIndex !== undefined) {
        const policy = deps.getPolicy?.(req);
        if (!nextTrigger) return res.status(400).json({ error: 'Unknown trigger' });
        if (policy?.allowedTriggers && !policy.allowedTriggers.includes(triggerKind(nextTrigger))) {
          return res.status(403).json({ error: 'This trigger is not allowed' });
        }
      }
      if (
        deps.getPolicy?.(req)?.userCanCreate !== true &&
        (fields.prompt !== undefined ||
          fields.tools !== undefined ||
          fields.limits !== undefined ||
          model !== undefined)
      ) {
        return res.status(403).json({ error: 'Template settings cannot be changed' });
      }
      const patch: UpdateRunnerInput =
        model === undefined ? { ...fields } : { ...fields, modelId: model };
      if (nextTrigger) patch.trigger = { ...nextTrigger };
      if (approval && current) patch.output = { ...current.output, approval };
      const runner = await deps.updateRunnerForOwner(user, idOf(req), patch);
      return runner ? res.json(project(runner)) : res.status(404).json({ error: 'Not found' });
    }),
    disableRunner: guard(async (req, res, user) => {
      const runner = await deps.updateRunnerForOwner(user, idOf(req), { enabled: false });
      return runner ? res.json(project(runner)) : res.status(404).json({ error: 'Not found' });
    }),
    listRecentConversations: guard(async (req, res, user) => {
      if (!deps.conversations || !(await deps.getRunnerForOwner(user, idOf(req)))) {
        return res.status(404).json({ error: 'Not found' });
      }
      const parsed = new Date(String(req.query.since ?? ''));
      const since = Number.isNaN(parsed.getTime()) ? new Date(Date.now() - 86_400_000) : parsed;
      const limit = Number.parseInt(String(req.query.limit ?? ''), 10);
      const conversations = await deps.conversations.listRecentConversations(
        user,
        since,
        Number.isNaN(limit) ? undefined : limit,
      );
      return res.json({ conversations });
    }),
    getConversationSince: guard(async (req, res, user) => {
      const runnerId = idOf(req);
      if (!deps.conversations || !(await deps.getRunnerForOwner(user, runnerId))) {
        return res.status(404).json({ error: 'Not found' });
      }
      const slice = await deps.conversations.readConversationSince(
        user,
        runnerId,
        String(req.params.conversationId ?? ''),
      );
      return slice ? res.json(slice) : res.status(404).json({ error: 'Not found' });
    }),
    runNow: guard(async (req, res, user) => {
      const body = z
        .object({
          conversationId: z.string().min(1).max(128),
          focus: z.string().max(5000).optional(),
        })
        .strict()
        .safeParse(req.body);
      const runner = await deps.getRunnerForOwner(user, idOf(req));
      if (!deps.triggers || !runner) return res.status(404).json({ error: 'Not found' });
      if (!body.success) return res.status(400).json({ error: 'Invalid request' });
      /* Owner-scoped read: a chat the owner does not hold is a 404, never queued. */
      const slice = await deps.conversations?.readConversationSince(
        user,
        runner.id,
        body.data.conversationId,
      );
      if (!slice) return res.status(404).json({ error: 'Not found' });
      const result = await deps.triggers.fireManual(
        runner,
        body.data.conversationId,
        body.data.focus,
        deps.newRequestId?.() ?? String(Date.now()),
      );
      if ('error' in result) {
        return res.status(result.error === 'disabled' ? 409 : 403).json({ error: result.error });
      }
      return res.status(202).json({ runId: result.run.id, status: result.run.status });
    }),
    applyProposal: guard(async (req, res, user) => {
      const body = z
        .object({
          text: z.string().max(20_000).optional(),
          after: z.string().max(20_000).optional(),
        })
        .strict()
        .safeParse(req.body ?? {});
      if (!deps.changes) return res.status(404).json({ error: 'Not found' });
      if (!body.success) return res.status(400).json({ error: 'Invalid request' });
      const result = await deps.changes.applyProposal(
        user,
        String(req.params.runId ?? ''),
        Number.parseInt(String(req.params.index ?? ''), 10),
        body.data,
      );
      return result.status === 'applied'
        ? res.json({ status: 'applied', changeId: result.change.id })
        : res.status(changeHttpStatus(result.status)).json({ error: result.status });
    }),
    rejectProposal: guard(async (req, res, user) => {
      if (!deps.changes) return res.status(404).json({ error: 'Not found' });
      const result = await deps.changes.rejectProposal(
        user,
        String(req.params.runId ?? ''),
        Number.parseInt(String(req.params.index ?? ''), 10),
      );
      return result.status === 'rejected'
        ? res.json({ status: 'rejected' })
        : res.status(changeHttpStatus(result.status)).json({ error: result.status });
    }),
    undoChange: guard(async (req, res, user) => {
      if (!deps.changes) return res.status(404).json({ error: 'Not found' });
      const result = await deps.changes.undoChange(
        user,
        String(req.params.changeId ?? ''),
        req.body?.force === true,
      );
      return result.status === 'undone'
        ? res.json({ status: 'undone' })
        : res.status(changeHttpStatus(result.status)).json({ error: result.status });
    }),
    /** Asked on every chat, so a server with Runners off answers an empty list rather than a 404 the browser logs as an error. */
    listPendingProposals: async (req, res) => {
      if (deps.getPolicy?.(req)?.enabled !== true) {
        return res.json({ proposals: [] });
      }
      return pending(req, res);
    },
    listChanges: guard(async (req, res, user) => {
      if (!deps.listRunnerChangesForOwner || !(await deps.getRunnerForOwner(user, idOf(req)))) {
        return res.status(404).json({ error: 'Not found' });
      }
      const changes = await deps.listRunnerChangesForOwner(user, idOf(req));
      return res.json({ changes });
    }),
    listTemplates: guard(async (_req, res) => {
      return res.json({
        templates: listTemplates().map((t) => ({
          id: t.id,
          version: t.version,
          name: t.name,
          description: t.description,
          tools: t.tools,
          triggers: t.triggers,
          output: t.output,
          limits: t.limits,
          variables: t.variables,
        })),
      });
    }),
    /** Users pick a template even when `userCanCreate` is false: that is what the switch is for. */
    createFromTemplate: guard(async (req, res, user) => {
      const body = z
        .object({
          templateId: z.string().min(1).max(128),
          name: z.string().trim().min(1).max(256).optional(),
          agent_id: z.string().trim().min(1).max(128).optional(),
          triggerIndex: z.number().int().min(0).max(10).optional(),
          variables: variables.optional(),
        })
        .strict()
        .safeParse(req.body);
      if (!body.success) return res.status(400).json({ error: 'Invalid request' });
      if (
        body.data.agent_id &&
        deps.canViewAgent &&
        !(await deps.canViewAgent(body.data.agent_id, req))
      ) {
        return res.status(403).json({ error: 'You cannot use that agent' });
      }
      const template = getTemplate(body.data.templateId);
      if (!template) return res.status(404).json({ error: 'Unknown template' });
      const policy = deps.getPolicy?.(req);
      const input = instantiateTemplate(template, body.data, {
        model: policy?.defaultModel?.model ?? 'claude-haiku-5-5',
        limits: policy?.limits,
      });
      if (policy?.allowedTriggers && !policy.allowedTriggers.includes(triggerKind(input.trigger))) {
        return res.status(403).json({ error: 'This trigger is not allowed' });
      }
      return res.status(201).json(project(await deps.createRunner(user, input)));
    }),
    /** The owner's explicit choice to move a Runner to the newest template version. */
    updateTemplate: guard(async (req, res, user) => {
      const runner = await deps.getRunnerForOwner(user, idOf(req));
      if (!runner || !deps.repinRunnerTemplate) return res.status(404).json({ error: 'Not found' });
      const latest = getTemplate(runner.templateId);
      if (!latest || !templateUpdateFor(runner).available) {
        return res.status(409).json({ error: 'Already on the latest version' });
      }
      const updated = await deps.repinRunnerTemplate(user, runner.id, {
        templateVersion: latest.version,
        prompt: latest.prompt,
        tools: [...latest.tools],
        output: { ...latest.output },
        limits: { ...latest.limits },
      });
      return updated ? res.json(project(updated)) : res.status(404).json({ error: 'Not found' });
    }),
    listRunnerRuns: guard(async (req, res, user) => {
      const id = idOf(req);
      if (!(await deps.getRunnerForOwner(user, id))) {
        return res.status(404).json({ error: 'Not found' });
      }
      const limit = Number.parseInt(String(req.query.limit ?? ''), 10);
      const runs = await deps.listRunnerRunsForOwner(
        user,
        id,
        Number.isNaN(limit) ? undefined : limit,
      );
      return res.json({ runs: runs.map(projectRun) });
    }),
  };
}
