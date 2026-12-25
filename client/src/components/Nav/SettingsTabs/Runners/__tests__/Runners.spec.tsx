import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import Runners from '../Runners';

const mockUpdate = jest.fn();
const mockCreate = jest.fn();
const mockUpgrade = jest.fn();
const mockUndo = jest.fn();
let mockRunners: unknown;

const runner = (over: object = {}) => ({
  id: 'r1',
  name: 'Skill reflection',
  enabled: true,
  templateId: 'skill-reflection',
  templateVersion: '1.0',
  templateUpdate: { available: false },
  trigger: { type: 'event', event: 'conversation.idle' },
  prompt: 'Review the chat',
  variables: {},
  tools: ['skills_read', 'skills_search'],
  model: 'claude-haiku-5-5',
  output: { kind: 'proposals', schema: 'skill-changes-v1', approval: 'card' },
  limits: { maxCostUsd: 0.05, timeoutMs: 120000, maxChangesPerRun: 3 },
  ...over,
});

jest.mock('~/data-provider', () => ({
  useRunnersQuery: () => ({ data: mockRunners, isLoading: false }),
  useUpdateRunner: () => ({ mutate: mockUpdate, isError: false }),
  useUpdateRunnerTemplate: () => ({ mutate: mockUpgrade, isLoading: false }),
  useCreateRunnerFromTemplate: () => ({ mutate: mockCreate, isLoading: false, isError: false }),
  useUndoRunnerChangeAndRefresh: () => ({ mutate: mockUndo, isLoading: false }),
  useRunnerChangesQuery: () => ({
    data: [
      { id: 'c1', skillName: 'tasks', reason: 'order', runId: 'x', op: 'append', appliedAt: '' },
    ],
  }),
  useRunnerTemplatesQuery: () => ({
    data: [
      {
        id: 'skill-reflection',
        version: '1.0',
        name: 'Skill reflection',
        description: 'd',
        tools: [],
        triggers: [
          { type: 'event', event: 'conversation.idle' },
          { type: 'event', event: 'conversation.tool_recovered' },
        ],
      },
    ],
  }),
}));
jest.mock('~/hooks/Agents/useAgentsMap', () => ({
  __esModule: true,
  default: () => ({ agent_1: { id: 'agent_1', name: 'Bruno' } }),
}));
jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ isAuthenticated: true }),
  useLocalize: () => (key: string, vars?: Record<string, string>) =>
    vars ? `${key}:${Object.values(vars).join(',')}` : key,
}));

describe('Runners settings', () => {
  beforeEach(() => {
    [mockUpdate, mockCreate, mockUpgrade, mockUndo].forEach((m) => m.mockClear());
    mockRunners = [runner()];
  });

  it('renders nothing when the server has Runners off', () => {
    mockRunners = null;
    const { container } = render(<Runners />);
    expect(container).toBeEmptyDOMElement();
  });

  it('switches a Runner on or off', () => {
    render(<Runners />);
    fireEvent.click(screen.getByRole('switch'));
    expect(mockUpdate).toHaveBeenCalledWith({ id: 'r1', patch: { enabled: false } });
  });

  it('starts a Runner from a template chip', () => {
    render(<Runners />);
    fireEvent.click(
      screen
        .getAllByText('Skill reflection')
        .find((el) => el.tagName === 'BUTTON' && el.title === 'd')!,
    );
    expect(mockCreate).toHaveBeenCalledWith({ templateId: 'skill-reflection' }, expect.any(Object));
  });

  it('picks another of the template triggers, the agent, and the changes mode', () => {
    render(<Runners />);
    fireEvent.click(screen.getByText('com_ui_runners_trigger_recovery'));
    expect(mockUpdate).toHaveBeenCalledWith({ id: 'r1', patch: { triggerIndex: 1 } });
    fireEvent.change(screen.getByLabelText('com_ui_runners_agent'), {
      target: { value: 'agent_1' },
    });
    expect(mockUpdate).toHaveBeenCalledWith({ id: 'r1', patch: { agent_id: 'agent_1' } });
    fireEvent.change(screen.getByLabelText('com_ui_runners_changes'), {
      target: { value: 'auto-with-undo' },
    });
    expect(mockUpdate).toHaveBeenCalledWith({ id: 'r1', patch: { approval: 'auto-with-undo' } });
  });

  it('offers a template update only when one exists, and applies it on request', () => {
    render(<Runners />);
    expect(screen.queryByText(/com_ui_runners_update/)).toBeNull();
    mockRunners = [runner({ templateUpdate: { available: true, latestVersion: '1.1' } })];
    render(<Runners />);
    fireEvent.click(screen.getByText('com_ui_runners_update:1.1'));
    expect(mockUpgrade).toHaveBeenCalledWith('r1');
  });

  it('lists applied changes with undo', () => {
    render(<Runners />);
    fireEvent.click(screen.getByText('com_ui_undo'));
    expect(mockUndo).toHaveBeenCalledWith('c1');
  });
});
