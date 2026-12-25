const express = require('express');
const { Permissions, PermissionTypes } = require('librechat-data-provider');
const {
  generateCheckAccess,
  createRunnerHandlers,
  createConversationAccess,
  createTriggerHost,
  startTriggerSweeper,
  toolOutcomesFromMessages,
  createRunnerExecutor,
  startExecutorLoop,
  createRunnerComplete,
  createChangeEngine,
} = require('@librechat/api');
const { randomUUID } = require('node:crypto');
const { logger, runAsSystem } = require('@librechat/data-schemas');
const { requireJwtAuth, configMiddleware } = require('~/server/middleware');
const { getAppConfig } = require('~/server/services/Config');
const methods = require('~/models');
const { resolveAgentFireAccess } = require('~/server/services/Schedules/access');

const router = express.Router();

/**
 * Runners ride the Schedules permission: they are the home for background jobs the scheduler
 * already owns, so the role that may use or create schedules may use or create Runners. Every
 * read and write below is matched on the authenticated owner in the method itself.
 */
const checkRunnersAccess = generateCheckAccess({
  permissionType: PermissionTypes.SCHEDULES,
  permissions: [Permissions.USE],
  getRoleByName: methods.getRoleByName,
});
const checkRunnersCreate = generateCheckAccess({
  permissionType: PermissionTypes.SCHEDULES,
  permissions: [Permissions.USE, Permissions.CREATE],
  getRoleByName: methods.getRoleByName,
});

const conversations = createConversationAccess({
  getConvo: (user, conversationId) =>
    methods.getConvo(user, conversationId, { omitMessages: true }),
  getMessages: (filter) =>
    methods.getMessages(filter, 'messageId text isCreatedByUser isTemporary error createdAt'),
  getRunnerCheckpoint: methods.getRunnerCheckpoint,
  listRecentConversationsForOwner: methods.listRecentConversationsForOwner,
});

const triggers = createTriggerHost({
  listEnabledRunners: methods.listEnabledRunners,
  enqueueRunnerRun: methods.enqueueRunnerRun,
  access: conversations,
  getToolOutcomes: async (user, conversationId) =>
    toolOutcomesFromMessages(
      await methods.getMessages({ user, conversationId }, 'messageId content'),
    ),
  getPolicy: async () => (await getAppConfig())?.runners,
});

const changes = createChangeEngine({
  getRunnerRunForOwner: methods.getRunnerRunForOwner,
  getOwnSkillByName: methods.getOwnSkillByName,
  updateSkillBody: async (skillId, expectedVersion, body) => {
    try {
      const result = await methods.updateSkill({
        id: skillId,
        expectedVersion,
        update: { body },
      });
      return result.status === 'updated' ? 'updated' : result.status;
    } catch {
      return 'invalid';
    }
  },
  insertRunnerChange: methods.insertRunnerChange,
  discardRunnerChange: methods.discardRunnerChange,
  getRunnerChangeForOwner: methods.getRunnerChangeForOwner,
  markRunnerChangeUndone: methods.markRunnerChangeUndone,
  decideRunnerProposal: methods.decideRunnerProposal,
});

const handlers = createRunnerHandlers({
  conversations,
  changes,
  listRunnerChangesForOwner: methods.listRunnerChangesForOwner,
  listPendingProposalsForOwner: methods.listPendingProposalsForOwner,
  repinRunnerTemplate: methods.repinRunnerTemplate,
  canViewAgent: async (agentId, req) => (await resolveAgentFireAccess(agentId, req.user)) === 'ok',
  triggers,
  newRequestId: randomUUID,
  createRunner: methods.createRunner,
  getRunnerForOwner: methods.getRunnerForOwner,
  listRunnersForOwner: methods.listRunnersForOwner,
  updateRunnerForOwner: methods.updateRunnerForOwner,
  listRunnerRunsForOwner: methods.listRunnerRunsForOwner,
  getPolicy: (req) => req.config?.runners,
});

router.use(requireJwtAuth, configMiddleware);

router.get('/', checkRunnersAccess, handlers.listRunners);
router.post('/', checkRunnersCreate, handlers.createRunner);
router.get('/proposals', checkRunnersAccess, handlers.listPendingProposals);
router.get('/templates', checkRunnersAccess, handlers.listTemplates);
router.post('/from-template', checkRunnersCreate, handlers.createFromTemplate);
router.get('/:id', checkRunnersAccess, handlers.getRunner);
router.get('/:id/conversations', checkRunnersAccess, handlers.listRecentConversations);
router.get('/:id/conversations/:conversationId', checkRunnersAccess, handlers.getConversationSince);
router.post('/runs/:runId/changes/:index/apply', checkRunnersCreate, handlers.applyProposal);
router.post('/runs/:runId/changes/:index/reject', checkRunnersCreate, handlers.rejectProposal);
router.post('/changes/:changeId/undo', checkRunnersCreate, handlers.undoChange);
router.get('/:id/changes', checkRunnersAccess, handlers.listChanges);
router.get('/:id/runs', checkRunnersAccess, handlers.listRunnerRuns);
router.post('/:id/run', checkRunnersCreate, handlers.runNow);
router.patch('/:id', checkRunnersCreate, handlers.updateRunner);
router.post('/:id/update-template', checkRunnersCreate, handlers.updateTemplate);
router.post('/:id/disable', checkRunnersCreate, handlers.disableRunner);

/**
 * The model call. The provider and model come from `runners.defaultModel` (Anthropic or OpenAI),
 * with ANTHROPIC_API_KEY or OPENAI_API_KEY on the server. The price per million tokens comes from
 * LibreChat's built-in table; RUNNERS_PRICE_INPUT_PER_MTOK / RUNNERS_PRICE_OUTPUT_PER_MTOK (both
 * set) override it. With no key or no known price, runs fail cleanly instead of guessing a cost.
 * RUNNERS_ANTHROPIC_BASE_URL / RUNNERS_OPENAI_BASE_URL point a call at a proxy or local stand-in.
 */
const complete = createRunnerComplete({
  env: process.env,
  lookupPrice: (model) => {
    const key = methods.getValueKey(model);
    const prompt = key && methods.getMultiplier({ valueKey: key, tokenType: 'prompt' });
    const completion = key && methods.getMultiplier({ valueKey: key, tokenType: 'completion' });
    return key && prompt > 0 && completion > 0
      ? { inputPerMTok: prompt, outputPerMTok: completion }
      : undefined;
  },
});

const executor = createRunnerExecutor({
  claimQueuedRunnerRun: methods.claimQueuedRunnerRun,
  settleRunnerRun: methods.settleRunnerRun,
  recordRunnerOutcome: methods.recordRunnerOutcome,
  getRunnerById: methods.getRunnerById,
  access: conversations,
  loadSkills: async (user) => {
    const skills = await methods.listOwnSkillsForRunner(user);
    return {
      index: skills.map((s) => `- ${s.name}: ${s.description}`).join('\n'),
      bodies: skills.map((s) => `## ${s.name}\n${s.body}`).join('\n\n'),
    };
  },
  autoApply: (user, runId, count) => changes.applyAll(user, runId, count),
  loadMemory: async (user) =>
    (await methods.getFormattedMemories({ userId: user }))?.withKeys ?? '',
  complete,
  isEnabled: async () => (await getAppConfig())?.runners?.enabled === true,
  getModel: async () => (await getAppConfig())?.runners?.defaultModel,
});

/** Armed once at startup by the server, when `runners.enabled`. Returns a stop function. */
router.startRunners = () => {
  const stopTriggers = startTriggerSweeper(triggers, logger, { run: runAsSystem });
  const stopExecutor = startExecutorLoop(executor, logger, { run: runAsSystem });
  return () => {
    stopTriggers();
    stopExecutor();
  };
};

module.exports = router;
