import { useEffect } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useChatsWithAgent } from './useTeammates';
import { rememberTeammate } from './TeamHome';

/**
 * `/agents/:agentId`: opens that teammate's latest chat. Old marketplace category links
 * (`/agents/<category>`) never start with `agent_`, so they keep going to the marketplace.
 */
export default function TeammateRoute() {
  const { agentId = '' } = useParams();
  const { search, hash } = useLocation();
  const isAgent = agentId.startsWith('agent_');
  const { chats, query } = useChatsWithAgent(isAgent ? agentId : undefined, 1);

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
  if (query.isLoading) {
    return null;
  }
  const latest = chats[0];
  const to = latest ? `/agents/${agentId}/c/${latest.conversationId}` : `/agents/${agentId}/new`;
  return <Navigate to={to} replace />;
}
