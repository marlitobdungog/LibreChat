import { useMemo, useState } from 'react';
import { disabledFillClasses, disabledInkClasses } from '@librechat/client';
import type { TRunner, TRunnerTrigger } from 'librechat-data-provider';
import {
  useRunnersQuery,
  useUpdateRunner,
  useRunnerChangesQuery,
  useUpdateRunnerTemplate,
  useRunnerTemplatesQuery,
  useCreateRunnerFromTemplate,
  useUndoRunnerChangeAndRefresh,
} from '~/data-provider';
import type { TranslationKeys } from '~/hooks';
import useAgentsMap from '~/hooks/Agents/useAgentsMap';
import { useAuthContext, useLocalize } from '~/hooks';
import { cn } from '~/utils';

const triggerLabel = (trigger: TRunnerTrigger): TranslationKeys => {
  if (trigger.type === 'event' && trigger.event === 'conversation.idle') {
    return 'com_ui_runners_trigger_idle';
  }
  if (trigger.type === 'event' && trigger.event === 'conversation.tool_recovered') {
    return 'com_ui_runners_trigger_recovery';
  }
  return trigger.type === 'schedule'
    ? 'com_ui_runners_trigger_schedule'
    : 'com_ui_runners_trigger_manual';
};

const chip =
  'rounded-full border px-3 py-1 text-xs focus-visible:ring-2 focus-visible:ring-ring-primary focus-visible:outline-none';

function RunnerEditor({ runner }: { runner: TRunner }) {
  const localize = useLocalize();
  const { isAuthenticated } = useAuthContext();
  const agents = useAgentsMap({ isAuthenticated, enabled: isAuthenticated });
  const templates = useRunnerTemplatesQuery();
  const update = useUpdateRunner();
  const upgrade = useUpdateRunnerTemplate();
  const changes = useRunnerChangesQuery(runner.id);
  const undo = useUndoRunnerChangeAndRefresh(runner.id);
  const template = templates.data?.find((t) => t.id === runner.templateId);
  const agentOptions = useMemo(() => Object.values(agents ?? {}), [agents]);
  const patch = (body: Parameters<typeof update.mutate>[0]['patch']) =>
    update.mutate({ id: runner.id, patch: body });

  return (
    <section aria-label={runner.name} className="flex flex-col gap-4 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-text-primary text-base font-medium">{runner.name}</h3>
        <span className="bg-surface-secondary text-text-secondary rounded-full px-2 py-0.5 text-xs">
          {localize('com_ui_runners_template_badge', { 0: runner.templateVersion })}
        </span>
        {runner.templateUpdate.available && (
          <button
            type="button"
            disabled={upgrade.isLoading}
            onClick={() => upgrade.mutate(runner.id)}
            className={cn(chip, 'border-border-medium text-text-primary', disabledInkClasses)}
          >
            {localize('com_ui_runners_update', { 0: runner.templateUpdate.latestVersion ?? '' })}
          </button>
        )}
      </header>

      <label className="flex flex-col gap-1">
        <span className="text-text-secondary">{localize('com_ui_runners_agent')}</span>
        <select
          value={runner.agent_id ?? ''}
          onChange={(event) => patch({ agent_id: event.target.value || null })}
          className="border-border-medium bg-surface-primary text-text-primary rounded-md border p-2"
        >
          <option value="">{localize('com_ui_runners_any_agent')}</option>
          {agentOptions.map((agent) => (
            <option key={agent?.id} value={agent?.id}>
              {agent?.name}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-1">
        <span className="text-text-secondary">{localize('com_ui_runners_triggers')}</span>
        <div role="radiogroup" className="flex flex-wrap gap-2">
          {(template?.triggers ?? [runner.trigger]).map((trigger, index) => {
            const selected =
              trigger.type === runner.trigger.type && trigger.event === runner.trigger.event;
            return (
              <button
                key={`${trigger.type}:${trigger.event ?? ''}`}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={template == null}
                onClick={() => patch({ triggerIndex: index })}
                className={cn(
                  chip,
                  selected
                    ? 'border-border-heavy bg-surface-active text-text-primary'
                    : 'border-border-medium text-text-secondary',
                  disabledInkClasses,
                )}
              >
                {localize(triggerLabel(trigger))}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-text-secondary">{localize('com_ui_runners_prompt')}</span>
        <pre className="bg-surface-secondary text-text-secondary max-h-40 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
          {runner.prompt}
        </pre>
      </div>

      <p className="text-text-secondary">
        <span className="font-medium">{localize('com_ui_runners_tools')}: </span>
        {runner.tools.join(', ') || '-'}
      </p>

      <label className="flex flex-col gap-1">
        <span className="text-text-secondary">{localize('com_ui_runners_changes')}</span>
        <select
          value={runner.output.approval}
          onChange={(event) => patch({ approval: event.target.value as 'card' | 'auto-with-undo' })}
          className="border-border-medium bg-surface-primary text-text-primary rounded-md border p-2"
        >
          <option value="card">{localize('com_ui_runners_changes_card')}</option>
          <option value="auto-with-undo">{localize('com_ui_runners_changes_auto')}</option>
        </select>
      </label>

      <p className="text-text-secondary">
        <span className="font-medium">{localize('com_ui_runners_limits')}: </span>
        {localize('com_ui_runners_limits_text', {
          0: runner.model,
          1: String(runner.limits.maxCostUsd),
          2: String(runner.limits.timeoutMs / 1000),
        })}
      </p>

      {update.isError && (
        <p role="alert" className="text-text-destructive text-xs">
          {localize('com_ui_runners_save_error')}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <h4 className="text-text-primary font-medium">{localize('com_ui_runners_applied')}</h4>
        {(changes.data ?? []).length === 0 ? (
          <p className="text-text-secondary text-xs">{localize('com_ui_runners_no_changes')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(changes.data ?? []).map((change) => (
              <li
                key={change.id}
                className="border-border-light flex items-center justify-between gap-2 rounded-md border p-2"
              >
                <span className="text-text-secondary text-xs">
                  <span className="text-text-primary font-medium">{change.skillName}</span>:{' '}
                  {change.reason}
                </span>
                <button
                  type="button"
                  disabled={change.undoneAt != null || undo.isLoading}
                  onClick={() => undo.mutate(change.id)}
                  className={cn(chip, 'border-border-medium text-text-primary', disabledInkClasses)}
                >
                  {change.undoneAt ? localize('com_ui_runners_undone') : localize('com_ui_undo')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/**
 * The user's Runners: a list with on/off switches, template chips to start another, and an
 * editor for the selected one. Users only pick from the admin's templates.
 */
export default function Runners() {
  const localize = useLocalize();
  const runners = useRunnersQuery();
  const templates = useRunnerTemplatesQuery();
  const create = useCreateRunnerFromTemplate();
  const update = useUpdateRunner();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = runners.data ?? [];
  const selected = list.find((r) => r.id === selectedId) ?? list[0];

  if (runners.data === null) return null;

  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <div className="flex min-w-48 flex-col gap-3 md:w-56">
        {list.length === 0 && !runners.isLoading && (
          <p className="text-text-secondary text-sm">{localize('com_ui_runners_empty')}</p>
        )}
        <ul className="flex flex-col gap-1">
          {list.map((runner) => (
            <li key={runner.id} className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-current={runner.id === selected?.id}
                onClick={() => setSelectedId(runner.id)}
                className={cn(
                  'text-text-primary flex-1 truncate rounded-md px-2 py-1 text-left text-sm',
                  runner.id === selected?.id && 'bg-surface-active',
                )}
              >
                {runner.name}
              </button>
              <input
                type="checkbox"
                role="switch"
                aria-label={localize('com_ui_runners_toggle', { 0: runner.name })}
                checked={runner.enabled}
                onChange={(event) =>
                  update.mutate({ id: runner.id, patch: { enabled: event.target.checked } })
                }
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1">
          <span className="text-text-secondary text-xs">
            {localize('com_ui_runners_templates')}
          </span>
          <div className="flex flex-wrap gap-2">
            {(templates.data ?? []).map((template) => (
              <button
                key={template.id}
                type="button"
                title={template.description}
                disabled={create.isLoading}
                onClick={() =>
                  create.mutate(
                    { templateId: template.id },
                    { onSuccess: (runner) => setSelectedId(runner.id) },
                  )
                }
                className={cn(chip, 'border-border-medium text-text-primary', disabledFillClasses)}
              >
                {template.name}
              </button>
            ))}
          </div>
          {create.isError && (
            <p role="alert" className="text-text-destructive text-xs">
              {localize('com_ui_runners_save_error')}
            </p>
          )}
        </div>
      </div>
      <div className="flex-1">
        {selected && <RunnerEditor key={selected.id} runner={selected} />}
      </div>
    </div>
  );
}
