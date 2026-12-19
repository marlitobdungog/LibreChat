import { NavLink } from 'react-router-dom';
import { useTeammateStatuses } from './useTeammateStatus';
import { useTeammates } from './useTeammates';
import StatusDot from './StatusDot';
import { useLocalize } from '~/hooks';

export const initials = (name?: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

export function Avatar({ name, src }: { name?: string | null; src?: string }) {
  if (src) {
    return <img src={src} alt="" className="size-8 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      className="bg-surface-tertiary flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
    >
      {initials(name)}
    </span>
  );
}

export default function TeammateList() {
  const { teammates, isLoading } = useTeammates();
  const statuses = useTeammateStatuses(teammates);
  const localize = useLocalize();
  return (
    <nav
      aria-label={localize('com_team_title')}
      className="flex h-full flex-col gap-1 overflow-y-auto p-2"
    >
      <h2 className="px-2 py-1 text-sm font-semibold">{localize('com_team_title')}</h2>
      <NavLink
        to="/agents/updates"
        className={({ isActive }) =>
          `hover:bg-surface-hover rounded-lg px-2 py-1.5 text-sm ${isActive ? 'bg-surface-active' : ''}`
        }
      >
        # {localize('com_team_updates_title')}
      </NavLink>
      {isLoading && (
        <p className="text-text-secondary px-2 text-sm">{localize('com_ui_loading')}</p>
      )}
      {!isLoading && teammates.length === 0 && (
        <p className="text-text-secondary px-2 text-sm">{localize('com_team_no_teammates')}</p>
      )}
      {teammates.map((agent) => (
        <NavLink
          key={agent.id}
          to={`/agents/${agent.id}`}
          className={({ isActive }) =>
            `hover:bg-surface-hover flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
              isActive ? 'bg-surface-active' : ''
            }`
          }
        >
          <Avatar name={agent.name} src={agent.avatar?.filepath} />
          <span className="flex-1 truncate">{agent.name ?? agent.id}</span>
          <StatusDot status={statuses[agent.id]} />
        </NavLink>
      ))}
    </nav>
  );
}
