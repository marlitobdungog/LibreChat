import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { request } from 'librechat-data-provider';
import { OneTimeSchedules } from '../OneTimeSchedules';

jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { id: 'test-owner' }, isAuthenticated: true }),
  useLocalize: () => (key: string) => key,
}));

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  request: { get: jest.fn(), delete: jest.fn() },
}));

const get = jest.mocked(request.get);
const cancel = jest.mocked(request.delete);
const job = {
  id: 'once-example',
  runAt: '2027-01-01T00:00:00Z',
  state: 'scheduled',
  prompt: 'Read a dummy status',
  destination: 'new_chat',
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OneTimeSchedules>Native automations</OneTimeSchedules>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  get.mockReset();
  cancel.mockReset();
});

test('preserves native automations when the add-on is unavailable', async () => {
  get.mockResolvedValue({ available: false });
  setup();
  await waitFor(() => expect(get).toHaveBeenCalledWith('/api/schedules/one-time'));
  expect(screen.getByText('Native automations')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'com_ui_one_time_title' })).not.toBeInTheDocument();
});

test('shows the persisted job and requires confirmation before cancelling', async () => {
  get.mockResolvedValueOnce({ available: true, agent: 'Test Agent', jobs: [job], next: null });
  get.mockResolvedValue({
    available: true,
    agent: 'Test Agent',
    jobs: [{ ...job, state: 'disabled' }],
    next: null,
  });
  cancel.mockResolvedValue({ id: job.id, state: 'disabled' });
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_ui_one_time_title' }));
  expect(screen.getByText(job.prompt)).toBeInTheDocument();
  expect(screen.getByText(/com_ui_one_time_new_chat/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_one_time_cancel' }));
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_one_time_confirm_cancel' }));
  expect(await screen.findByText(/com_ui_one_time_cancelled/)).toBeInTheDocument();
  expect(cancel).toHaveBeenCalledWith('/api/schedules/one-time/once-example');
  expect(screen.queryByRole('button', { name: 'com_ui_one_time_cancel' })).not.toBeInTheDocument();
});
