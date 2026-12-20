import type { TSchedule } from 'librechat-data-provider';

/** Active schedules with a real upcoming run lead, followed by undated active then paused. */
export function orderTeamSchedules(schedules: readonly TSchedule[], now = Date.now()): TSchedule[] {
  const upcoming = (schedule: TSchedule): number | null => {
    if (!schedule.enabled || schedule.nextRunAt == null) return null;
    const timestamp = new Date(schedule.nextRunAt).getTime();
    return Number.isFinite(timestamp) && timestamp > now ? timestamp : null;
  };

  return [...schedules].sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    const aNext = upcoming(a);
    const bNext = upcoming(b);
    if (aNext != null && bNext != null && aNext !== bNext) return aNext - bNext;
    if (aNext != null) return -1;
    if (bNext != null) return 1;
    return a.id.localeCompare(b.id);
  });
}
