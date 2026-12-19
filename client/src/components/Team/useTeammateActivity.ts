import { useSyncExternalStore } from 'react';
import { isConversationUnseen } from '~/utils';
import { useChatsWithAgent } from './useTeammates';

/* Muting a teammate only quiets its unread badge here; it is kept in this browser. */
const MUTE_KEY = 'team:muted';
const listeners = new Set<() => void>();

const readMuted = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

let snapshot = '';
const getSnapshot = () => {
  snapshot = readMuted().join(',');
  return snapshot;
};

export function setMuted(agentId: string, muted: boolean) {
  const rest = readMuted().filter((id) => id !== agentId);
  try {
    localStorage.setItem(MUTE_KEY, JSON.stringify(muted ? [...rest, agentId] : rest));
  } catch {
    /* storage unavailable: the mute lasts only until reload */
  }
  listeners.forEach((listener) => listener());
}

export function useMuted(agentId?: string): boolean {
  const ids = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot,
    () => '',
  );
  return agentId != null && ids.split(',').includes(agentId);
}

/** What the sidebar and the phone list show about one teammate: its latest chat and how many
 *  chats hold a reply the reader has not seen. */
export function useTeammateActivity(agentId?: string) {
  const { chats, query } = useChatsWithAgent(agentId, 20);
  const muted = useMuted(agentId);
  const unread = muted ? 0 : chats.filter((chat) => isConversationUnseen(chat)).length;
  return { chats, query, latest: chats[0], unread, muted };
}

/** "9:02 AM" today, "Yesterday", else "Dec 16": how a messenger dates its rows. */
export function formatWhen(value: string | Date | undefined | null, yesterday: string): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days <= 0) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  if (days === 1) {
    return yesterday;
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
