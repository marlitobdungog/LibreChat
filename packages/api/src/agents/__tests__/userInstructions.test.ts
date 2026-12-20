import express from 'express';
import request from 'supertest';
import { createAgentUserInstructionHandlers } from '../userInstructions';

describe('agent user instruction handlers', () => {
  const records = [
    {
      id: 'record-1',
      userId: 'user-1',
      agentId: 'agent-1',
      instruction: 'Use bullets',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const deps = {
    listAgentUserInstructions: jest.fn(async () => records),
    createAgentUserInstruction: jest.fn(async (input) => ({ ...records[0], ...input })),
    markAgentUserInstructionRemoved: jest.fn(async () => true),
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as typeof req & { user: { id: string; tenantId: string } }).user = {
      id: 'user-1',
      tenantId: 'tenant-1',
    };
    next();
  });
  app.get('/agents/:id/user-instructions', createAgentUserInstructionHandlers(deps).list);
  app.post('/agents/:id/user-instructions', createAgentUserInstructionHandlers(deps).create);
  app.delete(
    '/agents/:id/user-instructions/:instructionId',
    createAgentUserInstructionHandlers(deps).delete,
  );

  beforeEach(() => jest.clearAllMocks());

  it('uses authenticated identity and URL agent, ignoring spoofed IDs', async () => {
    await request(app).get('/agents/agent-1/user-instructions').expect(200);
    expect(deps.listAgentUserInstructions).toHaveBeenCalledWith({
      userId: 'user-1',
      tenantId: 'tenant-1',
      agentId: 'agent-1',
    });
    await request(app)
      .post('/agents/agent-1/user-instructions')
      .send({ instruction: '  Remember this  ', userId: 'user-2', agentId: 'agent-2' })
      .expect(201);
    expect(deps.createAgentUserInstruction).toHaveBeenCalledWith({
      userId: 'user-1',
      tenantId: 'tenant-1',
      agentId: 'agent-1',
      instruction: 'Remember this',
    });
    await request(app)
      .delete('/agents/agent-1/user-instructions/record-1')
      .expect(200, { removed: true });
    expect(deps.markAgentUserInstructionRemoved).toHaveBeenCalledWith(
      { userId: 'user-1', tenantId: 'tenant-1', agentId: 'agent-1' },
      'record-1',
    );
  });

  it('rejects empty and oversized instructions', async () => {
    await request(app)
      .post('/agents/agent-1/user-instructions')
      .send({ instruction: '  ' })
      .expect(400);
    await request(app)
      .post('/agents/agent-1/user-instructions')
      .send({ instruction: 'x'.repeat(4001) })
      .expect(400);
    expect(deps.createAgentUserInstruction).not.toHaveBeenCalled();
  });

  it('returns not found for records outside the current owner/agent scope', async () => {
    deps.markAgentUserInstructionRemoved.mockResolvedValueOnce(false);
    await request(app).delete('/agents/agent-2/user-instructions/record-1').expect(404);
    expect(deps.markAgentUserInstructionRemoved).toHaveBeenCalledWith(
      { userId: 'user-1', tenantId: 'tenant-1', agentId: 'agent-2' },
      'record-1',
    );
  });
});
