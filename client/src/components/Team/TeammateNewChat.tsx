import { Navigate, useParams } from 'react-router-dom';

/** A new chat with a teammate: the new-chat flow under `/agents`, with the agent preset. */
export default function TeammateNewChat() {
  const { agentId = '' } = useParams();
  return (
    <Navigate to={`/agents/${agentId}/c/new?agent_id=${encodeURIComponent(agentId)}`} replace />
  );
}
