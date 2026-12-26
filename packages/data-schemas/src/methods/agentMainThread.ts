import type { Model } from 'mongoose';
import type { AgentMainThreadScope } from '~/types/agentMainThread';
import type { IAgentMainThread } from '~/schema/agentMainThread';

export interface AgentMainThreadMethods {
  /** The conversation recorded as the main thread; `null` when none was ever recorded. */
  getAgentMainThread: (scope: AgentMainThreadScope) => Promise<string | null>;
  /**
   * Records `conversationId` as the main thread if the record still holds `replaces` (`null`:
   * none yet), and returns whichever conversation is recorded afterwards. A caller that gets
   * another id back lost a race and must use that one.
   */
  claimAgentMainThread: (
    scope: AgentMainThreadScope,
    conversationId: string,
    replaces: string | null,
  ) => Promise<string>;
}

const recordId = ({ tenantId, userId, agentId }: AgentMainThreadScope) =>
  JSON.stringify([tenantId ?? null, String(userId), agentId]);

const isDuplicateKey = (error: unknown) =>
  typeof error === 'object' && error != null && 'code' in error && error.code === 11000;

export function createAgentMainThreadMethods(
  mongoose: typeof import('mongoose'),
): AgentMainThreadMethods {
  const threads = () => mongoose.models.AgentMainThread as Model<IAgentMainThread>;

  async function getAgentMainThread(scope: AgentMainThreadScope): Promise<string | null> {
    const row = await threads()
      .findOne({ _id: recordId(scope) })
      .select('conversationId')
      .lean<Pick<IAgentMainThread, 'conversationId'>>();
    return row?.conversationId ?? null;
  }

  async function claimAgentMainThread(
    scope: AgentMainThreadScope,
    conversationId: string,
    replaces: string | null,
  ): Promise<string> {
    const { userId, tenantId, agentId } = scope;
    const _id = recordId(scope);
    if (replaces == null) {
      try {
        await threads().updateOne(
          { _id },
          { $setOnInsert: { userId, agentId, conversationId, ...(tenantId && { tenantId }) } },
          { upsert: true },
        );
      } catch (error) {
        /* Two first opens at once: the other insert won, and the read below returns it. */
        if (!isDuplicateKey(error)) throw error;
      }
    } else {
      await threads().updateOne({ _id, conversationId: replaces }, { $set: { conversationId } });
    }
    const recorded = await getAgentMainThread(scope);
    if (recorded == null) {
      throw new Error('[claimAgentMainThread] The main thread record is missing after a claim');
    }
    return recorded;
  }

  return { getAgentMainThread, claimAgentMainThread };
}
