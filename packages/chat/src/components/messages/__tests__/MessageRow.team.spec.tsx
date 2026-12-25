/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import type { TMessage } from 'librechat-data-provider';
import { createMessagesHost } from '../../../__fixtures__/messagesHost';
import { MessagesHostProvider } from '../../../react/messages/host';
import { TeamMessageLayoutContext } from '../../../react/messages/teamLayout';
import { initEnglish } from '../../../__fixtures__/i18n';
import MessageRow from '../MessageRow';

beforeAll(initEnglish);

const host = createMessagesHost({});
const layout = {
  userLabel: 'You',
  renderAvatar: (label: string, isUser: boolean) => (
    <span data-testid="team-avatar">{isUser ? 'reader' : label}</span>
  ),
  dayLabel: () => null,
};

const renderTeamRow = (props: {
  message: Partial<TMessage>;
  label: string;
  showAuthor?: boolean;
}) =>
  render(
    <MessagesHostProvider host={host}>
      <TeamMessageLayoutContext.Provider value={layout}>
        <MessageRow
          id="m1"
          message={{ messageId: 'm1', text: 'Hello', ...props.message } as TMessage}
          label={props.label}
          icon={<span data-testid="author-icon" />}
          footer={null}
          headerPrefix=""
          isCreatedByUser={props.message.isCreatedByUser === true}
          showAuthor={props.showAuthor}
          timestamp="2026-12-23T09:00:00Z"
        >
          <p>Hello</p>
        </MessageRow>
      </TeamMessageLayoutContext.Provider>
    </MessagesHostProvider>,
  );

describe('MessageRow in the team layout', () => {
  it('right-aligns the reader\'s own turn in a bubble, signed "You"', () => {
    renderTeamRow({ message: { isCreatedByUser: true, isUserSubmitted: true }, label: 'You' });
    expect(screen.getByRole('group')).toHaveClass('flex-row-reverse');
    expect(screen.getByRole('group')).toHaveAttribute('data-team-message', 'user');
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByTestId('message-body')).toHaveClass('bg-surface-user-message');
  });

  it('does not sign an automation-started turn "You"', () => {
    renderTeamRow({
      message: {
        isCreatedByUser: true,
        isUserSubmitted: false,
        trigger: {
          event: { type: 'schedule.fired', occurredAt: '2026-12-23T09:00:00Z' },
          subject: { kind: 'schedule', id: 's1' },
        },
      } as Partial<TMessage>,
      label: 'You',
    });
    expect(screen.queryByText('You')).not.toBeInTheDocument();
    expect(screen.queryByTestId('team-avatar')).not.toBeInTheDocument();
    expect(screen.getByTestId('message-body')).toHaveClass('bg-surface-user-message');
  });

  it('draws a delegated brief as its author, on the agent side', () => {
    renderTeamRow({ message: { isCreatedByUser: true }, label: 'Bruno', showAuthor: true });
    expect(screen.getByText('Bruno')).toBeInTheDocument();
    expect(screen.queryByText('You')).not.toBeInTheDocument();
    expect(screen.getByTestId('author-icon')).toBeInTheDocument();
    expect(screen.getByRole('group')).not.toHaveClass('flex-row-reverse');
    expect(screen.getByRole('group')).toHaveAttribute('data-team-message', 'agent');
  });
});
