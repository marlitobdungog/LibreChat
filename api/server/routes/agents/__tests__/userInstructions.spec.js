const express = require('express');
const request = require('supertest');

jest.mock('~/models', () => ({
  listAgentUserInstructions: jest.fn(async () => []),
  markAgentUserInstructionRemoved: jest.fn(async () => true),
  getRoleByName: jest.fn(async () => ({ permissions: { AGENTS: { USE: true } } })),
}));
jest.mock('~/server/middleware', () => ({
  configMiddleware: (_req, _res, next) => next(),
  strictConfigMiddleware: (_req, _res, next) => next(),
  canAccessAgentResource:
    ({ requiredPermission, resourceIdParam }) =>
    (req, res, next) => {
      if (requiredPermission !== 1 || req.user?.viewAgent !== req.params[resourceIdParam]) {
        return res.sendStatus(403);
      }
      return next();
    },
}));
jest.mock(
  '~/server/controllers/agents/v1',
  () => new Proxy({}, { get: () => (_req, res) => res.sendStatus(501) }),
);
jest.mock('../actions', () => require('express').Router());
jest.mock('../tools', () => require('express').Router());
jest.mock('../channels', () => require('express').Router());

const { v1 } = require('../v1');

describe('personal agent-instruction routes', () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = {
      id: 'viewer-user',
      role: 'USER',
      viewAgent: req.get('x-view-agent'),
    };
    next();
  });
  app.use('/api/agents', v1);

  it('allows a shared Viewer and denies callers without exact-agent VIEW', async () => {
    await request(app).get('/api/agents/agent_shared/user-instructions').expect(403);
    const response = await request(app)
      .get('/api/agents/agent_shared/user-instructions')
      .set('x-view-agent', 'agent_shared')
      .expect(200);
    expect(response.body).toEqual({ instructions: [] });
  });
  it('uses the real UI delete handler and returns no instruction data', async () => {
    const { markAgentUserInstructionRemoved } = require('~/models');
    const path = '/api/agents/agent_shared/user-instructions/record-1';
    await request(app).delete(path).expect(403);
    expect(markAgentUserInstructionRemoved).not.toHaveBeenCalled();
    await request(app)
      .delete(path)
      .set('x-view-agent', 'agent_shared')
      .expect(200, { removed: true });
    expect(markAgentUserInstructionRemoved).toHaveBeenCalledWith(
      { userId: 'viewer-user', agentId: 'agent_shared' },
      'record-1',
    );
  });
});
