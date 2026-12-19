import { Navigate, useParams } from 'react-router-dom';

/**
 * A new chat with a teammate starts in the native new-chat flow with the agent preset.
 * The streaming layer still moves `/c/new` to `/c/:id` itself, so the first message of a
 * chat leaves `/agents`; reopening it from the teammate's history brings it back.
 */
export default function TeammateNewChat() {
  const { agentId = '' } = useParams();
  return <Navigate to={`/c/new?agent_id=${encodeURIComponent(agentId)}`} replace />;
}
