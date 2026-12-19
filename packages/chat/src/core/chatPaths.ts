/**
 * Where a chat lives in the address bar. The standard chat view is `/c/:id`; the team view
 * (`/agents/:agentId/c/:id`) hosts the same chat under a teammate. A new chat is the `new`
 * id under either prefix, and once the server names it the address keeps its prefix.
 */
const NEW_CHAT_PATH = /^(\/c\/|\/agents\/agent_[^/]+\/c\/)new$/;
const CHAT_PATH = /^(\/c\/|\/agents\/agent_[^/]+\/c\/)[^/]+$/;

/** Whether the address is an unsaved new chat, in either view. */
export const isNewChatPath = (pathname: string): boolean => NEW_CHAT_PATH.test(pathname);

/** The address of an unsaved new chat in the same view as `pathname`. */
export const newChatPathFrom = (pathname: string): string => {
  const match = NEW_CHAT_PATH.exec(pathname);
  return match ? pathname : '/c/new';
};

/** The address of conversation `id` in the same view as `pathname`. */
export const chatPathFrom = (pathname: string, id: string): string => {
  const match = CHAT_PATH.exec(pathname);
  return `${match ? match[1] : '/c/'}${id}`;
};
