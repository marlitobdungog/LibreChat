import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useLocalize, useSubmitMessage } from '~/hooks';
import { useTeammate } from './useTeammates';

/** One-tap answers above the composer: the teammate's own conversation starters, else three
 *  plain ones. */
export default function QuickReplies({ disabled }: { disabled?: boolean }) {
  const localize = useLocalize();
  const { agentId } = useParams();
  const { teammate } = useTeammate(agentId);
  const { submitMessage } = useSubmitMessage();
  const replies = useMemo(() => {
    const own = (teammate?.conversation_starters ?? []).filter(Boolean).slice(0, 3);
    return own.length > 0
      ? own
      : [
          localize('com_team_reply_yes'),
          localize('com_team_reply_more'),
          localize('com_team_reply_thanks'),
        ];
  }, [teammate?.conversation_starters, localize]);

  if (disabled) {
    return null;
  }
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-wrap gap-2 px-4 pb-2">
      {replies.map((reply) => (
        <button
          key={reply}
          type="button"
          className="border-border-light hover:bg-surface-hover rounded-full border px-3 py-1 text-sm"
          onClick={() => submitMessage({ text: reply })}
        >
          {reply}
        </button>
      ))}
    </div>
  );
}
