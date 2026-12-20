import { isCronCadence } from 'librechat-data-provider';
import type { TScheduleCadence } from 'librechat-data-provider';
import type { LocalizeFunction } from '~/common';
import { formatScheduleDay, formatScheduleTime } from '~/components/SidePanel/Schedules/cadence';

type Clock = { locale?: string; hour12?: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Daily at 7:28 am", "Every Sunday at 6:00 pm": a short line for a list row. */
export function teamCadenceText(
  cadence: TScheduleCadence,
  localize: LocalizeFunction,
  { locale, hour12 }: Clock = {},
): string {
  if (isCronCadence(cadence)) {
    return localize('com_team_cadence_cron', { expression: cadence.expression });
  }
  const { frequency, hour, minute, daysOfWeek } = cadence;
  if (frequency === 'hourly') {
    return localize('com_team_cadence_hourly', { minute: String(minute).padStart(2, '0') });
  }
  const time = formatScheduleTime(hour, minute, locale, hour12);
  if (frequency === 'once')
    return [localize('com_ui_schedule_once'), cadence.date, time].filter(Boolean).join(' · ');
  if (frequency === 'weekdays') {
    return localize('com_team_cadence_weekdays', { time });
  }
  if (frequency === 'weekly') {
    const days = (daysOfWeek?.length ? daysOfWeek : [1])
      .map((day) => formatScheduleDay(day, locale))
      .join(', ');
    return localize('com_team_cadence_weekly', { days, time });
  }
  return localize('com_team_cadence_daily', { time });
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "today at 9:08 pm", "tomorrow at 7:58 am", "25 Dec at 3:42 pm" */
export function nextRunText(
  nextRunAt: string | undefined,
  localize: LocalizeFunction,
  { locale, hour12 }: Clock = {},
  now: Date = new Date(),
): string | null {
  const date = nextRunAt ? new Date(nextRunAt) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return null;
  }
  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12,
  }).format(date);
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY_MS);
  if (days === 0) {
    return localize('com_team_next_today', { time });
  }
  if (days === 1) {
    return localize('com_team_next_tomorrow', { time });
  }
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
  return localize('com_team_next_date', { date: day, time });
}

/** The second line of a row: cadence, then the next run when the schedule is live. */
export function scheduleSubtitle(
  cadence: string,
  next: string | null,
  enabled: boolean,
  localize: LocalizeFunction,
): string {
  if (!enabled) {
    return `${cadence} · ${localize('com_ui_schedule_paused')}`;
  }
  return next ? `${cadence} · ${localize('com_team_next_run', { when: next })}` : cadence;
}
