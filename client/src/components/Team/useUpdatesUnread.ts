import { useSyncExternalStore } from 'react';
import { useScheduleRunHistory } from '~/data-provider';
import useSchedulesEnabled from './useSchedulesEnabled';

const SEEN_KEY = 'team:updatesSeenAt';
const listeners = new Set<() => void>();

const getSeenAt = () => {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    return '';
  }
};

/** Called when the check-ins feed is on screen: everything before now counts as read. */
export function markUpdatesSeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString());
  } catch {
    /* storage unavailable: the badge returns on reload */
  }
  listeners.forEach((listener) => listener());
}

/** How many check-ins arrived since the feed was last opened. */
export default function useUpdatesUnread(): number {
  const enabled = useSchedulesEnabled();
  const history = useScheduleRunHistory(enabled);
  const seenAt = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSeenAt,
    () => '',
  );
  if (!enabled) {
    return 0;
  }
  const since = seenAt ? new Date(seenAt).getTime() : 0;
  const runs = history.data?.pages.flatMap((page) => page.runs) ?? [];
  return runs.filter(
    (run) =>
      run.status === 'success' && new Date(run.firedAt ?? run.scheduledFor).getTime() > since,
  ).length;
}
