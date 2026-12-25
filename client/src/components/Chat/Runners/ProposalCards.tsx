import { memo, useState } from 'react';
import { Constants } from 'librechat-data-provider';
import type { TRunnerProposal } from 'librechat-data-provider';
import { disabledFillClasses, disabledInkClasses } from '@librechat/client';
import { useDecideRunnerProposal, useRunnerProposals } from '~/data-provider';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

type Props = { proposal: TRunnerProposal; conversationId: string };

const button =
  'rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring-primary focus-visible:outline-none';

/** The lines a proposal removes and adds, as the owner reads them. */
function changeLines(p: TRunnerProposal['proposal']): { removed?: string; added?: string } {
  if (p.op === 'append') return { added: p.text };
  return { removed: p.before, added: p.after };
}

export function ProposalCard({ proposal, conversationId }: Props) {
  const localize = useLocalize();
  const decide = useDecideRunnerProposal(conversationId);
  const { proposal: change } = proposal;
  const { removed, added } = changeLines(change);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(added ?? '');
  const busy = decide.isLoading;
  const send = (decision: 'apply' | 'reject', edit?: { text?: string; after?: string }) =>
    decide.mutate({ runId: proposal.runId, index: proposal.index, decision, edit });
  const editPayload = change.op === 'append' ? { text: draft } : { after: draft };
  const unsupported = change.op === 'create';

  return (
    <section
      aria-label={localize('com_ui_runners_proposal_title', { 0: proposal.runnerName })}
      className="border-border-light bg-surface-secondary rounded-xl border p-3 text-sm"
    >
      <h3 className="text-text-primary font-medium">
        {localize('com_ui_runners_proposal_title', { 0: proposal.runnerName })}
      </h3>
      <p className="text-text-secondary mt-1">
        <span className="font-medium">{change.skill}</span>: {change.reason}
      </p>
      {removed != null && (
        <pre
          aria-label={localize('com_ui_runners_removed')}
          className="bg-surface-primary text-text-secondary mt-2 rounded-md p-2 text-xs whitespace-pre-wrap line-through"
        >
          {removed}
        </pre>
      )}
      {editing ? (
        <textarea
          aria-label={localize('com_ui_runners_edit_text')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={4}
          className="border-border-medium bg-surface-primary text-text-primary mt-2 w-full rounded-md border p-2 text-xs"
        />
      ) : (
        added != null && (
          <pre
            aria-label={localize('com_ui_runners_added')}
            className="bg-surface-primary text-text-primary mt-2 rounded-md p-2 text-xs whitespace-pre-wrap"
          >
            {added}
          </pre>
        )
      )}
      {decide.isError && (
        <p role="alert" className="text-text-destructive mt-2 text-xs">
          {localize('com_ui_runners_decision_error')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {editing ? (
          <>
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={() => send('apply', editPayload)}
              className={cn(button, 'bg-surface-submit text-white', disabledFillClasses)}
            >
              {localize('com_ui_save')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing(false)}
              className={cn(button, 'text-text-primary hover:bg-surface-hover', disabledInkClasses)}
            >
              {localize('com_ui_cancel')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || unsupported}
              onClick={() => send('apply')}
              className={cn(button, 'bg-surface-submit text-white', disabledFillClasses)}
            >
              {localize('com_ui_approve')}
            </button>
            <button
              type="button"
              disabled={busy || unsupported || added == null}
              onClick={() => setEditing(true)}
              className={cn(button, 'text-text-primary hover:bg-surface-hover', disabledInkClasses)}
            >
              {localize('com_ui_edit')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => send('reject')}
              className={cn(button, 'text-text-primary hover:bg-surface-hover', disabledInkClasses)}
            >
              {localize('com_ui_reject')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Proposals the owner's Runners made about this chat and that wait for a decision. Renders
 * nothing when there are none, or when Runners are off.
 */
function ProposalCards({ conversationId }: { conversationId?: string | null }) {
  const routed = conversationId != null && conversationId !== Constants.NEW_CONVO;
  const { data } = useRunnerProposals(conversationId, routed);
  if (!routed || !data || data.length === 0) return null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-2 xl:max-w-4xl">
      {data.map((proposal) => (
        <ProposalCard
          key={`${proposal.runId}:${proposal.index}`}
          proposal={proposal}
          conversationId={conversationId}
        />
      ))}
    </div>
  );
}

export default memo(ProposalCards);
