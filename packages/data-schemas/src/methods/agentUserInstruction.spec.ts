import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAgentUserInstructionMethods } from './agentUserInstruction';
import agentUserInstructionSchema from '~/schema/agentUserInstruction';

describe('agent user instruction methods', () => {
  let server: MongoMemoryServer;
  let methods: ReturnType<typeof createAgentUserInstructionMethods>;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    if (!mongoose.models.AgentUserInstruction) {
      mongoose.model('AgentUserInstruction', agentUserInstructionSchema);
    }
    methods = createAgentUserInstructionMethods(mongoose);
    await mongoose.connect(server.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server.stop();
  });

  beforeEach(async () => mongoose.connection.dropDatabase());

  it('atomically races UI removal with chat deletion and hides markers from legacy readers', async () => {
    const scope = {
      userId: new mongoose.Types.ObjectId(),
      tenantId: 'tenant-a',
      agentId: 'agent-a',
    };
    const saved = await methods.createAgentUserInstruction({
      ...scope,
      instruction: 'private text',
    });
    const model = mongoose.models.AgentUserInstruction;
    expect(
      await methods.markAgentUserInstructionRemoved({ ...scope, tenantId: 'tenant-b' }, saved.id),
    ).toBe(false);
    const [removed, deleted] = await Promise.all([
      methods.markAgentUserInstructionRemoved(scope, saved.id),
      methods.deleteAgentUserInstruction(scope, saved.id),
    ]);
    expect(Number(removed) + Number(deleted != null)).toBe(1);
    expect(await model.find(scope).lean()).toEqual([]);
    const raw = await model.collection.findOne({ _id: new mongoose.Types.ObjectId(saved.id) });
    expect(raw?.instruction).toBeUndefined();
    expect(await methods.listAgentUserInstructionRemovals(scope, new Date(0))).toEqual(
      removed ? [saved.id] : [],
    );
    expect(await methods.markAgentUserInstructionRemoved(scope, saved.id)).toBe(removed);
    const uiOnly = await methods.createAgentUserInstruction({
      ...scope,
      instruction: 'other private text',
    });
    expect(await methods.markAgentUserInstructionRemoved(scope, uiOnly.id)).toBe(true);
    expect(
      await model.collection.findOne({ _id: new mongoose.Types.ObjectId(uiOnly.id) }),
    ).not.toHaveProperty('instruction');
    expect(await model.find(scope).lean()).toEqual([]);
  });

  it('round trips records while isolating both owner and exact agent', async () => {
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();
    const saved = await methods.createAgentUserInstruction({
      userId: userA,
      tenantId: 'tenant-a',
      agentId: 'agent_bruno',
      instruction: 'Use concise bullets',
    });
    expect(saved.instruction).toBe('Use concise bullets');
    expect(
      await methods.listAgentUserInstructions({
        userId: userA,
        tenantId: 'tenant-a',
        agentId: 'agent_bruno',
      }),
    ).toHaveLength(1);
    expect(
      await methods.listAgentUserInstructions({
        userId: userB,
        tenantId: 'tenant-a',
        agentId: 'agent_bruno',
      }),
    ).toEqual([]);
    expect(
      await methods.listAgentUserInstructions({
        userId: userA,
        tenantId: 'tenant-a',
        agentId: 'agent_other',
      }),
    ).toEqual([]);
    expect(
      await methods.listAgentUserInstructions({
        userId: userA,
        tenantId: 'tenant-b',
        agentId: 'agent_bruno',
      }),
    ).toEqual([]);
    expect(
      await methods.deleteAgentUserInstruction(
        { userId: userB, tenantId: 'tenant-a', agentId: 'agent_bruno' },
        saved.id,
      ),
    ).toBeNull();
    expect(
      await methods.deleteAgentUserInstruction(
        { userId: userA, tenantId: 'tenant-a', agentId: 'agent_other' },
        saved.id,
      ),
    ).toBeNull();
    expect(
      await methods.listAgentUserInstructions({
        userId: userA,
        tenantId: 'tenant-a',
        agentId: 'agent_bruno',
      }),
    ).toHaveLength(1);
    expect(
      await methods.deleteAgentUserInstruction(
        { userId: userA, tenantId: 'tenant-a', agentId: 'agent_bruno' },
        saved.id,
      ),
    ).toMatchObject({ id: saved.id });
    expect(
      await methods.listAgentUserInstructions({
        userId: userA,
        tenantId: 'tenant-a',
        agentId: 'agent_bruno',
      }),
    ).toEqual([]);
  });
});
