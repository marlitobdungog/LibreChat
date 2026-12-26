import { logger } from '@librechat/data-schemas';
import { Constants } from 'librechat-data-provider';
import type { AppConfigUserLike } from '~/app/service';
import type { ToolCallPreviewDeps } from './previews';
import { getAppConfigOptionsFromUser } from '~/app/service';

/** Messages of the visible conversation in one page: several screens, without the whole history. */
export const MESSAGE_WINDOW_SIZE = 60;

/** The light fields the page is chosen from; no content is read for them. */
export const MESSAGE_LINK_SELECT = 'messageId parentMessageId isCreatedByUser createdAt';

export interface MessageLink {
  messageId: string;
  parentMessageId?: string | null;
  isCreatedByUser?: boolean;
}

export interface MessageWindowRequest {
  /** Messages of the visible conversation to go back by. */
  size: number;
  /** The first message a client already shows: the page reaches at least as far back. */
  from?: string;
  /** Reads only what a page further back adds to the one that starts at this message. */
  before?: string;
}

export interface MessageWindow {
  messageIds: string[];
  /** The page's first message, when the conversation has messages before it. */
  firstMessageId?: string;
}

/** Links by parent and by id, in the order given; a message whose parent is gone is a root. */
function indexLinks(links: MessageLink[]) {
  const byId = new Map(links.map((link) => [link.messageId, link]));
  const children = new Map<string, MessageLink[]>();
  const roots: MessageLink[] = [];
  const parentOf = (link: MessageLink): MessageLink | undefined => {
    const id = link.parentMessageId;
    return id == null || id === Constants.NO_PARENT || id === link.messageId
      ? undefined
      : byId.get(id);
  };
  for (const link of links) {
    const parent = parentOf(link);
    if (!parent) {
      roots.push(link);
      continue;
    }
    const siblings = children.get(parent.messageId);
    if (siblings) {
      siblings.push(link);
    } else {
      children.set(parent.messageId, [link]);
    }
  }
  return { byId, children, roots, parentOf };
}

type LinkIndex = ReturnType<typeof indexLinks>;

/** The path a client shows on load: the newest answer at every fork, from the root to the tail. */
function visiblePath({ children, roots }: LinkIndex): MessageLink[] {
  const path: MessageLink[] = [];
  let current = roots[roots.length - 1];
  while (current) {
    path.push(current);
    const next = children.get(current.messageId);
    current = next?.[next.length - 1] as MessageLink;
  }
  return path;
}

function collectSubtree(start: string, { children }: LinkIndex): Set<string> {
  const ids = new Set([start]);
  /** A set visits what is added to it while it is being read. */
  for (const id of ids) {
    for (const child of children.get(id) ?? []) {
      ids.add(child.messageId);
    }
  }
  return ids;
}

/**
 * Chooses the messages of one page: a message on the visible path and everything below it, so
 * what the client gets is one tree with a single first message, and every branch inside it is
 * complete. The page always holds the newest message, whichever branch it is on.
 *
 * `null` means the whole conversation: a short one, or one whose first message the page reaches.
 * Links must be in creation order.
 */
export function selectMessageWindow(
  links: MessageLink[],
  { size, from, before }: MessageWindowRequest,
): MessageWindow | null {
  const index = indexLinks(links);
  const path = visiblePath(index);
  const depths = new Map(path.map((link, depth) => [link.messageId, depth]));

  /** The deepest message of the visible path that has this one at or below it. */
  const depthAbove = (messageId: string): number => {
    const seen = new Set<string>();
    let current = index.byId.get(messageId);
    while (current && !seen.has(current.messageId)) {
      const depth = depths.get(current.messageId);
      if (depth != null) {
        return depth;
      }
      seen.add(current.messageId);
      current = index.parentOf(current);
    }
    return 0;
  };

  const shown = before == null ? undefined : index.byId.get(before);
  if (before != null && !shown) {
    return { messageIds: [] };
  }

  let start = shown ? depthAbove(shown.messageId) - size : path.length - size;
  if (!shown && links.length > 0) {
    start = Math.min(start, depthAbove(links[links.length - 1].messageId));
    if (from != null && index.byId.has(from)) {
      start = Math.min(start, depthAbove(from));
    }
  }
  /** A page that would open on an answer opens on the question instead. */
  if (start > 0 && path[start].isCreatedByUser !== true) {
    start -= 1;
  }

  const first = start > 0 ? path[start].messageId : undefined;
  if (first == null && !shown) {
    return null;
  }
  const known = shown ? collectSubtree(shown.messageId, index) : new Set<string>();
  const page = first == null ? null : collectSubtree(first, index);
  return {
    messageIds: links
      .map((link) => link.messageId)
      .filter((id) => !known.has(id) && (page == null || page.has(id))),
    ...(first != null && { firstMessageId: first }),
  };
}

type WindowQuery = Record<string, unknown> | undefined;

export interface MessageWindowReadRequest {
  query?: WindowQuery;
  user?: AppConfigUserLike;
}

export interface MessageWindowDeps<TOptions> extends ToolCallPreviewDeps {
  getMessages: <TMessage extends MessageLink>(
    filter: { conversationId: string; user: string; messageId?: { $in: string[] } },
    select: string,
    options: TOptions,
  ) => Promise<TMessage[]>;
}

const readId = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

async function windowsEnabled(
  user: AppConfigUserLike | undefined,
  deps: ToolCallPreviewDeps,
): Promise<boolean> {
  try {
    const config = await deps.getAppConfig({
      ...getAppConfigOptionsFromUser(user),
      skipRuntimeAugmentation: true,
    });
    return config?.endpoints?.agents?.mainThread?.enabled === true;
  } catch (error) {
    logger.warn('[messages] Config unavailable; reading the whole conversation', error);
    return false;
  }
}

/**
 * Reads a page of a conversation for a client that asked for one. The page is offered only with
 * main threads on, where one chat grows without end; otherwise the whole conversation is read,
 * which a client treats as a page with nothing before it.
 */
export async function readMessageWindow<TMessage extends MessageLink, TOptions>(
  req: MessageWindowReadRequest,
  scope: { conversationId: string; user: string },
  { select, options }: { select: string; options: TOptions },
  deps: MessageWindowDeps<TOptions>,
): Promise<(TMessage & { hasEarlier?: boolean })[]> {
  if (!(await windowsEnabled(req.user, deps))) {
    return deps.getMessages<TMessage>(scope, select, options);
  }
  const links = await deps.getMessages<MessageLink>(scope, MESSAGE_LINK_SELECT, options);
  const page = selectMessageWindow(links, {
    size: MESSAGE_WINDOW_SIZE,
    from: readId(req.query?.from),
    before: readId(req.query?.before),
  });
  if (page == null) {
    return deps.getMessages<TMessage>(scope, select, options);
  }
  if (page.messageIds.length === 0) {
    return [];
  }
  const messages = await deps.getMessages<TMessage>(
    { ...scope, messageId: { $in: page.messageIds } },
    select,
    options,
  );
  return messages.map((message) =>
    message.messageId === page.firstMessageId ? { ...message, hasEarlier: true } : message,
  );
}
