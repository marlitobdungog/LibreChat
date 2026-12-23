import type { CreateRunnerInput } from '@librechat/data-schemas';
import { skillReflectionV1 } from './templates/skillReflection';

/** A saved Runner definition: what a user starts from instead of writing a Runner by hand. */
export interface RunnerTemplate {
  id: string;
  /** Changes whenever the prompt, tools, output or limits change. Runners pin it. */
  version: string;
  name: string;
  description: string;
  prompt: string;
  tools: string[];
  /** The trigger a Runner made from this template starts with; the owner may switch them. */
  triggers: {
    type: 'schedule' | 'event' | 'manual';
    event?: string;
    debounceMs?: number;
    cron?: string;
  }[];
  output: CreateRunnerInput['output'];
  limits: CreateRunnerInput['limits'];
  /** Names a user may fill in as `variables`. */
  variables: string[];
  /** Licence notices for any third-party text the template carries. */
  attribution: string[];
}

/**
 * Every version ever shipped stays here, so a Runner pinned to 1.0 keeps the 1.0 definition it
 * was made from, and a new version reaches it only when the owner chooses to update.
 */
const VERSIONS: RunnerTemplate[] = [skillReflectionV1];

const compare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export function getTemplate(id: string, version?: string): RunnerTemplate | undefined {
  const candidates = VERSIONS.filter(
    (t) => t.id === id && (version == null || t.version === version),
  );
  return candidates.sort((a, b) => compare(b.version, a.version))[0];
}

/** The newest version of each template: what the picker offers. */
export function listTemplates(): RunnerTemplate[] {
  const ids = [...new Set(VERSIONS.map((t) => t.id))];
  return ids.map((id) => getTemplate(id)!).filter(Boolean);
}

/** Does a newer template exist than the version a Runner pinned? */
export function templateUpdateFor(runner: { templateId: string; templateVersion: string }): {
  available: boolean;
  latestVersion?: string;
} {
  const latest = getTemplate(runner.templateId);
  if (!latest) return { available: false };
  return {
    available: compare(latest.version, runner.templateVersion) > 0,
    latestVersion: latest.version,
  };
}

export interface TemplateDefaults {
  /** From `runners.defaultModel` in librechat.yaml. */
  model: string;
  limits?: { maxCostPerRun?: number; timeoutSec?: number };
}

/** The Runner a user gets by picking a template: pinned to this version, admin defaults applied. */
export function instantiateTemplate(
  template: RunnerTemplate,
  options: {
    name?: string;
    agent_id?: string;
    triggerIndex?: number;
    variables?: Record<string, string>;
  },
  defaults: TemplateDefaults,
): CreateRunnerInput {
  const trigger = template.triggers[options.triggerIndex ?? 0] ?? template.triggers[0];
  const variables = Object.fromEntries(
    Object.entries(options.variables ?? {}).filter(([key]) => template.variables.includes(key)),
  );
  return {
    name: options.name?.trim() || template.name,
    agent_id: options.agent_id,
    templateId: template.id,
    templateVersion: template.version,
    trigger,
    prompt: template.prompt,
    variables,
    tools: [...template.tools],
    modelId: defaults.model,
    output: { ...template.output },
    limits: {
      /* The admin's caps win over the template's when they are lower. */
      maxCostUsd: Math.min(template.limits.maxCostUsd, defaults.limits?.maxCostPerRun ?? Infinity),
      timeoutMs: Math.min(
        template.limits.timeoutMs,
        defaults.limits?.timeoutSec != null ? defaults.limits.timeoutSec * 1000 : Infinity,
      ),
      maxChangesPerRun: template.limits.maxChangesPerRun,
    },
  };
}
