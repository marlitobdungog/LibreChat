import { useMemo, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import useAdvancedSetup from './useAdvancedSetup';
import { useAuthContext, useLocalize } from '~/hooks';
import { useTeammateActivity } from './useTeammateActivity';
import { useTeammateStatuses } from './useTeammateStatus';
import type { TeammateStatus } from './useTeammateStatus';
import useUpdatesUnread from './useUpdatesUnread';
import { useTeammates } from './useTeammates';
import { rememberedTeammate } from './TeamHome';
import Avatar from './Avatar';
import type { Agent } from 'librechat-data-provider';

function Badge({ count }: { count: number }) {
  if (count <= 0) {
    return null;
  }
  return (
    <span className="team-badge rounded-full px-1.5 text-xs font-bold" data-testid="team-badge">
      {count}
    </span>
  );
}

function TeammateRow({ agent, status }: { agent: Agent; status?: TeammateStatus }) {
  const { unread } = useTeammateActivity(agent.id);
  return (
    <NavLink
      to={`/agents/${agent.id}`}
      className="team-sidebar-item flex h-[38px] items-center gap-2.5 rounded-lg px-2.5 text-left"
    >
      <Avatar
        name={agent.name}
        colorKey={agent.id}
        src={agent.avatar?.filepath}
        size={24}
        presence={status}
        showPresence
        ringClass="team-ring-navy"
      />
      <span className="flex-1 truncate">{agent.name ?? agent.id}</span>
      <Badge count={unread} />
    </NavLink>
  );
}

/** The one navigation of the team view on wide screens: the navy list of channels and
 *  teammates, with your own menu at the bottom. */
export default function TeamSidebar() {
  const localize = useLocalize();
  const navigate = useNavigate();
  const { agentId } = useParams();
  const advanced = useAdvancedSetup(agentId?.startsWith('agent_') ? agentId : undefined);
  const { user, logout } = useAuthContext();
  const { teammates } = useTeammates();
  const statuses = useTeammateStatuses(teammates);
  const updatesUnread = useUpdatesUnread();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? teammates.filter((a) => (a.name ?? '').toLowerCase().includes(needle))
      : teammates;
  }, [teammates, query]);
  const channelMatches = !query.trim() || 'check-ins'.includes(query.trim().toLowerCase());
  const startChat = () => {
    const target = agentId?.startsWith('agent_') ? agentId : rememberedTeammate(teammates);
    if (target) {
      navigate(`/agents/${target}/new`);
    }
  };
  const name = user?.name || user?.username || localize('com_team_you');

  return (
    <nav
      aria-label={localize('com_team_title')}
      className="team-sidebar flex h-full w-[280px] shrink-0 flex-col gap-4 p-2.5"
    >
      <div className="flex items-center gap-2 px-2 pt-1">
        <h2 className="flex-1 text-lg font-bold">{localize('com_team_my_team')}</h2>
        <button
          type="button"
          aria-label={localize('com_team_new_message')}
          onClick={startChat}
          className="team-sidebar-action flex size-9 items-center justify-center rounded-lg"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
          </svg>
        </button>
      </div>
      <label className="team-sidebar-field flex h-9 items-center gap-2 rounded-lg px-2.5">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          className="team-sidebar-muted"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <span className="sr-only">{localize('com_ui_search')}</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={localize('com_ui_search')}
          className="team-sidebar-field min-w-0 flex-1 border-0 text-sm outline-none"
        />
      </label>

      {channelMatches && (
        <div className="flex flex-col gap-0.5">
          <span className="team-sidebar-muted text-1xs px-2.5 py-1 font-semibold">
            {localize('com_team_channels')}
          </span>
          <NavLink
            to="/agents/updates"
            className="team-sidebar-item flex h-[34px] items-center gap-2 rounded-lg px-2.5"
          >
            <span className="w-[18px] text-center opacity-80">#</span>
            <span className="flex-1">{localize('com_team_updates_channel')}</span>
            <Badge count={updatesUnread} />
          </NavLink>
        </div>
      )}

      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        <span className="team-sidebar-muted text-1xs px-2.5 py-1 font-semibold">
          {localize('com_team_direct_messages')}
        </span>
        {shown.map((agent) => (
          <TeammateRow key={agent.id} agent={agent} status={statuses[agent.id]} />
        ))}
        {teammates.length === 0 && (
          <p className="team-sidebar-muted px-2.5 text-sm">{localize('com_team_no_teammates')}</p>
        )}
      </div>

      <div className="team-sidebar-rule relative mt-auto flex items-center gap-2.5 border-t px-2.5 pt-2">
        <Avatar name={name} isUser size={32} />
        <span className="flex-1 truncate font-semibold">{name}</span>
        <button
          type="button"
          aria-label={localize('com_team_your_menu')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          className="team-sidebar-muted flex size-9 items-center justify-center rounded-lg hover:bg-white/10"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
        {menuOpen && (
          <div
            role="menu"
            className="team-sidebar-field absolute right-2 bottom-12 z-10 flex w-56 flex-col gap-0.5 rounded-lg p-1 shadow-lg"
          >
            <NavLink
              role="menuitem"
              to="/c/new"
              className="team-sidebar-item rounded-md px-3 py-2 text-sm"
            >
              {localize('com_team_open_full_app')}
            </NavLink>
            <NavLink
              role="menuitem"
              to={advanced.to}
              onClick={advanced.onClick}
              className="team-sidebar-item rounded-md px-3 py-2 text-sm"
            >
              {localize('com_team_advanced_setup')}
            </NavLink>
            <button
              type="button"
              role="menuitem"
              className="team-sidebar-item rounded-md px-3 py-2 text-left text-sm"
              onClick={() => logout()}
            >
              {localize('com_nav_log_out')}
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
