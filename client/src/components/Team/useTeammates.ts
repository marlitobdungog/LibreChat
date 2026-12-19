import { useMemo } from 'react';
import { PermissionBits } from 'librechat-data-provider';
import type { Agent } from 'librechat-data-provider';
import { filterMainAgents } from './mainAgents';
import { useListAgentsQuery, useConversationsInfiniteQuery } from '~/data-provider';

const TEAM_AGENT_PARAMS = { requiredPermission: PermissionBits.VIEW };

/** Every main agent the user can message: a teammate. Agents used only as subagents are left out. */
export function useTeammates() {
  const query = useListAgentsQuery(TEAM_AGENT_PARAMS);
  const teammates = useMemo<Agent[]>(
    () =>
      filterMainAgents(query.data?.data ?? []).sort((a, b) =>
        (a.name ?? '').localeCompare(b.name ?? ''),
      ),
    [query.data],
  );
  return { teammates, isLoading: query.isLoading };
}

export function useTeammate(agentId?: string) {
  const { teammates, isLoading } = useTeammates();
  return { teammate: teammates.find((agent) => agent.id === agentId), isLoading };
}

/** Chats held with one agent, newest first. */
export function useChatsWithAgent(agentId: string | undefined, limit = 20) {
  const query = useConversationsInfiniteQuery(
    { agentId, limit, sortBy: 'updatedAt', sortDirection: 'desc' },
    { enabled: Boolean(agentId) },
  );
  const chats = useMemo(
    () => query.data?.pages.flatMap((page) => page.conversations) ?? [],
    [query.data],
  );
  return { chats, query };
}
