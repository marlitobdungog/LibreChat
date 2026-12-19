import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QueryKeys } from 'librechat-data-provider';
import type { TMessage } from 'librechat-data-provider';

/**
 * The messages of the open chat, read from the cache the chat itself fills. It never fetches:
 * the chat view owns that request, and a second observer here would only repeat it.
 */
export default function useTeamMessages(conversationId?: string): TMessage[] {
  const { data } = useQuery<TMessage[]>(
    [QueryKeys.messages, conversationId],
    () => Promise.resolve([] as TMessage[]),
    { enabled: false },
  );
  return useMemo(
    () =>
      [...(data ?? [])].sort(
        (a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime(),
      ),
    [data],
  );
}

const dayKey = (value?: string) => {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

/** The divider each message that starts a new day carries, by message id. */
export function buildDayLabels(
  messages: TMessage[],
  labelFor: (value: string) => string,
): Map<string, string> {
  const labels = new Map<string, string>();
  let previous = '';
  for (const message of messages) {
    const key = dayKey(message.createdAt);
    if (key && key !== previous && message.createdAt) {
      labels.set(message.messageId, labelFor(message.createdAt));
    }
    previous = key || previous;
  }
  return labels;
}
