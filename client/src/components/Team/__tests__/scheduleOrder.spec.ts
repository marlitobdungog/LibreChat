import type { TSchedule } from 'librechat-data-provider';
import { orderTeamSchedules } from '../scheduleOrder';

const base: TSchedule = {
  id: 'base',
  user: 'user-1',
  name: 'Schedule',
  prompt: 'Run task',
  agent_id: 'agent-1',
  cadence: { frequency: 'once', date: '2030-01-01', hour: 9, minute: 0 },
  timezone: 'UTC',
  target: 'new',
  enabled: true,
  configRevision: 1,
  runCount: 0,
  failureCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('orderTeamSchedules', () => {
  it('puts active dated runs first by timestamp, then active undated or stale, and paused last', () => {
    const make = (id: string, enabled: boolean, nextRunAt?: string) =>
      ({ ...base, id, enabled, nextRunAt }) as TSchedule;
    const items = [
      make('paused', false, '2030-01-01T10:00:00Z'),
      make('later', true, '2030-01-03T10:00:00Z'),
      make('undated', true),
      make('soon', true, '2030-01-02T10:00:00Z'),
      make('stale', true, '2020-01-01T00:00:00Z'),
    ];
    expect(orderTeamSchedules(items, Date.parse('2030-01-01T00:00:00Z')).map(({ id }) => id)).toEqual([
      'soon',
      'later',
      'stale',
      'undated',
      'paused',
    ]);
    expect(orderTeamSchedules(items, Date.parse('2030-01-01T00:00:00Z'))[0].enabled).toBe(true);
    expect(orderTeamSchedules(items, Date.parse('2030-01-01T00:00:00Z')).at(-1)?.enabled).toBe(false);
  });
});
