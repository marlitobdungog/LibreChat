import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { useQuery } from '@tanstack/react-query';
import { OneTimeSchedules } from './OneTimeSchedules';

function mockUseLocalize() {
  return (key: string) => key;
}
function mockAlert({ children }: { children: React.ReactNode }) {
  return React.createElement('div', null, children);
}
function mockButton({ children, size: _size, variant: _variant, ...props }: any) {
  return React.createElement('button', props, children);
}

jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { id: 'owner' }, isAuthenticated: true }),
  useLocalize: mockUseLocalize,
}));
jest.mock('@librechat/client', () => {
  return {
    Alert: mockAlert,
    Button: mockButton,
  };
});

const query = useQuery as jest.Mock;

function showJob(reason?: string | null) {
  query.mockReturnValue({
    data: {
      available: true,
      agent: 'Test agent',
      jobs: [
        {
          id: 'once-test',
          runAt: '2027-01-01T00:00:00.000Z',
          state: 'unverified',
          prompt: 'Check a dummy status',
          destination: 'current_chat',
          ...(reason !== undefined ? { reason } : {}),
        },
      ],
      next: null,
    },
    isError: false,
    isLoading: false,
    refetch: jest.fn(),
  });
  render(
    <OneTimeSchedules>
      <div />
    </OneTimeSchedules>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_one_time_title' }));
}

describe('OneTimeSchedules diagnostics', () => {
  beforeEach(() => query.mockReset());

  it('shows a localized safe reason to the schedule owner', () => {
    showJob('submission_unconfirmed');
    expect(screen.getByRole('status')).toHaveTextContent(
      'com_ui_one_time_reason_submission_unconfirmed',
    );
    expect(screen.queryByText('submission_unconfirmed')).not.toBeInTheDocument();
  });

  it('keeps legacy rows without a reason readable', () => {
    showJob();
    expect(screen.getByText('Check a dummy status')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('maps unexpected reason text to the generic reason without rendering it', () => {
    showJob('secret-bearing internal exception text');
    expect(screen.getByRole('status')).toHaveTextContent('com_ui_one_time_reason_unknown');
    expect(screen.queryByText('secret-bearing internal exception text')).not.toBeInTheDocument();
  });
});
