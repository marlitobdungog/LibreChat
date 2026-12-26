const express = require('express');
const request = require('supertest');

let mockMainThread;

jest.mock('~/models', () => ({
  getConvo: jest.fn(async () => null),
  saveConvo: jest.fn(async (_ctx, convo) => convo),
  deleteConvos: jest.fn(),
  getAgentMainThread: jest.fn(async () => null),
  claimAgentMainThread: jest.fn(async (_scope, conversationId) => conversationId),
  getRoleByName: jest.fn(async () => ({ permissions: { AGENTS: { USE: true } } })),
}));
jest.mock('~/server/middleware', () => ({
  configMiddleware: (req, _res, next) => {
    req.config = { endpoints: { agents: { mainThread: mockMainThread } } };
    next();
  },
  strictConfigMiddleware: (_req, _res, next) => next(),
  canAccessAgentResource:
    ({ requiredPermission, resourceIdParam }) =>
    (req, res, next) => {
      if (requiredPermission !== 1 || req.params[resourceIdParam] !== 'agent_shared') {
        return res.sendStatus(403);
      }
      req.resourceAccess = { resourceInfo: { name: 'Ledger' } };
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

const db = require('~/models');
const { v1 } = require('../v1');

describe('POST /api/agents/:id/main-thread', () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 'viewer-user', role: 'USER' };
    next();
  });
  app.use('/api/agents', v1);

  beforeEach(() => {
    jest.clearAllMocks();
    mockMainThread = { enabled: true };
  });

  it('opens a thread for a shared Viewer and denies callers without VIEW', async () => {
    await request(app).post('/api/agents/agent_private/main-thread').expect(403);
    expect(db.saveConvo).not.toHaveBeenCalled();

    const { body } = await request(app).post('/api/agents/agent_shared/main-thread').expect(200);
    expect(body).toEqual({ conversationId: expect.any(String), changed: true });
    expect(db.saveConvo).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'viewer-user' }),
      expect.objectContaining({ agent_id: 'agent_shared', title: 'Ledger' }),
      expect.anything(),
    );
  });

  it('answers 404 when the deployment has not turned main threads on', async () => {
    mockMainThread = undefined;
    await request(app).post('/api/agents/agent_shared/main-thread').expect(404);
    expect(db.saveConvo).not.toHaveBeenCalled();
  });
});
