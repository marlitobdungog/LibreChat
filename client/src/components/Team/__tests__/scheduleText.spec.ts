import { nextRunText, scheduleSubtitle, teamCadenceText } from '../scheduleText';

const localize = ((key: string, vars?: Record<string, string>) =>
  `${key}${vars ? JSON.stringify(vars) : ''}`) as never;
const clock = { locale: 'en-US', hour12: true };

describe('team schedule text', () => {
  it('describes each cadence in a short line', () => {
    expect(teamCadenceText({ frequency: 'daily', hour: 7, minute: 58 }, localize, clock)).toContain(
      'com_team_cadence_daily',
    );
    expect(
      teamCadenceText(
        { frequency: 'weekly', hour: 18, minute: 0, daysOfWeek: [0] },
        localize,
        clock,
      ),
    ).toContain('"days":"Sunday"');
    expect(teamCadenceText({ frequency: 'hourly', hour: 0, minute: 8 }, localize, clock)).toContain(
      '"minute":"08"',
    );
  });

  it('says today, tomorrow or the date for the next run', () => {
    const now = new Date(2026, 11, 19, 12, 0);
    expect(
      nextRunText(new Date(2026, 11, 19, 21, 8).toISOString(), localize, clock, now),
    ).toContain('com_team_next_today');
    expect(
      nextRunText(new Date(2026, 11, 20, 7, 58).toISOString(), localize, clock, now),
    ).toContain('com_team_next_tomorrow');
    expect(
      nextRunText(new Date(2026, 11, 25, 15, 42).toISOString(), localize, clock, now),
    ).toContain('"date":"Dec 25"');
    expect(nextRunText(undefined, localize, clock, now)).toBeNull();
  });

  it('shows Paused instead of a next run when the schedule is off', () => {
    expect(scheduleSubtitle('Daily', 'x', false, localize)).toContain('com_ui_schedule_paused');
    expect(scheduleSubtitle('Daily', null, true, localize)).toBe('Daily');
  });
});
