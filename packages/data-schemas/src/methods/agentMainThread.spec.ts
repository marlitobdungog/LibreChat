import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAgentMainThreadMethods } from './agentMainThread';
import agentMainThreadSchema from '~/schema/agentMainThread';

describe('agent main thread methods', () => {
  let server: MongoMemoryServer;
  let methods: ReturnType<typeof createAgentMainThreadMethods>;
  const scope = {
    userId: new mongoose.Types.ObjectId().toString(),
    tenantId: 'tenant-a',
    agentId: 'agent_1',
  };

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    if (!mongoose.models.AgentMainThread) {
      mongoose.model('AgentMainThread', agentMainThreadSchema);
    }
    methods = createAgentMainThreadMethods(mongoose);
    await mongoose.connect(server.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server.stop();
  });

  beforeEach(async () => mongoose.connection.dropDatabase());

  it('records one thread per user, agent and tenant', async () => {
    const others = [
      { ...scope, agentId: 'agent_2' },
      { ...scope, userId: new mongoose.Types.ObjectId().toString() },
      { ...scope, tenantId: 'tenant-b' },
      { ...scope, tenantId: undefined },
    ];
    expect(await methods.getAgentMainThread(scope)).toBeNull();
    expect(await methods.claimAgentMainThread(scope, 'main', null)).toBe('main');
    expect(await methods.getAgentMainThread(scope)).toBe('main');
    for (const other of others) {
      expect(await methods.getAgentMainThread(other)).toBeNull();
    }
  });

  it('gives every concurrent first open the same thread', async () => {
    const claims = await Promise.all(
      Array.from({ length: 10 }, (_, i) => methods.claimAgentMainThread(scope, `c${i}`, null)),
    );
    expect(new Set(claims).size).toBe(1);
    expect(await mongoose.models.AgentMainThread.countDocuments()).toBe(1);
  });

  it('replaces only the thread the caller saw', async () => {
    await methods.claimAgentMainThread(scope, 'old', null);
    expect(await methods.claimAgentMainThread(scope, 'new', 'old')).toBe('new');
    expect(await methods.claimAgentMainThread(scope, 'late', 'old')).toBe('new');
  });
});
