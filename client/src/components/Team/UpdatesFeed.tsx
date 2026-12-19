import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { ScheduleRunStatus } from 'librechat-data-provider';
import { useScheduleRunHistory, useSchedulesQuery } from '~/data-provider';
import { Avatar } from './TeammateList';
import useSchedulesEnabled from './useSchedulesEnabled';
import { useTeammates } from './useTeammates';
import { useLocalize } from '~/hooks';

const STATUS_LABEL: Partial<Record<ScheduleRunStatus, string>> = {
  success: 'com_team_update_done',
  started: 'com_team_update_working',
  requires_action: 'com_team_update_waiting',
  error: 'com_team_update_problem',
  interrupted: 'com_team_update_problem',
};

/** `/agents/updates`: what the teammates did on their own, newest first (#daily-updates). */
export default function UpdatesFeed() {
  const localize = useLocalize();
  const enabled = useSchedulesEnabled();
  const { teammates } = useTeammates();
  const schedules = useSchedulesQuery({ enabled });
  const history = useScheduleRunHistory(enabled);

  const scheduleById = useMemo(
    () => new Map((schedules.data?.schedules ?? []).map((schedule) => [schedule.id, schedule])),
    [schedules.data],
  );
  const agentById = useMemo(
    () => new Map(teammates.map((agent) => [agent.id, agent])),
    [teammates],
  );
  const runs = useMemo(
    () => history.data?.pages.flatMap((page) => page.runs) ?? [],
    [history.data],
  );

  return (
    <section className="mx-auto flex h-full max-w-2xl flex-col gap-3 overflow-y-auto p-4">
      <h1 className="text-lg font-semibold">{localize('com_team_updates_title')}</h1>
      {!enabled && <p className="text-text-secondary">{localize('com_team_updates_off')}</p>}
      {enabled && history.isLoading && (
        <p className="text-text-secondary">{localize('com_ui_loading')}</p>
      )}
      {enabled && !history.isLoading && runs.length === 0 && (
        <p className="text-text-secondary">{localize('com_team_updates_empty')}</p>
      )}
      <ul className="flex flex-col gap-1">
        {runs.map((run) => {
          const schedule = scheduleById.get(run.scheduleId);
          const agent = schedule ? agentById.get(schedule.agent_id) : undefined;
          const label = STATUS_LABEL[run.status] ?? 'com_team_update_skipped';
          const when = run.firedAt ?? run.scheduledFor;
          const body = (
            <>
              <Avatar name={agent?.name} src={agent?.avatar?.filepath} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {agent?.name ?? localize('com_team_teammate_fallback')}
                  {schedule ? ` · ${schedule.name}` : ''}
                </span>
                <span className="text-text-secondary block truncate text-xs">
                  {localize(label as 'com_team_update_done')}
                </span>
              </span>
              <time className="text-text-secondary shrink-0 text-xs" dateTime={when}>
                {new Date(when).toLocaleString()}
              </time>
            </>
          );
          const className = 'flex items-center gap-2 rounded-lg px-3 py-2';
          return (
            <li key={run.id}>
              {run.conversationId && schedule ? (
                <Link
                  className={`${className} text-text-primary hover:bg-surface-hover no-underline`}
                  to={`/agents/${schedule.agent_id}/c/${run.conversationId}`}
                >
                  {body}
                </Link>
              ) : (
                <div className={className}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {history.hasNextPage && (
        <button
          type="button"
          className="self-start text-sm underline"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {localize('com_team_load_more')}
        </button>
      )}
    </section>
  );
}
