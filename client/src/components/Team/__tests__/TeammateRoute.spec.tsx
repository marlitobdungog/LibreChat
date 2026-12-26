import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import TeammateRoute from '../TeammateRoute';

const mockMainThread = jest.fn();
let mockStartup: { data?: { agentMainThreadEnabled?: boolean }; isLoading: boolean };
let mockTeammates: Array<{ id: string }>;

jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => mockStartup,
  useAgentMainThreadQuery: (agentId: string, enabled: boolean) => mockMainThread(agentId, enabled),
}));
jest.mock('../useTeammates', () => ({
  useTeammates: () => ({ teammates: mockTeammates, isLoading: false }),
  useChatsWithAgent: () => ({
    chats: [{ conversationId: 'latest-chat' }],
    query: { isLoading: false },
  }),
}));
jest.mock('../TeamHome', () => ({ rememberTeammate: jest.fn(), forgetTeammate: jest.fn() }));
jest.mock('../TeamLoading', () => ({ __esModule: true, default: () => <p>{'loading'}</p> }));

const Where = () => {
  const { pathname, search } = useLocation();
  return <p>{`${pathname}${search}`}</p>;
};

const open = (path = '/agents/agent_1') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/agents/:agentId" element={<TeammateRoute />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  mockTeammates = [{ id: 'agent_1' }];
  mockStartup = { data: { agentMainThreadEnabled: true }, isLoading: false };
  mockMainThread.mockReset().mockReturnValue({ isLoading: false });
});

describe('TeammateRoute', () => {
  it('opens the main thread, keeping the panel choice', () => {
    mockMainThread.mockReturnValue({ data: { conversationId: 'main' }, isLoading: false });
    open('/agents/agent_1?panel=chats');
    expect(screen.getByText('/agents/agent_1/c/main?panel=chats')).toBeInTheDocument();
    expect(mockMainThread).toHaveBeenLastCalledWith('agent_1', true);
  });

  it('waits for the main thread rather than flashing the latest chat', () => {
    mockMainThread.mockReturnValue({ isLoading: true });
    open();
    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('waits for the startup config before choosing', () => {
    mockStartup = { isLoading: true };
    open();
    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('falls back to the latest chat when the main thread cannot be opened', () => {
    open();
    expect(screen.getByText('/agents/agent_1/c/latest-chat')).toBeInTheDocument();
  });

  it('opens the latest chat, asking for nothing, when main threads are off', () => {
    mockStartup = { data: {}, isLoading: false };
    /* A disabled query with no data still reports itself as loading. */
    mockMainThread.mockReturnValue({ isLoading: true });
    open();
    expect(screen.getByText('/agents/agent_1/c/latest-chat')).toBeInTheDocument();
    expect(mockMainThread).toHaveBeenLastCalledWith('agent_1', false);
  });

  it('never creates a main thread for an agent the user cannot see', () => {
    mockTeammates = [];
    open();
    expect(mockMainThread).toHaveBeenLastCalledWith('agent_1', false);
    expect(screen.getByText('/agents')).toBeInTheDocument();
  });
});
