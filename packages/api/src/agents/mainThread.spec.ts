import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMethods, createModels } from '@librechat/data-schemas';
import { RetentionMode, EModelEndpoint } from 'librechat-data-provider';
import type { Response } from 'express';
import {
  createMainThreadHandler,
  createMainThreadOpener,
  mainThreadCapabilities,
} from './mainThread';

type Methods = ReturnType<typeof createMethods>;

const userId = new mongoose.Types.ObjectId().toString();
const agent = { id: 'agent_1', name: 'Ledger' };

describe('agent main thread', () => {
  let server: MongoMemoryServer;
  let methods: Methods;
  let open: ReturnType<typeof createMainThreadOpener>;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    createModels(mongoose);
    methods = createMethods(mongoose);
    open = createMainThreadOpener(methods);
    await mongoose.connect(server.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server.stop();
  });

  beforeEach(async () => {
    await mongoose.models.AgentMainThread.deleteMany({});
    await mongoose.models.Conversation.deleteMany({});
  });

  const convos = () => mongoose.models.Conversation.find({ user: userId }).lean();

  it('creates the thread once, named after the agent, and reuses it', async () => {
    const first = await open({ userId, agent });
    expect(first.changed).toBe(true);
    expect(await methods.getConvo(userId, first.conversationId)).toMatchObject({
      endpoint: EModelEndpoint.agents,
      agent_id: agent.id,
      title: agent.name,
    });
    expect(await open({ userId, agent })).toEqual({ ...first, changed: false });
    expect(await convos()).toHaveLength(1);
  });

  it('leaves chats the user already had alone', async () => {
    await methods.saveConvo({ userId }, { conversationId: 'side', agent_id: agent.id });
    const { conversationId } = await open({ userId, agent });
    expect(conversationId).not.toBe('side');
    expect(await methods.getConvo(userId, 'side')).toBeTruthy();
  });

  it('leaves one conversation behind when two devices open at once', async () => {
    const opened = await Promise.all([1, 2, 3].map(() => open({ userId, agent })));
    expect(new Set(opened.map((thread) => thread.conversationId)).size).toBe(1);
    expect(await convos()).toHaveLength(1);
  });

  it('starts a new thread after the old one is deleted', async () => {
    const first = await open({ userId, agent });
    await methods.deleteConvos(userId, { conversationId: first.conversationId });
    const second = await open({ userId, agent });
    expect(second.conversationId).not.toBe(first.conversationId);
    expect((await open({ userId, agent })).conversationId).toBe(second.conversationId);
  });

  it('takes an archived thread back out without counting it as activity', async () => {
    const { conversationId } = await open({ userId, agent });
    await methods.saveConvo({ userId }, { conversationId, isArchived: true });
    const before = await methods.getConvo(userId, conversationId);
    expect(await open({ userId, agent })).toEqual({ conversationId, changed: true });
    const after = await methods.getConvo(userId, conversationId);
    expect(after?.isArchived).toBe(false);
    expect(after?.updatedAt).toEqual(before?.updatedAt);
  });

  it('starts a new thread when the old one now belongs to another agent or has expired', async () => {
    const first = await open({ userId, agent });
    await methods.saveConvo(
      { userId },
      { conversationId: first.conversationId, agent_id: 'agent_2' },
    );
    const second = await open({ userId, agent });
    expect(second.conversationId).not.toBe(first.conversationId);

    await mongoose.models.Conversation.updateOne(
      { conversationId: second.conversationId },
      { expiredAt: new Date(Date.now() - 1000) },
    );
    expect((await open({ userId, agent })).conversationId).not.toBe(second.conversationId);
  });

  it('gives the thread the retention deadline every other chat gets', async () => {
    const interfaceConfig = { retentionMode: RetentionMode.ALL } as Parameters<
      typeof open
    >[0]['interfaceConfig'];
    const { conversationId } = await open({ userId, agent, interfaceConfig });
    expect((await methods.getConvo(userId, conversationId))?.expiredAt).toBeInstanceOf(Date);
    expect((await open({ userId, agent, interfaceConfig })).conversationId).toBe(conversationId);
  });

  describe('handler', () => {
    const respond = () => {
      const res = { status: jest.fn(), json: jest.fn(), sendStatus: jest.fn() };
      res.status.mockReturnValue(res);
      return res;
    };
    const request = (enabled: boolean | undefined, resourceInfo?: typeof agent) =>
      ({
        params: { id: agent.id },
        user: { id: userId },
        config: { endpoints: { agents: enabled == null ? {} : { mainThread: { enabled } } } },
        resourceAccess: resourceInfo && { resourceInfo },
      }) as unknown as Parameters<ReturnType<typeof createMainThreadHandler>>[0];

    it.each([undefined, false])(
      'answers 404 and creates nothing when enabled is %s',
      async (on) => {
        const res = respond();
        await createMainThreadHandler(methods)(request(on, agent), res as unknown as Response);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(await convos()).toHaveLength(0);
      },
    );

    it('creates nothing for an agent that does not exist', async () => {
      const res = respond();
      await createMainThreadHandler(methods)(request(true), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(await convos()).toHaveLength(0);
    });

    it('answers with the thread when enabled', async () => {
      const res = respond();
      await createMainThreadHandler(methods)(request(true, agent), res as unknown as Response);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ conversationId: expect.any(String), changed: true });
    });
  });

  it('tells the client only whether main threads are on', () => {
    expect(mainThreadCapabilities(undefined)).toEqual({ agentMainThreadEnabled: false });
    expect(mainThreadCapabilities({ enabled: true })).toEqual({ agentMainThreadEnabled: true });
  });
});
