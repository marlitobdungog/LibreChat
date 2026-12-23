const express = require('express');
const { Permissions, PermissionTypes } = require('librechat-data-provider');
const {
  generateCheckAccess,
  createRunnerHandlers,
  createConversationAccess,
} = require('@librechat/api');
const { requireJwtAuth, configMiddleware } = require('~/server/middleware');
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

const handlers = createRunnerHandlers({
  conversations,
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
router.patch('/:id', checkRunnersCreate, handlers.updateRunner);
router.post('/:id/disable', checkRunnersCreate, handlers.disableRunner);

module.exports = router;
