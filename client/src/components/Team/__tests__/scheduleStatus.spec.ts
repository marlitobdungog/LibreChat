import type { TSchedule } from 'librechat-data-provider';
import type { LocalizeFunction } from '~/common';
import { teamScheduleStatus } from '../scheduleStatus';

const localize = ((key: string) => key) as unknown as LocalizeFunction;
const base = {
  id: 'schedule-1',
  user: 'user-1',
  name: 'Synthetic schedule',
  prompt: 'Synthetic prompt',
  agent_id: 'agent-1',
  cadence: { frequency: 'daily', hour: 9, minute: 0 },
  timezone: 'UTC',
  target: 'new',
  enabled: true,
  runCount: 0,
  failureCount: 0,
  createdAt: '2030-01-01T00:00:00.000Z',
  updatedAt: '2030-01-01T00:00:00.000Z',
} as TSchedule;

describe('team schedule status', () => {
  it('shows active, paused, and authoritative running states', () => {
    expect(teamScheduleStatus(base, localize)).toEqual({ status: 'active', label: 'com_team_schedule_active' });
    expect(teamScheduleStatus({ ...base, enabled: false }, localize)).toEqual({
      status: 'paused',
      label: 'com_team_schedule_paused',
    });
    expect(teamScheduleStatus({ ...base, enabled: false, inFlight: [{ conversationId: 'c1' }] }, localize)).toEqual({
      status: 'running',
      label: 'com_team_schedule_running',
    });
  });

  it('shows Failed only for persisted failed outcomes, and Missed only for the one-time marker', () => {
    expect(teamScheduleStatus({ ...base, lastRun: { status: 'error', firedAt: '2030-01-01' } }, localize)).toEqual({
      status: 'failed',
      label: 'com_team_schedule_active · com_team_schedule_failed',
    });
    expect(
      teamScheduleStatus(
        { ...base, enabled: false, lastRun: { status: 'error', firedAt: '2030-01-01' } },
        localize,
      ).label,
    ).toBe('com_team_schedule_paused · com_team_schedule_failed');
    const once = {
      ...base,
      cadence: { frequency: 'once', date: '2030-01-01', hour: 9, minute: 0 },
      oneTimeState: 'missed',
    } as TSchedule;
    expect(teamScheduleStatus(once, localize)).toEqual({
      status: 'missed',
      label: 'com_team_schedule_missed',
    });
    expect(teamScheduleStatus({ ...once, oneTimeState: undefined }, localize).status).toBe('active');
  });

  it('shows Done only for verified successful one-time runs', () => {
    const once = {
      ...base,
      cadence: { frequency: 'once', date: '2030-01-01', hour: 9, minute: 0 },
      timezone: 'UTC',
      oneTimeState: 'consumed',
      lastRun: {
        status: 'success',
        scheduledFor: '2030-01-01T09:00:00.000Z',
        firedAt: '2030-01-01T09:00:01.000Z',
      },
    } as TSchedule;
    expect(teamScheduleStatus(once, localize)).toEqual({ status: 'done', label: 'com_team_schedule_done' });
    expect(
      teamScheduleStatus(
        { ...once, lastRun: { ...once.lastRun!, status: 'error' } },
        localize,
      ).status,
    ).toBe('failed');
    expect(teamScheduleStatus({ ...once, lastRun: undefined }, localize).status).toBe('unverified');
  });

  it('preserves needs-action status and clears it when an execution is in flight', () => {
    const schedule = { ...base, lastRun: { status: 'requires_action' } } as TSchedule;
    expect(teamScheduleStatus(schedule, localize)).toEqual({
      status: 'attention',
      label: 'com_team_schedule_active · com_ui_schedule_needs_approval',
    });
    expect(teamScheduleStatus({ ...schedule, inFlight: [{ conversationId: 'c2' }] }, localize).status).toBe(
      'running',
    );
  });
});
