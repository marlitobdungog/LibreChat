import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { ContentTypes } from 'librechat-data-provider';
import type { TMessage } from 'librechat-data-provider';
import { useTeammateStatuses } from './useTeammateStatus';
import { useLocalize, useSubmitMessage } from '~/hooks';
import useTeamMessages from './useTeamMessages';
import { useTeammate } from './useTeammates';
import AskCard from './AskCard';

const textOf = (message?: TMessage): string => {
  if (!message) {
    return '';
  }
  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (part?.type !== ContentTypes.TEXT) {
          return '';
        }
        return typeof part.text === 'string' ? part.text : (part.text?.value ?? '');
      })
      .join(' ')
      .trim();
  }
  return (message.text ?? '').trim();
};

/**
 * What sits between the messages and the composer in a team chat: a teammate's request to sign
 * in again, when it has one, and one-tap answers. When the last message is a question the
 * answers are "Yes, go ahead" and "Not now"; otherwise the teammate's own conversation starters,
 * else "Tell me more" and "Thanks" once there is a message to answer.
 */
export default function QuickReplies({ disabled }: { disabled?: boolean }) {
  const localize = useLocalize();
  const { agentId, conversationId } = useParams();
  const { teammate } = useTeammate(agentId);
  const statuses = useTeammateStatuses(teammate ? [teammate] : []);
  const status = agentId ? statuses[agentId] : undefined;
  const messages = useTeamMessages(conversationId);
  const { submitMessage } = useSubmitMessage();
  const last = messages[messages.length - 1];
  const asked = last != null && last.isCreatedByUser !== true && textOf(last).endsWith('?');
  const replies = useMemo(() => {
    if (asked) {
      return [localize('com_team_reply_yes'), localize('com_team_reply_not_now')];
    }
    const own = (teammate?.conversation_starters ?? []).filter(Boolean).slice(0, 3);
    if (own.length > 0 || !last) {
      return own;
    }
    return [localize('com_team_reply_more'), localize('com_team_reply_thanks')];
  }, [asked, last, teammate?.conversation_starters, localize]);

  return (
    <>
      {teammate && status?.state === 'needs_help' && (
        <AskCard
          agentId={teammate.id}
          name={teammate.name ?? teammate.id}
          src={teammate.avatar?.filepath}
          servers={status.servers}
        />
      )}
      {!disabled && replies.length > 0 && (
        <div className="mx-auto flex w-full flex-wrap gap-2 px-2 pb-2 md:max-w-3xl md:pl-14.5 xl:max-w-4xl">
          {replies.map((reply, index) => (
            <button
              key={reply}
              type="button"
              className={`h-10 rounded-full px-4 text-sm ${
                index === 0
                  ? 'team-accent-outline font-semibold'
                  : 'border-border-medium text-text-primary hover:bg-surface-hover border'
              }`}
              onClick={() => submitMessage({ text: reply })}
            >
              {reply}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
