import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { EarlierMessages } from '@librechat/chat/components';
import type { MessagesEarlierProps } from '@librechat/chat/components';
import type { NamedExoticComponent, ReactElement } from 'react';
import { useLoadEarlierMessages } from '~/data-provider';

/** How close to the top of the loaded messages a reader scrolling up gets the page before them. */
const LOAD_AHEAD_PX = 800;

/** A message on the reader's screen, and where it sat before the older ones went in above it. */
type Place = { messageId: string; top: number; height: number };

/**
 * The start of a long conversation's loaded messages: reads the page before them as the reader
 * scrolls up to it, or when they press the button, and keeps what they are reading in place. It
 * waits while a reply is being written, because the reply is saved over the list it started from.
 */
function EarlierPage({
  conversationId,
  firstId,
  earlierThan,
  isSubmitting,
  scrollableRef,
  onInsertAbove,
}: MessagesEarlierProps): ReactElement {
  const place = useRef<Place>();

  const holdPlace = useCallback(() => {
    const container = scrollableRef.current;
    if (!container) {
      return;
    }
    const edge = container.getBoundingClientRect().top;
    const reading = [...container.querySelectorAll('.message-render')].find(
      (row) => row.getBoundingClientRect().bottom > edge,
    );
    place.current = reading && {
      messageId: reading.id,
      top: reading.getBoundingClientRect().top,
      height: container.scrollHeight,
    };
  }, [scrollableRef]);

  const { mutate, isLoading, isError } = useLoadEarlierMessages(conversationId, holdPlace);
  const load = useCallback(() => mutate(), [mutate]);
  const idle = earlierThan != null && !isLoading && !isError && !isSubmitting;

  /**
   * The new rows land above the reader. A browser with scroll anchoring has already allowed for
   * them, except at the very top; the row is put back only where it is not where it sat. Again
   * once the commit has finished, since a row can settle to another height as it mounts.
   */
  useLayoutEffect(() => {
    const held = place.current;
    const container = scrollableRef.current;
    place.current = undefined;
    if (!held || !container) {
      return;
    }
    onInsertAbove(container.scrollHeight - held.height);
    const putBack = () => {
      const row = document.getElementById(held.messageId);
      if (!row || !container.contains(row)) {
        return;
      }
      const drift = row.getBoundingClientRect().top - held.top;
      if (Math.abs(drift) >= 1) {
        container.scrollTop += drift;
      }
    };
    putBack();
    queueMicrotask(putBack);
  }, [firstId, scrollableRef, onInsertAbove]);

  /** Only a scroll upwards loads: opening a chat scrolls it down to its end past this point. */
  useEffect(() => {
    const container = scrollableRef.current;
    if (!container || !idle) {
      return;
    }
    let previous = container.scrollTop;
    const onScroll = () => {
      const top = container.scrollTop;
      const goingUp = top < previous;
      previous = top;
      if (goingUp && top < LOAD_AHEAD_PX) {
        load();
      }
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [idle, load, scrollableRef]);

  return (
    <EarlierMessages
      disabled={isSubmitting}
      followed={{
        hasEarlier: earlierThan != null,
        isLoadingEarlier: isLoading,
        isEarlierError: isError,
        loadEarlier: load,
      }}
    />
  );
}

const MemoizedEarlierPage: NamedExoticComponent<MessagesEarlierProps> = memo(EarlierPage);

/** Keyed so a failed or running load stays with the conversation it was for. */
export default function renderEarlier(props: MessagesEarlierProps): ReactElement {
  return <MemoizedEarlierPage key={props.conversationId} {...props} />;
}
