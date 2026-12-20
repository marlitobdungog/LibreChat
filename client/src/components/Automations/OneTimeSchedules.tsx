import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button } from '@librechat/client';
import { request } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { getOneTimeScheduleDiagnosticKey } from '~/utils/oneTimeScheduleDiagnostics';
import { useAuthContext, useLocalize } from '~/hooks';

const path = '/api/schedules/one-time';
const status = {
  scheduled: 'com_ui_one_time_pending',
  running: 'com_ui_one_time_in_progress',
  disabled: 'com_ui_one_time_cancelled',
  delivered: 'com_ui_one_time_dispatched',
  failed: 'com_ui_one_time_failed',
  unverified: 'com_ui_one_time_unverified',
} as const;

type Job = {
  id: string;
  runAt: string;
  state: keyof typeof status;
  prompt: string;
  destination: 'new_chat' | 'current_chat';
  reason?: string | null;
};

type Page =
  | { available: false }
  | { available: true; agent: string | null; jobs: Job[]; next: string | null };

export function OneTimeSchedules({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuthContext();
  const localize = useLocalize();
  const listId = useId();
  const [showOneTime, setShowOneTime] = useState(false);
  const [cursors, setCursors] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState(false);
  const first = useQuery<Page>({
    queryKey: ['one-time-schedules', user?.id, null],
    queryFn: () => request.get<Page>(path),
    enabled: isAuthenticated && Boolean(user?.id),
    retry: false,
    refetchInterval: showOneTime && cursors.length === 0 ? 8000 : false,
  });
  const cursor = cursors.at(-1);
  const later = useQuery<Page>({
    queryKey: ['one-time-schedules', user?.id, cursor],
    queryFn: () => request.get<Page>(`${path}?before=${encodeURIComponent(cursor ?? '')}`),
    enabled: showOneTime && first.data?.available === true && cursor !== undefined,
    retry: false,
    refetchInterval: showOneTime && cursor !== undefined ? 8000 : false,
  });
  const current = cursor === undefined ? first : later;
  const page = current.data?.available ? current.data : null;
  const active = showOneTime && first.data?.available === true;

  async function cancel(id: string) {
    setBusy(true);
    setCancelError(false);
    try {
      await request.delete(`${path}/${encodeURIComponent(id)}`);
      setConfirming(null);
    } catch {
      setCancelError(true);
    } finally {
      setBusy(false);
      void current.refetch();
    }
  }

  if (!first.data?.available) return children;
  return (
    <>
      <nav aria-label={localize('com_ui_automations')} className="flex gap-2 px-3 pb-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={!active}
          onClick={() => setShowOneTime(false)}
        >
          {localize('com_ui_one_time_native')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={active}
          onClick={() => setShowOneTime(true)}
        >
          {localize('com_ui_one_time_title')}
        </Button>
      </nav>
      {!active ? (
        children
      ) : (
        <section aria-labelledby={listId} className="space-y-3">
          <h3 id={listId} className="text-sm font-semibold">
            {localize('com_ui_one_time_title')}
          </h3>
          <p className="text-text-secondary text-sm">{localize('com_ui_one_time_help')}</p>
          {cancelError && <Alert variant="error">{localize('com_ui_one_time_cancel_error')}</Alert>}
          {current.isError && <Alert variant="error">{localize('com_ui_error_connection')}</Alert>}
          {current.isLoading && (
            <p role="status" className="text-sm">
              {localize('com_ui_loading')}
            </p>
          )}
          {page?.jobs.length === 0 && (
            <p className="text-text-secondary text-sm">{localize('com_ui_one_time_empty')}</p>
          )}
          <ul className="space-y-2">
            {page?.jobs.map((job) => (
              <li key={job.id} className="border-border-light rounded-lg border p-3">
                <p className="text-sm font-medium break-words">{job.prompt}</p>
                <p className="text-text-secondary mt-1 text-xs">
                  <time dateTime={job.runAt}>{new Date(job.runAt).toLocaleString()}</time>
                  {' · '}
                  {page.agent ?? localize('com_ui_one_time_configured_agent')}
                  {' · '}
                  {localize(
                    job.destination === 'current_chat'
                      ? 'com_ui_one_time_original_chat'
                      : 'com_ui_one_time_new_chat',
                  )}
                  {' · '}
                  {localize(status[job.state])}
                </p>
                {getOneTimeScheduleDiagnosticKey(job.reason) && (
                  <p
                    className="text-text-secondary mt-1 text-sm"
                    aria-label={localize('com_ui_one_time_reason_label')}
                    role="status"
                  >
                    {localize(getOneTimeScheduleDiagnosticKey(job.reason)!)}
                  </p>
                )}
                {job.state === 'scheduled' && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {confirming !== job.id ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setConfirming(job.id);
                          setCancelError(false);
                        }}
                      >
                        {localize('com_ui_one_time_cancel')}
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void cancel(job.id)}
                        >
                          {localize('com_ui_one_time_confirm_cancel')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setConfirming(null)}
                        >
                          {localize('com_ui_one_time_keep')}
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {cursor !== undefined && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirming(null);
                  setCursors((previous) => previous.slice(0, -1));
                }}
              >
                {localize('com_ui_one_time_previous')}
              </Button>
            )}
            {page?.next != null && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const next = page.next;
                  if (next) {
                    setConfirming(null);
                    setCursors((previous) => [...previous, next]);
                  }
                }}
              >
                {localize('com_ui_one_time_next')}
              </Button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
