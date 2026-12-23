import { CalendarClock } from 'lucide-react';
import { isAxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@librechat/client';
import { apiBaseUrl, QueryKeys, request } from 'librechat-data-provider';
import type { TSchedule } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';

type Review = {
  token: string;
  next: number;
  expires: number;
  payload: {
    prompt: string;
    agent_id: string;
    timezone: string;
    targetConversationId?: string;
    chatProjectId?: string;
    cadence: {
      frequency: 'once' | 'hourly' | 'daily' | 'weekly' | 'weekdays';
      date?: string;
      hour: number;
      minute: number;
      daysOfWeek?: number[];
    };
  };
};

export default function Proposal({ id }: { id: string }) {
  const { user, isAuthenticated } = useAuthContext();
  return isAuthenticated && user?.id ? <ReviewCard key={user.id + id} id={id} /> : null;
}

function ReviewCard({ id }: { id: string }) {
  const localize = useLocalize();
  const cache = useQueryClient();
  const path = apiBaseUrl() + '/api/schedules/proposals/' + encodeURIComponent(id);
  const [review, setReview] = useState<Review>();
  const [status, setStatus] = useState<
    | 'loading'
    | 'ready'
    | 'approve'
    | 'decline'
    | 'declined'
    | 'expired'
    | 'loadError'
    | 'failed'
    | 'saved'
  >('loading');
  const [saved, setSaved] = useState<TSchedule>();
  const submitted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    request
      .get<Review>(path, { signal })
      .then((draft) => {
        if (signal.aborted) return;
        if (draft.expires <= Date.now()) {
          setStatus('expired');
          return;
        }
        setReview(draft);
        setStatus('ready');
      })
      .catch((error) => {
        if (!signal.aborted)
          setStatus(
            isAxiosError(error) && error.response?.status === 410 ? 'expired' : 'loadError',
          );
      });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    if (!review || status !== 'ready') return;
    const timer = setTimeout(() => {
      if (!submitted.current) setStatus('expired');
    }, review.expires - Date.now());
    return () => clearTimeout(timer);
  }, [review, status]);

  async function decide(decision: 'approve' | 'decline') {
    if (!review || submitted.current || status !== 'ready') return;
    if (Date.now() >= review.expires) {
      setStatus('expired');
      return;
    }
    submitted.current = true;
    setStatus(decision);
    try {
      const result = await request.post(path, { decision, token: review.token });
      if (decision === 'decline') {
        setStatus('declined');
        return;
      }
      void cache.invalidateQueries([QueryKeys.schedules]);
      if (!result?.nextRunAt || !result.enabled) throw new Error();
      setSaved(result);
      setStatus('saved');
    } catch (error) {
      setStatus(
        isAxiosError(error) && error.response?.data?.code === 'proposal_unavailable'
          ? 'expired'
          : 'failed',
      );
    }
  }
  const messages = {
    loading: 'com_ui_loading',
    expired: 'com_ui_proposal_unavailable',
    loadError: 'com_ui_proposal_load_error',
    failed: 'com_ui_proposal_failed',
    declined: 'com_ui_proposal_declined',
  } as const;
  if (status !== 'ready' && status !== 'approve' && status !== 'decline' && status !== 'saved') {
    return (
      <p className="text-text-secondary my-2 text-sm" role="status">
        {localize(messages[status])}
      </p>
    );
  }
  if (!review) return null;
  const busy = status === 'approve' || status === 'decline';
  const { payload, next } = review;
  const { cadence, timezone } = payload;
  const format = (value: number | string) =>
    new Date(value).toLocaleString(undefined, { timeZone: timezone });
  const minute = String(cadence.minute).padStart(2, '0');
  const time = String(cadence.hour).padStart(2, '0') + ':' + minute;
  const days =
    cadence.daysOfWeek
      ?.map((day) =>
        new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(undefined, {
          weekday: 'short',
          timeZone: 'UTC',
        }),
      )
      .join(', ') ?? '';
  const timing = {
    once: cadence.date + ' ' + time,
    daily: localize('com_ui_schedule_runs_daily', { time }),
    weekly: localize('com_ui_schedule_runs_weekly', { days, time }),
    weekdays: localize('com_ui_schedule_runs_weekdays', { time }),
    hourly: localize('com_ui_schedule_runs_hourly', { minute }),
  }[cadence.frequency];
  return (
    <section className="border-border-light bg-surface-primary-alt rounded-theme-surface my-2 flex w-full min-w-0 flex-col gap-2.5 border p-3 text-sm wrap-anywhere">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="bg-surface-tertiary text-text-secondary flex size-8 shrink-0 items-center justify-center rounded-sm"
        >
          <CalendarClock className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p role="status" className="text-text-primary font-medium">
            {saved ? localize('com_ui_proposal_active') : localize('com_ui_proposal_review')}
          </p>
        </div>
      </div>
      <details className="group flex flex-col gap-2.5">
        <summary className="text-text-secondary cursor-pointer text-xs select-none">
          {localize('com_ui_details')}
        </summary>
        <p className="text-text-secondary mt-2 text-xs">
          {localize('com_ui_agent')} · {payload.agent_id}
          {payload.chatProjectId && (
            <>
              {' '}
              · {localize('com_ui_project')} · {payload.chatProjectId}
            </>
          )}
        </p>
        <p dir="auto" className="whitespace-pre-wrap">
          {payload.prompt}
        </p>
        <div className="space-y-1">
          <p className="font-medium">
            {timing} · {timezone}
          </p>
          {(saved || cadence.frequency !== 'once') && (
            <p>
              {localize('com_ui_schedule_next_run', { time: format(saved?.nextRunAt ?? next) })} ·{' '}
              {timezone}
            </p>
          )}
          <p className="text-text-secondary text-xs">
            {payload.targetConversationId
              ? localize('com_ui_one_time_original_chat') + ' · ' + payload.targetConversationId
              : localize('com_ui_one_time_new_chat')}
          </p>
        </div>
        {!saved && (
          <p className="text-text-secondary text-xs">
            {localize('com_ui_proposal_notice')}
            {cadence.frequency !== 'once' && <> {localize('com_ui_proposal_delay')}</>}
          </p>
        )}
      </details>
      {!saved && (
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          <Button
            type="button"
            size="compact"
            shape="round"
            variant="outline"
            disabled={busy}
            onClick={() => decide('decline')}
          >
            {status === 'decline'
              ? localize('com_ui_proposal_declining')
              : localize('com_ui_proposal_decline')}
          </Button>
          <Button
            type="button"
            size="compact"
            shape="round"
            variant="submit"
            className="ms-auto"
            disabled={busy}
            onClick={() => decide('approve')}
          >
            {status === 'approve' ? localize('com_ui_saving') : localize('com_ui_proposal_approve')}
          </Button>
        </div>
      )}
    </section>
  );
}
