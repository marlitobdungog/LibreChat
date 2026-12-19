import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTeamView } from './TeamViewContext';
import { useTeammateStatuses } from './useTeammateStatus';
import { useTeammate } from './useTeammates';
import StatusDot from './StatusDot';
import ProfilePanel from './ProfilePanel';
import AskCard from './AskCard';
import ChatRoute from '~/routes/ChatRoute';
import { Avatar } from './TeammateList';
import { useLocalize } from '~/hooks';

/** One chat with one teammate: the native chat view under a team header. */
export default function TeammateChat() {
  const { agentId = '' } = useParams();
  const { teammate } = useTeammate(agentId);
  const statuses = useTeammateStatuses(teammate ? [teammate] : []);
  const status = statuses[agentId];
  const [showProfile, setShowProfile] = useState(false);
  const localize = useLocalize();
  const { showDetails, setShowDetails } = useTeamView();
  return (
    <div className="flex h-full flex-col">
      <header className="border-border-light flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <Link
          className="text-sm md:hidden"
          to="/agents/team"
          aria-label={localize('com_team_back')}
        >
          ‹
        </Link>
        <Avatar name={teammate?.name} src={teammate?.avatar?.filepath} />
        <h1 className="truncate text-sm font-semibold">{teammate?.name ?? agentId}</h1>
        <StatusDot status={status} />
        <span className="flex-1" />
        <label className="text-text-secondary flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={showDetails}
            onChange={(event) => setShowDetails(event.target.checked)}
          />
          {localize('com_team_show_details')}
        </label>
        <button
          type="button"
          className="text-sm underline"
          onClick={() => setShowProfile(!showProfile)}
        >
          {localize('com_team_profile')}
        </button>
        <Link className="text-sm underline" to={`/agents/${agentId}/chats`}>
          {localize('com_team_chats_with', {
            name: teammate?.name ?? localize('com_team_teammate_fallback'),
          })}
        </Link>
        <Link className="text-sm underline" to={`/agents/${agentId}/new`}>
          {localize('com_ui_new_chat')}
        </Link>
      </header>
      {status?.state === 'needs_help' && (
        <AskCard name={teammate?.name ?? agentId} servers={status.servers} />
      )}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <ChatRoute />
        </div>
        {showProfile && teammate && (
          <ProfilePanel agent={teammate} onClose={() => setShowProfile(false)} />
        )}
      </div>
    </div>
  );
}
