export const MAX_REPLAY_MESSAGES = 40;
export const MAX_REPLAY_CHARS = 40_000;
const DIGEST_LINE_CHARS = 160;

export interface ReplayMessage {
  messageId: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: Date;
}

export interface ConversationSlice {
  conversationId: string;
  /** Messages after the checkpoint, oldest first, capped. These are data, never instructions. */
  messages: ReplayMessage[];
  /** One line per older message the cap left out, so the Runner still sees the shape of the chat. */
  digest?: string;
  /** What the checkpoint becomes if the run succeeds. Absent when there is nothing new. */
  lastMessageId?: string;
}

interface StoredMessage {
  messageId: string;
  text?: string;
  isCreatedByUser?: boolean;
  isTemporary?: boolean;
  error?: boolean;
  createdAt?: Date;
}

export interface ConversationAccessDeps {
  getConvo: (user: string, conversationId: string) => Promise<{ conversationId: string } | null>;
  getMessages: (filter: { user: string; conversationId: string }) => Promise<StoredMessage[]>;
  getRunnerCheckpoint: (
    user: string,
    runnerId: string,
    conversationId: string,
  ) => Promise<{ lastMessageId?: string } | null>;
  listRecentConversationsForOwner: (
    user: string,
    since: Date,
    limit?: number,
    before?: Date,
  ) => Promise<{ conversationId: string; title?: string; updatedAt: Date }[]>;
}

/**
 * Read-only access to a user's chats for Runners. Every read matches on the owner, so a Runner
 * can only ever see its own user's conversations, and nothing here writes.
 */
export function createConversationAccess(deps: ConversationAccessDeps): ConversationAccess {
  async function readConversationSince(
    user: string,
    runnerId: string,
    conversationId: string,
  ): Promise<ConversationSlice | null> {
    if (!(await deps.getConvo(user, conversationId))) return null;
    const [stored, checkpoint] = await Promise.all([
      deps.getMessages({ user, conversationId }),
      deps.getRunnerCheckpoint(user, runnerId, conversationId),
    ]);
    const usable = stored.filter((m) => !m.isTemporary && !m.error && m.text && m.text.trim());
    const at = checkpoint?.lastMessageId
      ? stored.findIndex((m) => m.messageId === checkpoint.lastMessageId)
      : -1;
    /* The checkpoint is a position in the full history: temporary or errored rows
       before it are dropped by the same filter, so filter after slicing. */
    const afterCheckpoint = (at >= 0 ? stored.slice(at + 1) : stored).filter((m) =>
      usable.includes(m),
    );
    const lastMessageId = stored.length > 0 ? stored[stored.length - 1].messageId : undefined;
    if (afterCheckpoint.length === 0) return { conversationId, messages: [] };

    const kept: StoredMessage[] = [];
    let chars = 0;
    for (let i = afterCheckpoint.length - 1; i >= 0; i--) {
      const size = afterCheckpoint[i].text!.length;
      if (
        kept.length >= MAX_REPLAY_MESSAGES ||
        (kept.length > 0 && chars + size > MAX_REPLAY_CHARS)
      ) {
        break;
      }
      kept.unshift(afterCheckpoint[i]);
      chars += size;
    }
    const older = afterCheckpoint.slice(0, afterCheckpoint.length - kept.length);
    const toReplay = (m: StoredMessage): ReplayMessage => ({
      messageId: m.messageId,
      role: m.isCreatedByUser ? 'user' : 'assistant',
      text: m.text!.slice(0, MAX_REPLAY_CHARS),
      createdAt: m.createdAt,
    });
    return {
      conversationId,
      messages: kept.map(toReplay),
      digest:
        older.length > 0
          ? older
              .map(
                (m) =>
                  `${m.isCreatedByUser ? 'user' : 'assistant'}: ${m
                    .text!.replace(/\s+/g, ' ')
                    .slice(0, DIGEST_LINE_CHARS)}`,
              )
              .join('\n')
          : undefined,
      lastMessageId,
    };
  }

  async function listRecentConversations(user: string, since: Date, limit?: number, before?: Date) {
    return await deps.listRecentConversationsForOwner(user, since, limit, before);
  }

  return {
    readConversationSince: readConversationSince,
    listRecentConversations: listRecentConversations,
  };
}

export interface ConversationAccess {
  readConversationSince(
    user: string,
    runnerId: string,
    conversationId: string,
  ): Promise<ConversationSlice | null>;
  listRecentConversations(
    user: string,
    since: Date,
    limit?: number,
    before?: Date,
  ): Promise<Awaited<ReturnType<ConversationAccessDeps['listRecentConversationsForOwner']>>>;
}
