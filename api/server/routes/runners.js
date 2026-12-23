const express = require('express');
const { Permissions, PermissionTypes } = require('librechat-data-provider');
const {
  generateCheckAccess,
  createRunnerHandlers,
  createConversationAccess,
  createTriggerHost,
  startTriggerSweeper,
  toolOutcomesFromMessages,
} = require('@librechat/api');
const { randomUUID } = require('node:crypto');
const { logger, runAsSystem } = require('@librechat/data-schemas');
const { requireJwtAuth, configMiddleware } = require('~/server/middleware');
const { getAppConfig } = require('~/server/services/Config');
const methods = require('~/models');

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

const handlers = createRunnerHandlers({
  conversations,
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
router.get('/:id', checkRunnersAccess, handlers.getRunner);
router.get('/:id/conversations', checkRunnersAccess, handlers.listRecentConversations);
router.get('/:id/conversations/:conversationId', checkRunnersAccess, handlers.getConversationSince);
router.get('/:id/runs', checkRunnersAccess, handlers.listRunnerRuns);
router.post('/:id/run', checkRunnersCreate, handlers.runNow);
router.patch('/:id', checkRunnersCreate, handlers.updateRunner);
router.post('/:id/disable', checkRunnersCreate, handlers.disableRunner);

/** Armed once at startup by the server, when `runners.enabled`. Returns a stop function. */
router.startTriggerSweeper = () => startTriggerSweeper(triggers, logger, { run: runAsSystem });

module.exports = router;
