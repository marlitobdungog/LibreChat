import { useEffect } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useChatsWithAgent, useTeammates } from './useTeammates';
import { rememberTeammate, forgetTeammate } from './TeamHome';
import TeamLoading from './TeamLoading';

/** The newest chat of a list that is already newest first. */
export const latestChatId = (
  chats: Array<{ conversationId?: string | null }>,
): string | undefined => chats[0]?.conversationId ?? undefined;

/**
 * `/agents/:agentId`: opens that teammate's latest chat. Old marketplace category links
 * (`/agents/<category>`) never start with `agent_`, so they keep going to the marketplace.
 * A `?panel=` choice rides along to the chat it opens.
 */
export default function TeammateRoute() {
  const { agentId = '' } = useParams();
  const { search, hash } = useLocation();
  const isAgent = agentId.startsWith('agent_');
  const { chats, query } = useChatsWithAgent(isAgent ? agentId : undefined, 1);
  const { teammates, isLoading: loadingTeam } = useTeammates();
  const known = teammates.some((agent) => agent.id === agentId);

  useEffect(() => {
    if (isAgent) {
      rememberTeammate(agentId);
    }
  }, [isAgent, agentId]);

  if (!isAgent) {
    return (
      <Navigate
        to={{ pathname: `/workspace/marketplace/${encodeURIComponent(agentId)}`, search, hash }}
        replace
      />
    );
  }
  /* The list has loaded and this teammate is not in it: it was deleted or never shared. */
  if (!loadingTeam && !known) {
    forgetTeammate(agentId);
    return <Navigate to="/agents" replace />;
  }
  /* A teammate always opens at its newest chat, the one its list row previews. The chat last
     open is not used: it would reopen an older chat after switching away and back. */
  if (query.isLoading) {
    return <TeamLoading />;
  }
  const panel = new URLSearchParams(search).get('panel');
  const chatId = latestChatId(chats);
  const to = chatId ? `/agents/${agentId}/c/${chatId}` : `/agents/${agentId}/new`;
  return <Navigate to={panel ? `${to}?panel=${encodeURIComponent(panel)}` : to} replace />;
}
