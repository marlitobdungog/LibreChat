import { Link } from 'react-router-dom';
import type { Agent } from 'librechat-data-provider';
import { useSchedulesQuery } from '~/data-provider';
import { Avatar } from './TeammateList';
import useSchedulesEnabled from './useSchedulesEnabled';
import { useLocalize } from '~/hooks';

/** A teammate's profile: what it helps with, when it checks in, and the way to its setup. */
export default function ProfilePanel({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const localize = useLocalize();
  const enabled = useSchedulesEnabled();
  const schedules = useSchedulesQuery({ enabled });
  const checkIns = (schedules.data?.schedules ?? []).filter(
    (schedule) => schedule.agent_id === agent.id && schedule.enabled,
  );
  return (
    <aside
      aria-label={localize('com_team_profile')}
      data-testid="team-profile"
      className="border-border-light flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l p-4"
    >
      <div className="flex items-center gap-2">
        <Avatar name={agent.name} src={agent.avatar?.filepath} />
        <h2 className="flex-1 truncate font-semibold">{agent.name}</h2>
        <button type="button" className="text-sm underline" onClick={onClose}>
          {localize('com_ui_close')}
        </button>
      </div>
      <div>
        <h3 className="text-text-secondary text-xs font-semibold uppercase">
          {localize('com_team_helps_with')}
        </h3>
        <p className="text-sm">{agent.description || localize('com_team_no_description')}</p>
      </div>
      <div>
        <h3 className="text-text-secondary text-xs font-semibold uppercase">
          {localize('com_team_checks_in')}
        </h3>
        {checkIns.length === 0 ? (
          <p className="text-text-secondary text-sm">{localize('com_team_no_check_ins')}</p>
        ) : (
          <ul className="text-sm">
            {checkIns.map((schedule) => (
              <li key={schedule.id}>
                {schedule.name}
                {schedule.nextRunAt && (
                  <span className="text-text-secondary">
                    {' · '}
                    {new Date(schedule.nextRunAt).toLocaleString()}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link
        className="text-sm underline"
        to={`/workspace/agents?agent=${encodeURIComponent(agent.id)}`}
      >
        {localize('com_team_advanced_setup')}
      </Link>
    </aside>
  );
}
