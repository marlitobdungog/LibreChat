import { useEffect } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useChatsWithAgent, useTeammates } from './useTeammates';
import { rememberTeammate, rememberedChat, forgetTeammate } from './TeamHome';
import TeamLoading from './TeamLoading';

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
  const remembered = rememberedChat(agentId);
  if (query.isLoading && !remembered) {
    return <TeamLoading />;
  }
  const latest = chats[0];
  const panel = new URLSearchParams(search).get('panel');
  const chatId = remembered ?? latest?.conversationId;
  const to = chatId ? `/agents/${agentId}/c/${chatId}` : `/agents/${agentId}/new`;
  return <Navigate to={panel ? `${to}?panel=${encodeURIComponent(panel)}` : to} replace />;
}
