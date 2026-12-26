import { randomUUID } from 'node:crypto';
import { logger } from '@librechat/data-schemas';
import { EModelEndpoint, isAllDataRetention } from 'librechat-data-provider';
import type {
  AppConfig,
  IConversation,
  ConversationMethods,
  AgentMainThreadScope,
  AgentMainThreadMethods,
} from '@librechat/data-schemas';
import type { Response } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';

type Dependencies = AgentMainThreadMethods &
  Pick<ConversationMethods, 'getConvo' | 'saveConvo' | 'deleteConvos'>;

type OpenInput = {
  userId: string;
  tenantId?: string;
  agent: { id: string; name?: string | null };
  interfaceConfig?: AppConfig['interfaceConfig'];
};

type OpenRequest = {
  params: { id?: string };
  user?: { id?: string; tenantId?: string | null };
  config?: Pick<AppConfig, 'interfaceConfig' | 'endpoints'>;
  /** Set by the agent access check, which has already read the agent. */
  resourceAccess?: { resourceInfo?: { name?: string | null } };
};

type MainThreadConfig = { enabled?: boolean } | null | undefined;

/** What the startup config tells a signed-in client about main threads. */
export function mainThreadCapabilities(config: MainThreadConfig): {
  agentMainThreadEnabled: boolean;
} {
  return { agentMainThreadEnabled: config?.enabled === true };
}

type OpenResult = {
  conversationId: string;
  /** The user's chat list changed: the thread was created just now, or taken out of the archive. */
  changed: boolean;
};

/**
 * A recorded thread that can no longer serve: deleted, past its retention deadline, or moved to
 * another agent from the full app. A fresh main thread takes its place.
 */
function isUsable(convo: IConversation | null, agentId: string): convo is IConversation {
  if (convo == null || convo.agent_id !== agentId) return false;
  return convo.expiredAt == null || new Date(convo.expiredAt).getTime() > Date.now();
}

/** Finds or creates the one continuing conversation a user has with an agent. */
export function createMainThreadOpener(deps: Dependencies) {
  async function unarchive(convo: IConversation, input: OpenInput): Promise<void> {
    const retained = isAllDataRetention(input.interfaceConfig?.retentionMode);
    await deps.saveConvo(
      {
        userId: input.userId,
        interfaceConfig: input.interfaceConfig,
        ...(retained && {
          isTemporary: convo.isTemporary,
          expiredAt: convo.expiredAt ?? undefined,
        }),
      },
      { conversationId: convo.conversationId, isArchived: false },
      {
        context: 'open agent main thread',
        preserveUpdatedAt: true,
        noUpsert: true,
        appendMessageIds: [],
      },
    );
  }

  return async function openMainThread(input: OpenInput): Promise<OpenResult> {
    const { userId, tenantId, agent, interfaceConfig } = input;
    const scope: AgentMainThreadScope = { userId, tenantId, agentId: agent.id };
    const recorded = await deps.getAgentMainThread(scope);
    const convo =
      recorded == null ? null : await deps.getConvo(userId, recorded, { omitMessages: true });
    if (recorded != null && isUsable(convo, agent.id)) {
      const archived = convo.isArchived === true;
      if (archived) await unarchive(convo, input);
      return { conversationId: recorded, changed: archived };
    }

    /* The conversation exists before the record names it, so nobody is sent to a missing chat. */
    const conversationId = randomUUID();
    const saved = await deps.saveConvo(
      { userId, interfaceConfig },
      {
        conversationId,
        endpoint: EModelEndpoint.agents,
        agent_id: agent.id,
        ...(agent.name && { title: agent.name }),
      },
      { context: 'create agent main thread' },
    );
    if (saved == null || !('conversationId' in saved)) {
      throw new Error('The main thread conversation was not saved');
    }
    const current = await deps.claimAgentMainThread(scope, conversationId, recorded);
    if (current !== conversationId) {
      await deps.deleteConvos(userId, { conversationId }, { allowEmpty: true });
    }
    return { conversationId: current, changed: true };
  };
}

/** `POST /api/agents/:id/main-thread`, behind the agent's VIEW check. */
export function createMainThreadHandler(deps: Dependencies) {
  const open = createMainThreadOpener(deps);
  return async function openMainThreadHandler(req: OpenRequest, res: Response): Promise<void> {
    const userId = req.user?.id;
    const agentId = req.params.id;
    if (!userId || !agentId) {
      res.sendStatus(401);
      return;
    }
    const config: MainThreadConfig = req.config?.endpoints?.[EModelEndpoint.agents]?.mainThread;
    if (config?.enabled !== true) {
      res.status(404).json({ error: 'main_thread_disabled' });
      return;
    }
    /* The access check lets an agent manager through to a missing agent, which has no thread. */
    const agent = req.resourceAccess?.resourceInfo;
    if (agent == null) {
      res.status(404).json({ error: 'agent_not_found' });
      return;
    }
    try {
      const thread = await open({
        userId,
        tenantId: req.user?.tenantId ?? undefined,
        agent: { id: agentId, name: agent.name },
        interfaceConfig: req.config?.interfaceConfig,
      });
      res.status(200).json(thread);
    } catch (error) {
      logger.error('[agents/main-thread] Failed to open', getSafeErrorMetadata(error));
      res.status(500).json({ error: 'main_thread_failed' });
    }
  };
}
