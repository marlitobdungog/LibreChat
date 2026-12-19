import { Link, useParams } from 'react-router-dom';
import { useTeamView } from './TeamViewContext';
import { useTeammate } from './useTeammates';
import ChatRoute from '~/routes/ChatRoute';
import { Avatar } from './TeammateList';
import { useLocalize } from '~/hooks';

/** One chat with one teammate: the native chat view under a team header. */
export default function TeammateChat() {
  const { agentId = '' } = useParams();
  const { teammate } = useTeammate(agentId);
  const localize = useLocalize();
  const { showDetails, setShowDetails } = useTeamView();
  return (
    <div className="flex h-full flex-col">
      <header className="border-border-light flex items-center gap-2 border-b px-4 py-2">
        <Avatar name={teammate?.name} src={teammate?.avatar?.filepath} />
        <h1 className="flex-1 truncate text-sm font-semibold">{teammate?.name ?? agentId}</h1>
        <label className="text-text-secondary flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={showDetails}
            onChange={(event) => setShowDetails(event.target.checked)}
          />
          {localize('com_team_show_details')}
        </label>
        <Link className="text-sm underline" to={`/agents/${agentId}/chats`}>
          {localize('com_team_chats_with', {
            name: teammate?.name ?? localize('com_team_teammate_fallback'),
          })}
        </Link>
        <Link className="text-sm underline" to={`/agents/${agentId}/new`}>
          {localize('com_ui_new_chat')}
        </Link>
      </header>
      <div className="min-h-0 flex-1">
        <ChatRoute />
      </div>
    </div>
  );
}
