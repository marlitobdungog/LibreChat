import { createConversationAccess, MAX_REPLAY_MESSAGES } from './conversation';

const msg = (n: number, over: Record<string, unknown> = {}) => ({
  messageId: `m${n}`,
  text: `message ${n}`,
  isCreatedByUser: n % 2 === 1,
  ...over,
});

function access(messages: ReturnType<typeof msg>[], checkpoint: string | null = null, owns = true) {
  const getMessages = jest.fn().mockResolvedValue(messages);
  const getConvo = jest.fn().mockResolvedValue(owns ? { conversationId: 'c1' } : null);
  const getRunnerCheckpoint = jest
    .fn()
    .mockResolvedValue(checkpoint ? { lastMessageId: checkpoint } : null);
  return {
    getMessages,
    getConvo,
    svc: createConversationAccess({
      getConvo,
      getMessages,
      getRunnerCheckpoint,
      listRecentConversationsForOwner: jest.fn(),
    }),
  };
}

describe('conversation access', () => {
  it('returns everything on first read and names the new checkpoint', async () => {
    const { svc } = access([msg(1), msg(2), msg(3)]);
    const slice = await svc.readConversationSince('u1', 'r1', 'c1');
    expect(slice?.messages.map((m) => m.messageId)).toEqual(['m1', 'm2', 'm3']);
    expect(slice?.lastMessageId).toBe('m3');
  });

  it('reads only messages after the checkpoint', async () => {
    const { svc } = access([msg(1), msg(2), msg(3), msg(4)], 'm2');
    const slice = await svc.readConversationSince('u1', 'r1', 'c1');
    expect(slice?.messages.map((m) => m.messageId)).toEqual(['m3', 'm4']);
  });

  it('returns nothing, and no checkpoint move, when nothing is new', async () => {
    const { svc } = access([msg(1), msg(2)], 'm2');
    const slice = await svc.readConversationSince('u1', 'r1', 'c1');
    expect(slice?.messages).toEqual([]);
    expect(slice?.lastMessageId).toBeUndefined();
  });

  it('skips temporary, errored and empty messages', async () => {
    const { svc } = access([
      msg(1),
      msg(2, { isTemporary: true }),
      msg(3, { error: true }),
      msg(4, { text: ' ' }),
      msg(5),
    ]);
    const slice = await svc.readConversationSince('u1', 'r1', 'c1');
    expect(slice?.messages.map((m) => m.messageId)).toEqual(['m1', 'm5']);
  });

  it('caps the replay and digests the older turns', async () => {
    const many = Array.from({ length: MAX_REPLAY_MESSAGES + 10 }, (_, i) => msg(i + 1));
    const { svc } = access(many);
    const slice = await svc.readConversationSince('u1', 'r1', 'c1');
    expect(slice?.messages).toHaveLength(MAX_REPLAY_MESSAGES);
    expect(slice?.messages[0].messageId).toBe('m11');
    expect(slice?.digest?.split('\n')).toHaveLength(10);
  });

  it('does not read messages of a chat the owner does not hold', async () => {
    const { svc, getMessages } = access([msg(1)], null, false);
    expect(await svc.readConversationSince('u1', 'r1', 'c1')).toBeNull();
    expect(getMessages).not.toHaveBeenCalled();
  });
});
