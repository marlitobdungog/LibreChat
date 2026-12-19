import { ContentTypes } from 'librechat-data-provider';
import { hasPendingApprovalInPart, getAskUserQuestionPart } from '@librechat/chat';
import type { StoredContentPart } from 'librechat-data-provider';

const TECHNICAL = new Set<string>([
  ContentTypes.THINK,
  ContentTypes.TOOL_CALL,
  ContentTypes.AGENT_UPDATE,
  ContentTypes.ACTIVITY_LABEL,
]);

/**
 * The parts a teammate's message shows in the team view. A hidden part becomes `undefined`
 * rather than leaving the array, because every part's position is its identity to the
 * renderer. A question or an approval the teammate is waiting on always stays: the person
 * has to answer it.
 */
export function hideTechnicalParts(
  content: Array<StoredContentPart | undefined>,
): Array<StoredContentPart | undefined> {
  let changed = false;
  const next = content.map((part) => {
    if (part == null || !TECHNICAL.has(part.type)) {
      return part;
    }
    if (getAskUserQuestionPart(part) != null || hasPendingApprovalInPart(part)) {
      return part;
    }
    changed = true;
    return undefined;
  });
  return changed ? next : content;
}
