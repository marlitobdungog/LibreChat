import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import ProposalCards from '../ProposalCards';

const mockMutate = jest.fn();
let mockProposals: unknown[] = [];

jest.mock('~/data-provider', () => ({
  useRunnerProposals: () => ({ data: mockProposals }),
  useDecideRunnerProposal: () => ({ mutate: mockMutate, isLoading: false, isError: false }),
}));
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, vars?: Record<string, string>) =>
    vars ? `${key}:${Object.values(vars).join(',')}` : key,
}));

const append = {
  runId: 'run1',
  index: 0,
  runnerId: 'r1',
  runnerName: 'Skill reflection',
  startedAt: '2026-12-23T00:00:00Z',
  proposal: {
    skill: 'tasks',
    op: 'append',
    reason: 'you corrected the order',
    text: 'Check first.',
  },
};
const patch = {
  ...append,
  index: 1,
  proposal: {
    skill: 'tasks',
    op: 'patch',
    reason: 'order',
    before: 'Create the card',
    after: 'Check Kaneo first',
  },
};

describe('ProposalCards', () => {
  beforeEach(() => {
    mockMutate.mockClear();
    mockProposals = [append, patch];
  });

  it('renders nothing for a new chat or when there is nothing to decide', () => {
    mockProposals = [];
    const { container, rerender } = render(<ProposalCards conversationId="c1" />);
    expect(container).toBeEmptyDOMElement();
    mockProposals = [append];
    rerender(<ProposalCards conversationId="new" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the reason with removed and added lines', () => {
    render(<ProposalCards conversationId="c1" />);
    expect(screen.getAllByText(/you corrected the order|order/).length).toBeGreaterThan(0);
    expect(screen.getByText('Create the card')).toBeInTheDocument();
    expect(screen.getByText('Check Kaneo first')).toBeInTheDocument();
  });

  it('approve applies the proposal as written', () => {
    render(<ProposalCards conversationId="c1" />);
    fireEvent.click(screen.getAllByText('com_ui_approve')[0]);
    expect(mockMutate).toHaveBeenCalledWith({
      runId: 'run1',
      index: 0,
      decision: 'apply',
      edit: undefined,
    });
  });

  it('reject sends a reject and changes nothing else', () => {
    render(<ProposalCards conversationId="c1" />);
    fireEvent.click(screen.getAllByText('com_ui_reject')[1]);
    expect(mockMutate).toHaveBeenCalledWith({
      runId: 'run1',
      index: 1,
      decision: 'reject',
      edit: undefined,
    });
  });

  it("edit applies the user's version", () => {
    render(<ProposalCards conversationId="c1" />);
    fireEvent.click(screen.getAllByText('com_ui_edit')[0]);
    fireEvent.change(screen.getByLabelText('com_ui_runners_edit_text'), {
      target: { value: 'Keep it short.' },
    });
    fireEvent.click(screen.getByText('com_ui_save'));
    expect(mockMutate).toHaveBeenCalledWith({
      runId: 'run1',
      index: 0,
      decision: 'apply',
      edit: { text: 'Keep it short.' },
    });
  });

  it('a patch edit sends the replacement as `after`', () => {
    render(<ProposalCards conversationId="c1" />);
    fireEvent.click(screen.getAllByText('com_ui_edit')[1]);
    fireEvent.change(screen.getByLabelText('com_ui_runners_edit_text'), {
      target: { value: 'Mine' },
    });
    fireEvent.click(screen.getByText('com_ui_save'));
    expect(mockMutate).toHaveBeenCalledWith(
      expect.objectContaining({ index: 1, edit: { after: 'Mine' } }),
    );
  });
});
