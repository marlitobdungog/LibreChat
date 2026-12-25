import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { request } from 'librechat-data-provider';
import Proposal from '../Proposal';

jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { id: 'owner' }, isAuthenticated: true }),
  useLocalize: () => (key: string, values?: { time: string }) => key + (values?.time ?? ''),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  apiBaseUrl: () => '',
  request: { get: jest.fn(), post: jest.fn() },
}));

const get = jest.mocked(request.get);
const post = jest.mocked(request.post);
const path = '/api/schedules/proposals/draft';
const payload = {
  prompt: 'Check release notes',
  targetConversationId: 'original-chat-id',
  agent_id: 'agent_demo',
  timezone: 'Asia/Manila',
  cadence: { frequency: 'once', date: '2099-04-01', hour: 9, minute: 5 },
};
function draft() {
  return { token: 'owner-token', next: Date.now() + 60000, expires: Date.now() + 30000, payload };
}
function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Proposal id="draft" />
    </QueryClientProvider>,
  );
}
const approve = () => screen.findByRole('button', { name: 'com_ui_proposal_approve' });
beforeEach(() => {
  get.mockReset().mockResolvedValue(draft());
  post.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
});

it('loads the server review inline and sends only the decision and token once', async () => {
  let finish!: () => void;
  post.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ enabled: true, nextRunAt: '2099-04-01T01:05:00Z' });
      }),
  );
  mount();
  expect(screen.queryByRole('button')).toBeNull();
  const button = await approve();
  expect(get).toHaveBeenCalledWith(path, expect.anything());
  expect(screen.getByText('com_ui_proposal_review')).toBeVisible();
  expect(screen.getByText(payload.prompt)).not.toBeVisible();
  expect(screen.getByText(/original-chat-id/)).not.toBeVisible();
  fireEvent.click(screen.getByText('com_ui_details'));
  expect(screen.getByText(payload.prompt)).toBeVisible();
  expect(screen.getByText(/2099-04-01 09:05 · Asia\/Manila/)).toBeVisible();
  expect(screen.getByText(/original-chat-id/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(screen.getByText('com_ui_saving')).toBeDisabled();
  expect(screen.getByText('com_ui_proposal_decline')).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(path, { decision: 'approve', token: 'owner-token' });
  finish();
  expect(await screen.findByText('com_ui_proposal_active')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
});
it('shows recurring timing and new-chat destination before declining', async () => {
  get.mockResolvedValue({
    ...draft(),
    payload: {
      ...payload,
      targetConversationId: undefined,
      cadence: { frequency: 'daily', hour: 8, minute: 30 },
    },
  });
  post.mockResolvedValue({ declined: true });
  mount();
  await approve();
  fireEvent.click(screen.getByText('com_ui_details'));
  expect(screen.getByText(/com_ui_schedule_runs_daily08:30 · Asia\/Manila/)).toBeVisible();
  expect(screen.getByText('com_ui_one_time_new_chat')).toBeVisible();
  fireEvent.click(screen.getByText('com_ui_proposal_decline'));
  expect(await screen.findByText('com_ui_proposal_declined')).toBeVisible();
  expect(post).toHaveBeenCalledWith(path, { decision: 'decline', token: 'owner-token' });
  expect(screen.queryByRole('button')).toBeNull();
});
it('retires an open review at the server deadline without posting', async () => {
  jest.useFakeTimers();
  get.mockResolvedValue(draft());
  mount();
  await approve();
  act(() => {
    jest.advanceTimersByTime(31000);
  });
  expect(screen.getByText('com_ui_proposal_unavailable')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it('keeps decisions unavailable on review failure', async () => {
  get.mockRejectedValue(new Error());
  mount();
  expect(await screen.findByText('com_ui_proposal_load_error')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it.each([
  [
    { isAxiosError: true, response: { status: 410, data: { code: 'proposal_unavailable' } } },
    'com_ui_proposal_unavailable',
  ],
  [new Error(), 'com_ui_proposal_failed'],
] as const)('locks the decision after a rejected POST (%s)', async (error, message) => {
  post.mockRejectedValue(error);
  mount();
  fireEvent.click(await approve());
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});
