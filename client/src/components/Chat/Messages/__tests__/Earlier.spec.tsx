import '@testing-library/jest-dom';
import { ChatSurfaceProvider } from '@librechat/chat/react';
import { QueryKeys, dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TMessage } from 'librechat-data-provider';
import type { ComponentProps } from 'react';
import renderEarlier from '../Earlier';

jest.mock('librechat-data-provider', () => {
  const actual = jest.requireActual('librechat-data-provider');
  return { ...actual, dataService: { ...actual.dataService, getMessagesByConvoId: jest.fn() } };
});

const getMessages = jest.mocked(dataService.getMessagesByConvoId);
const messages = [
  { messageId: 'm6', conversationId: 'c', parentMessageId: 'm5', hasEarlier: true },
  { messageId: 'm7', conversationId: 'c', parentMessageId: 'm6' },
] as TMessage[];

const surface = { maximizeChatSpace: false } as ComponentProps<typeof ChatSurfaceProvider>['value'];

function setup({ isSubmitting = false, rows = messages } = {}) {
  const queryClient = new QueryClient();
  queryClient.setQueryData([QueryKeys.messages, 'c'], rows);
  const scroller = document.createElement('div');
  render(
    <QueryClientProvider client={queryClient}>
      <ChatSurfaceProvider value={surface}>
        {renderEarlier({
          conversationId: 'c',
          firstId: rows[0].messageId,
          earlierThan: rows.find((row) => row.hasEarlier)?.messageId,
          isSubmitting,
          scrollableRef: { current: scroller },
          onInsertAbove: jest.fn(),
        })}
      </ChatSurfaceProvider>
    </QueryClientProvider>,
  );
  const scrollTo = (top: number) =>
    act(() => {
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    });
  return { scrollTo };
}

describe('the start of a long conversation', () => {
  beforeEach(() => {
    getMessages.mockReset();
    getMessages.mockResolvedValue([]);
  });

  it('loads the page before as the reader scrolls up to it, once', async () => {
    const { scrollTo } = setup();
    scrollTo(5000);
    expect(getMessages).not.toHaveBeenCalled();
    scrollTo(3000);
    expect(getMessages).not.toHaveBeenCalled();
    getMessages.mockReturnValue(new Promise(() => undefined));
    scrollTo(500);
    await waitFor(() => expect(screen.getByRole('button')).toBeDisabled());
    scrollTo(300);
    expect(getMessages).toHaveBeenCalledTimes(1);
  });

  it('waits while a reply is being written', () => {
    const { scrollTo } = setup({ isSubmitting: true });
    scrollTo(5000);
    scrollTo(100);
    expect(getMessages).not.toHaveBeenCalled();
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('offers a retry after a failed load instead of asking again on every scroll', async () => {
    getMessages.mockRejectedValue(new Error('offline'));
    const { scrollTo } = setup();
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    scrollTo(5000);
    scrollTo(100);
    expect(getMessages).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(2));
  });

  it('shows nothing when the conversation starts here', () => {
    setup({ rows: messages.slice(1) });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
