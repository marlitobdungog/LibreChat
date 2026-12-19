import { Navigate, useParams } from 'react-router-dom';

/** `/agents/:agentId/chats`: the old address of the chat list, now a panel beside the chat. */
export default function ChatHistoryRedirect() {
  const { agentId = '' } = useParams();
  return <Navigate to={`/agents/${agentId}?panel=chats`} replace />;
}
