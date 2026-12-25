import type { CreateRunnerInput } from '@librechat/data-schemas';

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
