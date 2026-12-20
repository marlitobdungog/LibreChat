import { useState } from 'react';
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
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [saved, setSaved] = useState<TSchedule>();
  async function open() {
    setBusy(true);
    try {
      setReview(await request.get<Review>(path));
    } catch {
      setStatus(localize('com_ui_proposal_unavailable'));
    } finally {
      setBusy(false);
    }
  }
  async function decide(decision: 'approve' | 'decline') {
    if (!review || busy) return;
    setBusy(true);
    try {
      const result = await request.post(path, { decision, token: review.token });
      if (decision === 'decline') {
        setStatus(localize('com_ui_proposal_declined'));
      } else {
        void cache.invalidateQueries([QueryKeys.schedules]);
        if (!result?.nextRunAt || !result.enabled) throw new Error();
        setSaved(result);
      }
    } catch {
      setStatus(localize('com_ui_proposal_failed'));
    } finally {
      setBusy(false);
    }
  }
  if (status) return <p role="status">{status}</p>;
  if (!review)
    return (
      <Button type="button" disabled={busy} onClick={open}>
        {busy ? localize('com_ui_loading') : localize('com_ui_proposal_review')}
      </Button>
    );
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
    <section className="border-border-light my-2 space-y-2 rounded-xl border p-4 text-sm break-words">
      <strong>
        {saved ? localize('com_ui_proposal_active') : localize('com_ui_proposal_review')}
      </strong>
      <p dir="auto" className="whitespace-pre-wrap">
        {payload.prompt}
      </p>
      <p>
        {timing} · {timezone}
      </p>
      <p role="status">
        {localize('com_ui_schedule_next_run', { time: format(saved?.nextRunAt ?? next) })} ·{' '}
        {timezone}
      </p>
      <p>
        {payload.targetConversationId
          ? localize('com_ui_one_time_original_chat') + ' · ' + payload.targetConversationId
          : localize('com_ui_one_time_new_chat')}
      </p>
      <p className="text-text-secondary">
        {payload.agent_id} {payload.chatProjectId}
      </p>
      {!saved && (
        <>
          <p>{localize('com_ui_proposal_notice')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => decide('approve')}>
              {localize('com_ui_approve')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => decide('decline')}
            >
              {localize('com_ui_proposal_decline')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
