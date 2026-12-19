import { Navigate, useLocation } from 'react-router-dom';
import type { Agent } from 'librechat-data-provider';
import { useMediaQuery } from '@librechat/client';
import { useTeammates } from './useTeammates';
import TeamLoading from './TeamLoading';
import { useLocalize } from '~/hooks';

const LAST_KEY = 'team:lastAgentId';
const LAST_CHAT_PREFIX = 'team:lastChat:';

const readStored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** The chat last open with a teammate, so a return visit skips the lookup of the latest one. */
export const rememberChat = (agentId: string, conversationId: string) => {
  try {
    localStorage.setItem(`${LAST_CHAT_PREFIX}${agentId}`, conversationId);
  } catch {
    /* storage unavailable: the latest chat is looked up instead */
  }
};
export const rememberedChat = (agentId: string): string | null =>
  readStored(`${LAST_CHAT_PREFIX}${agentId}`);

export const rememberTeammate = (agentId: string) => {
  try {
    localStorage.setItem(LAST_KEY, agentId);
  } catch {
    /* storage unavailable: the first teammate opens instead */
  }
};

/** Forgets a teammate that no longer exists, so the next visit does not open it. */
export const forgetTeammate = (agentId: string) => {
  try {
    if (localStorage.getItem(LAST_KEY) === agentId) {
      localStorage.removeItem(LAST_KEY);
    }
    localStorage.removeItem(`${LAST_CHAT_PREFIX}${agentId}`);
  } catch {
    /* storage unavailable: nothing was remembered */
  }
};

/** The teammate you last talked to, else the first one. */
export const rememberedTeammate = (teammates: Agent[]): string | undefined => {
  const last = readStored(LAST_KEY);
  return (teammates.find((agent) => agent.id === last) ?? teammates[0])?.id;
};

/** `/agents`: opens the teammate you last talked to. On a phone it opens the chat list. */
export default function TeamHome() {
  const { search } = useLocation();
  const { teammates, isLoading } = useTeammates();
  const isWide = useMediaQuery('(min-width: 768px)');
  const localize = useLocalize();
  /* An old marketplace link (`/agents?mine=1`, `/agents?q=…`) still lands on the marketplace. */
  const params = new URLSearchParams(search);
  if (params.has('mine') || params.has('q')) {
    return <Navigate to={`/workspace/marketplace${search}`} replace />;
  }
  /* A teammate seen before opens at once, without waiting for the list: the list loads beside it
     and sends you back here if that teammate is gone. */
  const stored = readStored(LAST_KEY);
  if (stored && isWide) {
    return <Navigate to={`/agents/${stored}`} replace />;
  }
  if (isLoading) {
    return <TeamLoading />;
  }
  const target = rememberedTeammate(teammates);
  if (!target) {
    return <p className="text-text-secondary p-6">{localize('com_team_no_teammates_create')}</p>;
  }
  return <Navigate to={isWide ? `/agents/${target}` : '/agents/team'} replace />;
}
