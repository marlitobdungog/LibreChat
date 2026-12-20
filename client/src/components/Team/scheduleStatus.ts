import type { TSchedule } from 'librechat-data-provider';
import type { LocalizeFunction } from '~/common';
import { scheduleRowState } from '~/components/SidePanel/Schedules/state';

export type TeamScheduleStatus =
  | 'active'
  | 'paused'
  | 'running'
  | 'done'
  | 'failed'
  | 'missed'
  | 'attention'
  | 'unverified'
  | 'skipped';

/** The label and icon shown in both Agents schedule surfaces. Terminal states come from
 * the persisted run or one-time marker; elapsed time never implies a result. */
export function teamScheduleStatus(
  schedule: TSchedule,
  localize: LocalizeFunction,
): { status: TeamScheduleStatus; label: string } {
  if (schedule.inFlight?.length) {
    return { status: 'running', label: localize('com_team_schedule_running') };
  }

  if (schedule.cadence.frequency === 'once') {
    if (schedule.oneTimeState === 'missed') {
      return { status: 'missed', label: localize('com_team_schedule_missed') };
    }
    const state = scheduleRowState(schedule, localize);
    if (state.label === localize('com_ui_background_tasks_completed')) {
      return { status: 'done', label: localize('com_team_schedule_done') };
    }
    if (state.label === localize('com_ui_schedule_last_run_failed')) {
      return { status: 'failed', label: localize('com_team_schedule_failed') };
    }
    if (state.label === localize('com_ui_schedule_needs_approval')) {
      return { status: 'attention', label: localize('com_ui_schedule_needs_approval') };
    }
    if (state.label === localize('com_ui_one_time_unverified')) {
      return { status: 'unverified', label: localize('com_ui_one_time_unverified') };
    }
    if (state.label === localize('com_ui_schedule_run_skipped')) {
      return { status: 'skipped', label: localize('com_ui_schedule_run_skipped') };
    }
  } else {
    const current =
      schedule.disabledReason != null || !schedule.enabled
        ? localize('com_team_schedule_paused')
        : localize('com_team_schedule_active');
    if (schedule.lastRun?.status === 'error' || schedule.lastRun?.status === 'interrupted') {
      return {
        status: 'failed',
        label: `${current} · ${localize('com_team_schedule_failed')}`,
      };
    }
    if (schedule.lastRun?.status === 'requires_action') {
      return {
        status: 'attention',
        label: `${current} · ${localize('com_ui_schedule_needs_approval')}`,
      };
    }
    if (
      schedule.lastRun?.status === 'skipped_balance' ||
      schedule.lastRun?.status === 'refused'
    ) {
      return {
        status: 'skipped',
        label: `${current} · ${localize('com_ui_schedule_run_skipped')}`,
      };
    }
  }

  if (schedule.disabledReason != null || !schedule.enabled) {
    return { status: 'paused', label: localize('com_team_schedule_paused') };
  }
  return { status: 'active', label: localize('com_team_schedule_active') };
}
