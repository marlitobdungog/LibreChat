import { fireEvent, render, screen } from '@testing-library/react';
import type { TSchedule } from 'librechat-data-provider';
import { ScheduleList } from '../ScheduleList';

jest.mock('~/hooks', () => ({
  useClockFormat: () => true,
  useLocalize: () => (key: string) =>
    ({
      com_ui_schedule_paused: 'Paused',
      com_team_schedule_paused: 'Paused',
      com_ui_schedule_once: 'Once',
    })[key] ?? key,
}));

const schedule: TSchedule = {
  id: 'schedule-1',
  user: 'user-1',
  name: 'Morning check-in',
  prompt: 'Summarize updates',
  agent_id: 'agent-1',
  cadence: { frequency: 'once', date: '2030-01-01', hour: 9, minute: 0 },
  timezone: 'UTC',
  target: 'new',
  enabled: false,
  configRevision: 1,
  runCount: 0,
  failureCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('Agents profile ScheduleList', () => {
  it('shows a decorative pause icon and accessible Paused status, then removes both on resume', () => {
    const { rerender } = render(<ScheduleList schedules={[schedule]} onOpen={jest.fn()} />);
    const pausedRow = screen.getByRole('button', { name: /Morning check-in.*Paused/ });
    expect(pausedRow.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(pausedRow).toHaveTextContent('Paused');

    rerender(<ScheduleList schedules={[{ ...schedule, enabled: true }]} onOpen={jest.fn()} />);
    const activeRow = screen.getByRole('button', { name: /Morning check-in/ });
    expect(activeRow.querySelector('svg')).not.toHaveClass('size-5');
    expect(activeRow).not.toHaveTextContent('Paused');
  });
});
