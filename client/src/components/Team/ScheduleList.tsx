import { useTranslation } from 'react-i18next';
import { cn, disabledFillClasses } from '@librechat/client';
import { Pause } from 'lucide-react';
import type { TSchedule } from 'librechat-data-provider';
import useScheduleActions from '~/components/SidePanel/Schedules/actions';
import { nextRunText, teamCadenceText } from './scheduleText';
import { useClockFormat, useLocalize } from '~/hooks';
import { teamScheduleStatus } from './scheduleStatus';

function useScheduleLines(schedule: TSchedule) {
  const localize = useLocalize();
  const { i18n } = useTranslation();
  const hour12 = useClockFormat();
  const clock = { locale: i18n.language, hour12 };
  const cadence = teamCadenceText(schedule.cadence, localize, clock);
  const next = nextRunText(schedule.nextRunAt, localize, clock);
  const state = teamScheduleStatus(schedule, localize);
  return {
    cadence,
    next,
    state,
    subtitle: [cadence, state.label, state.status === 'active' ? next : null]
      .filter(Boolean)
      .join(' · '),
  };
}

const ClockIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

function StatusIcon({ status }: { status: ReturnType<typeof teamScheduleStatus>['status'] }) {
  if (status === 'done') {
    return (
      <span aria-hidden="true" className="font-semibold">
        ✓
      </span>
    );
  }
  if (
    status === 'failed' ||
    status === 'missed' ||
    status === 'attention' ||
    status === 'unverified'
  ) {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <path d="M12 3 2.8 20h18.4L12 3Z" />
        <path d="M12 9v5M12 17h.01" />
      </svg>
    );
  }
  if (status === 'paused') {
    return <span aria-hidden="true" className="text-xs font-semibold">Ⅱ</span>;
  }
  if (status === 'running') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <circle className="motion-safe:animate-spin" cx="12" cy="12" r="9" strokeDasharray="28 12" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  return <ClockIcon />;
}

function Row({ schedule, onOpen }: { schedule: TSchedule; onOpen: () => void }) {
  const { subtitle, state } = useScheduleLines(schedule);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        data-testid="team-schedule-row"
        className="hover:bg-surface-hover flex w-full items-start gap-3 rounded-xl p-1.5 text-left"
      >
        <span className="bg-surface-secondary text-text-secondary flex size-9 shrink-0 items-center justify-center rounded-lg">
          {state.status === 'paused' ? (
            <Pause className="size-5" aria-hidden="true" />
          ) : (
            <StatusIcon status={state.status} />
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-text-primary text-sm font-medium">{schedule.name}</span>
          <span className="text-text-secondary text-xs">{subtitle}</span>
        </span>
      </button>
    </li>
  );
}

/** The "Scheduled" list: one row per schedule, a click opens it in the same panel. */
export function ScheduleList({
  schedules,
  onOpen,
}: {
  schedules: TSchedule[];
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-1" data-testid="team-schedule-list">
      {schedules.map((schedule) => (
        <Row key={schedule.id} schedule={schedule} onOpen={() => onOpen(schedule.id)} />
      ))}
    </ul>
  );
}

const actionClass = cn(
  'bg-surface-secondary text-text-primary hover:bg-surface-hover h-9 rounded-lg px-4 text-sm font-medium',
  disabledFillClasses,
);

/** One schedule in full: back to the list, its title, cadence and next run, the prompt it
 *  runs, and the two things you can do to it. Replaces the profile inside the same panel. */
export function ScheduleDetail({ schedule, onBack }: { schedule: TSchedule; onBack: () => void }) {
  const localize = useLocalize();
  const { subtitle, state } = useScheduleLines(schedule);
  const actions = useScheduleActions(schedule);
  const starting = actions.running || actions.queued;
  const running = starting || state.status === 'running';
  return (
    <div className="flex flex-col gap-4" data-testid="team-schedule-detail">
      <button
        type="button"
        onClick={onBack}
        className="text-text-primary hover:bg-surface-hover flex h-8 items-center gap-1 self-start rounded-lg pr-2 text-sm"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {localize('com_team_scheduled')}
      </button>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{schedule.name}</h2>
        <p className="text-text-secondary flex items-center gap-1.5 text-sm">
          <StatusIcon status={state.status} />
          {subtitle}
        </p>
      </div>
      {starting && (
        <p
          role="status"
          aria-live="polite"
          className="text-text-secondary flex items-center gap-2 text-sm"
        >
          <StatusIcon status={actions.queued ? 'active' : 'running'} />
          {localize(actions.queued ? 'com_team_schedule_queued' : 'com_team_schedule_starting')}
        </p>
      )}
      <p className="text-text-primary text-sm whitespace-pre-wrap">{schedule.prompt}</p>
      {actions.toggleError && (
        <p role="alert" className="text-status-error-strong text-sm">
          {actions.toggleError}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className={actionClass}
          disabled={running || schedule.cadence.frequency === 'once'}
          onClick={() => actions.runNow()}
        >
          {localize('com_team_run_now')}
        </button>
        <button
          type="button"
          className={actionClass}
          disabled={actions.toggling || !!schedule.oneTimeState}
          onClick={() => actions.toggle(!schedule.enabled)}
        >
          {localize(schedule.enabled ? 'com_team_pause' : 'com_team_resume')}
        </button>
      </div>
    </div>
  );
}
