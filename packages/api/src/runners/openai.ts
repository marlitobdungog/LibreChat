import type { CompleteRequest, CompleteResult } from './executor';

export interface OpenAICompleteOptions {
  apiKey: string;
  /** USD per million tokens. */
  pricing: { inputPerMTok: number; outputPerMTok: number };
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  maxOutputTokens?: number;
}

/**
 * One-shot Chat Completions call for a Runner, the OpenAI twin of `createAnthropicComplete`.
 * No tools are offered. `max_completion_tokens` (which also covers reasoning tokens) is sized so
 * the output alone cannot pass the cost cap, and the cost is computed from reported usage.
 * Cached-input discounts are ignored, so the cost is never under-reported.
 */
export function createOpenAIComplete(options: OpenAICompleteOptions) {
  const {
    apiKey,
    pricing,
    baseUrl = 'https://api.openai.com/v1',
    maxOutputTokens = 8192,
  } = options;
  const doFetch = options.fetchImpl ?? fetch;
  return async (request: CompleteRequest): Promise<CompleteResult> => {
    const affordable = Math.floor((request.maxCostUsd * 1_000_000) / pricing.outputPerMTok);
    const max_completion_tokens = Math.max(1024, Math.min(maxOutputTokens, affordable));
    const response = await doFetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: request.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: request.model,
        max_completion_tokens,
        messages: [{ role: 'user', content: request.prompt }],
      }),
    });
    if (!response.ok) {
      throw new Error(`Model call failed with status ${response.status}`);
    }
    const data = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content ?? '';
    const costUsd =
      ((data.usage?.prompt_tokens ?? 0) * pricing.inputPerMTok +
        (data.usage?.completion_tokens ?? 0) * pricing.outputPerMTok) /
      1_000_000;
    return { text, costUsd };
  };
}
