import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useMediaQuery } from '@librechat/client';
import type { ScheduleRunStatus } from 'librechat-data-provider';
import { useScheduleRunHistory, useSchedulesQuery } from '~/data-provider';
import useSchedulesEnabled from './useSchedulesEnabled';
import { markUpdatesSeen } from './useUpdatesUnread';
import { formatWhen } from './useTeammateActivity';
import { useTeammates } from './useTeammates';
import Avatar from './Avatar';
import { useLocalize } from '~/hooks';

const STATUS_LABEL: Partial<Record<ScheduleRunStatus, string>> = {
  success: 'com_team_update_done',
  started: 'com_team_update_working',
  requires_action: 'com_team_update_waiting',
  error: 'com_team_update_problem',
  interrupted: 'com_team_update_problem',
};

/**
 * `/agents/updates`: what the teammates did on their own, newest first. On wide screens it is
 * the #daily-updates channel; on a phone it is the Updates tab, each check-in a bubble.
 */
export default function UpdatesFeed() {
  const localize = useLocalize();
  const isWide = useMediaQuery('(min-width: 768px)');
  const enabled = useSchedulesEnabled();
  const { teammates } = useTeammates();
  const schedules = useSchedulesQuery({ enabled });
  const history = useScheduleRunHistory(enabled);

  useEffect(() => {
    markUpdatesSeen();
  }, []);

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
  const yesterday = localize('com_ui_date_yesterday');

  return (
    <section className="team-chat flex h-full flex-col">
      <header className="border-border-light flex min-h-16 flex-col justify-center border-b px-5 py-2.5">
        <h1 className="text-base font-bold max-md:text-2xl md:text-base">
          {isWide ? `# ${localize('com_team_updates_channel')}` : localize('com_team_tab_updates')}
        </h1>
        <p className="text-text-secondary text-1xs">
          {localize(isWide ? 'com_team_updates_blurb' : 'com_team_updates_blurb_phone')}
        </p>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-5 py-4">
        {!enabled && <p className="text-text-secondary">{localize('com_team_updates_off')}</p>}
        {enabled && history.isLoading && (
          <p className="text-text-secondary">{localize('com_ui_loading')}</p>
        )}
        {enabled && !history.isLoading && runs.length === 0 && (
          <p className="text-text-secondary">{localize('com_team_updates_empty')}</p>
        )}
        {runs.map((run) => {
          const schedule = scheduleById.get(run.scheduleId);
          const agent = schedule ? agentById.get(schedule.agent_id) : undefined;
          const label = localize(
            (STATUS_LABEL[run.status] ?? 'com_team_update_skipped') as 'com_team_update_done',
          );
          const when = run.firedAt ?? run.scheduledFor;
          const name = agent?.name ?? localize('com_team_teammate_fallback');
          const text = schedule ? `${schedule.name}: ${label}` : label;
          let href: string | undefined;
          if (schedule) {
            href = run.conversationId
              ? `/agents/${schedule.agent_id}/c/${run.conversationId}`
              : `/agents/${schedule.agent_id}`;
          }
          return (
            <article key={run.id} className="flex w-full items-start gap-3 py-1.5">
              <Avatar
                name={name}
                colorKey={agent?.id}
                src={agent?.avatar?.filepath}
                size={isWide ? 38 : 36}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-baseline gap-2 text-sm">
                  <strong>{name}</strong>
                  <time className="text-text-secondary text-xs" dateTime={when}>
                    {formatWhen(when, yesterday)}
                  </time>
                </span>
                <p
                  className={isWide ? '' : 'bg-surface-secondary team-bubble px-3.5 py-2.5 text-sm'}
                >
                  {text}
                </p>
                {href && (
                  <Link
                    className="team-accent-text text-1xs h-7 font-semibold no-underline"
                    to={href}
                  >
                    {localize('com_team_open_chat_with', { name })}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
        {history.hasNextPage && (
          <button
            type="button"
            className="text-text-secondary self-start text-sm underline"
            disabled={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {localize('com_team_load_more')}
          </button>
        )}
      </div>
    </section>
  );
}
