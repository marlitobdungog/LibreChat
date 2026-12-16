import type { ReactElement } from 'react';
import type { TMessage } from 'librechat-data-provider';
import type { ThreadMessageProps } from '../../../react/messages/types';
import { ArtifactRevisionsContext } from '../../../react/message';
import MessageContent from '../MessageContent';
import Message from '../Message';

/**
 * One-time scheduler prompts are host-authored turns, not user chat bubbles.
 * Keep the prompt and its descendants in the message tree for model context and
 * future replies, but skip the visible row. The server's trigger (not the text
 * alone) distinguishes these from manually typed messages.
 */
function isOneTimeScheduleInstruction(message: TMessage): boolean {
  if (message.isCreatedByUser !== true || message.isUserSubmitted === true) {
    return false;
  }
  const trigger = message.trigger;
  if (trigger?.event.type === 'bruno.schedule.due' && trigger.subject?.kind === 'key') {
    return true;
  }
  return (
    trigger?.event.type === 'schedule.occurrence' &&
    trigger.subject?.kind === 'schedule' &&
    message.text.startsWith(
      'Perform this one-time scheduled check. Do not use scheduling tools.\n\n',
    )
  );
}

/** One visible message row of the thread: structured content or plain text. */
export default function ThreadMessage(props: ThreadMessageProps): ReactElement | null {
  const { message } = props;
  if (isOneTimeScheduleInstruction(message)) {
    return null;
  }
  let Component = Message;
  if (message.content) {
    Component = MessageContent;
  }
  return (
    <ArtifactRevisionsContext.Provider value={message.artifactRevisions}>
      <Component {...props} />
    </ArtifactRevisionsContext.Provider>
  );
}
