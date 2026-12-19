import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import type { Agent } from 'librechat-data-provider';
import { useTeammateActivity, formatWhen } from './useTeammateActivity';
import { useTeammateStatuses } from './useTeammateStatus';
import type { TeammateStatus } from './useTeammateStatus';
import { useTeammates } from './useTeammates';
import { rememberedTeammate } from './TeamHome';
import { useStatusText } from './StatusDot';
import TeamLoading from './TeamLoading';
import Avatar from './Avatar';
import { useLocalize } from '~/hooks';

function ChatRow({ agent, status }: { agent: Agent; status?: TeammateStatus }) {
  const localize = useLocalize();
  const { latest, unread } = useTeammateActivity(agent.id);
  const statusText = useStatusText(status);
  const preview = latest?.title || statusText;
  const when = formatWhen(latest?.updatedAt, localize('com_ui_date_yesterday'));
  return (
    <Link
      to={`/agents/${agent.id}`}
      className="hover:bg-surface-hover text-text-primary flex min-h-[72px] items-center gap-3 rounded-xl px-2 no-underline"
    >
      <Avatar name={agent.name} colorKey={agent.id} src={agent.avatar?.filepath} size={52} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={unread > 0 ? 'font-bold' : ''}>{agent.name ?? agent.id}</span>
        <span
          className={`truncate text-sm ${unread > 0 ? 'text-text-primary font-bold' : 'text-text-secondary'}`}
        >
          {preview}
          {when ? ` · ${when}` : ''}
        </span>
      </span>
      {unread > 0 && (
        <span
          data-testid="team-unread-dot"
          className="team-primary size-3 shrink-0 rounded-full"
          aria-label={localize('com_team_unread')}
        />
      )}
    </Link>
  );
}

/** `/agents/team`: the phone's Chats tab. A search box, who is around, then every chat. */
export default function TeamScreen() {
  const isWide = useMediaQuery('(min-width: 768px)');
  const localize = useLocalize();
  const { teammates, isLoading } = useTeammates();
  const statuses = useTeammateStatuses(teammates);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? teammates.filter((a) => (a.name ?? '').toLowerCase().includes(needle))
      : teammates;
  }, [teammates, query]);
  if (isWide) {
    return <Navigate to="/agents" replace />;
  }
  if (isLoading) {
    return <TeamLoading />;
  }
  const newTarget = rememberedTeammate(teammates);
  return (
    <section className="flex h-full flex-col overflow-y-auto">
      <header className="flex items-center gap-2.5 px-4 pt-4 pb-2">
        <h1 className="flex-1 text-2xl font-bold">{localize('com_team_tab_chats')}</h1>
        {newTarget && (
          <Link
            to={`/agents/${newTarget}/new`}
            aria-label={localize('com_team_new_message')}
            className="bg-surface-secondary text-text-primary flex size-11 items-center justify-center rounded-full"
          >
            <svg
              width="20"
              height="20"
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
          </Link>
        )}
      </header>
      <div className="flex flex-col gap-3.5 px-4">
        <label className="bg-surface-secondary text-text-secondary flex h-[42px] items-center gap-2 rounded-full px-3.5">
          <span className="sr-only">{localize('com_ui_search')}</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={localize('com_ui_search')}
            className="text-text-primary min-w-0 flex-1 border-0 bg-transparent outline-none"
          />
        </label>
        <div className="flex gap-4 overflow-x-auto">
          {shown.map((agent) => (
            <Link
              key={agent.id}
              to={`/agents/${agent.id}`}
              className="text-text-primary flex w-16 shrink-0 flex-col items-center gap-1 no-underline"
            >
              <Avatar
                name={agent.name}
                colorKey={agent.id}
                src={agent.avatar?.filepath}
                size={56}
                presence={statuses[agent.id]}
                showPresence
              />
              <span className="text-xs">{agent.name}</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="flex flex-col px-2 pt-2">
        {shown.map((agent) => (
          <ChatRow key={agent.id} agent={agent} status={statuses[agent.id]} />
        ))}
        {teammates.length === 0 && (
          <p className="text-text-secondary p-4">{localize('com_team_no_teammates_create')}</p>
        )}
      </div>
    </section>
  );
}
