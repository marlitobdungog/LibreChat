import { createAnthropicComplete } from './anthropic';
import { createOpenAIComplete } from './openai';
import type { CompleteRequest, CompleteResult } from './executor';

export type RunnerProvider = 'anthropic' | 'openai';

/** `openAI` (the librechat.yaml endpoint spelling) and `openai` both mean OpenAI. */
export function normalizeProvider(provider?: string): RunnerProvider | undefined {
  const key = (provider ?? 'anthropic').trim().toLowerCase();
  return key === 'anthropic' || key === 'openai' ? key : undefined;
}

export interface RunnerCompleteDeps {
  env: Record<string, string | undefined>;
  /** USD per million tokens from LibreChat's built-in price table, if the model is in it. */
  lookupPrice: (model: string) => { inputPerMTok: number; outputPerMTok: number } | undefined;
  fetchImpl?: typeof fetch;
}

/**
 * Picks the provider adapter for a request and resolves its price: `RUNNERS_PRICE_*_PER_MTOK`
 * (both set) override the built-in table. Without a key or a price the run fails cleanly
 * instead of guessing a cost.
 */
export function createRunnerComplete(deps: RunnerCompleteDeps) {
  const { env } = deps;
  return async (request: CompleteRequest): Promise<CompleteResult> => {
    const provider = normalizeProvider(request.provider);
    if (!provider) {
      throw new Error(`Runners do not support the "${request.provider}" provider yet`);
    }
    const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY';
    const apiKey = env[keyName];
    if (!apiKey) {
      throw new Error(`Runners need ${keyName} to run ${request.model}`);
    }
    const input = Number(env.RUNNERS_PRICE_INPUT_PER_MTOK);
    const output = Number(env.RUNNERS_PRICE_OUTPUT_PER_MTOK);
    const pricing =
      input > 0 && output > 0
        ? { inputPerMTok: input, outputPerMTok: output }
        : deps.lookupPrice(request.model);
    if (!pricing || !(pricing.inputPerMTok > 0) || !(pricing.outputPerMTok > 0)) {
      throw new Error(
        `No price known for ${request.model}: set RUNNERS_PRICE_INPUT_PER_MTOK and RUNNERS_PRICE_OUTPUT_PER_MTOK`,
      );
    }
    if (provider === 'openai') {
      const baseUrl = env.RUNNERS_OPENAI_BASE_URL;
      return createOpenAIComplete({
        apiKey,
        pricing,
        fetchImpl: deps.fetchImpl,
        ...(baseUrl ? { baseUrl } : {}),
      })(request);
    }
    const baseUrl = env.RUNNERS_ANTHROPIC_BASE_URL;
    return createAnthropicComplete({
      apiKey,
      pricing,
      fetchImpl: deps.fetchImpl,
      ...(baseUrl ? { baseUrl } : {}),
    })(request);
  };
}
