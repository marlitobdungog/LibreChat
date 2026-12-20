import { memo } from 'react';
import { Part as ChatPart, extendPartRenderers, partRenderers } from '@librechat/chat/components';
import type { StoredContentPart, TAttachment } from 'librechat-data-provider';
import type { PartRenderers } from '@librechat/chat/components';
/** Registers the key dialog and recovery actions an error part draws through the host. */
import '~/components/Messages/Content/Error/register';
import useAskAnswerMode from '~/hooks/Input/useAskAnswerMode';
import { useChatApprovalHost } from './ApprovalContext';
import { setAppApprovalHooks } from './Parts/slots';
import Proposal from '~/components/Automations/Proposal';
import './toolCallSlots';

/** A paused question or tool call resumes through the chat's approval host, and a question can
 *  move into this app's composer. */
setAppApprovalHooks({
  useApprovalResumeHost: useChatApprovalHost,
  useAskAnswerMode,
});

/** The chat package's renderers: this app draws every part with them. */
export const renderers: PartRenderers = extendPartRenderers({
  tools: {
    propose_automation: (props) => {
      const id = /^Pending user review\. Nothing saved\. Proposal ([a-f0-9-]{36})$/.exec(
        props.toolCall.output ?? '',
      )?.[1];
      return id ? <Proposal id={id} /> : partRenderers().defaultTool(props);
    },
  },
});

type PartProps = {
  part?: StoredContentPart;
  isLast?: boolean;
  isSubmitting: boolean;
  showCursor: boolean;
  isCreatedByUser: boolean;
  attachments?: TAttachment[];
  hideAttachments?: boolean;
  onToolExpand?: () => void;
};

/** One content part, drawn with the chat package's renderers. */
const Part = memo(function Part(props: PartProps) {
  return <ChatPart {...props} renderers={renderers} />;
});
Part.displayName = 'Part';

export default Part;
