/** One proposal from a Runner, waiting for the owner to approve, edit or reject it. */
export type TRunnerProposal = {
  runId: string;
  index: number;
  runnerId: string;
  runnerName: string;
  startedAt: string;
  proposal: {
    skill: string;
    op: 'append' | 'patch' | 'create';
    reason: string;
    before?: string;
    after?: string;
    text?: string;
  };
};

export type TRunnerTrigger = {
  type: 'schedule' | 'event' | 'manual';
  event?: string;
  cron?: string;
  debounceMs?: number;
};

export type TRunner = {
  id: string;
  name: string;
  enabled: boolean;
  disabledReason?: string;
  agent_id?: string;
  templateId: string;
  templateVersion: string;
  templateUpdate: { available: boolean; latestVersion?: string };
  trigger: TRunnerTrigger;
  prompt: string;
  variables: Record<string, string>;
  tools: string[];
  model: string;
  output: { kind: 'proposals'; schema: string; approval: 'card' | 'auto-with-undo' };
  limits: { maxCostUsd: number; timeoutMs: number; maxChangesPerRun: number };
  lastRunAt?: string;
};

export type TRunnerTemplate = {
  id: string;
  version: string;
  name: string;
  description: string;
  tools: string[];
  triggers: TRunnerTrigger[];
  output: TRunner['output'];
  limits: TRunner['limits'];
  variables: string[];
};

export type TRunnerChange = {
  id: string;
  runId: string;
  skillName: string;
  op: 'append' | 'patch';
  reason: string;
  appliedAt: string;
  undoneAt?: string;
  edited?: boolean;
};

export type TRunnerUpdate = Partial<{
  name: string;
  enabled: boolean;
  agent_id: string | null;
  triggerIndex: number;
  approval: 'card' | 'auto-with-undo';
}>;
