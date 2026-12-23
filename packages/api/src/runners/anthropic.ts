import type { CompleteRequest, CompleteResult } from './executor';

export interface AnthropicCompleteOptions {
  apiKey: string;
  /** USD per million tokens. Set these to the model's current published price. */
  pricing: { inputPerMTok: number; outputPerMTok: number };
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  maxOutputTokens?: number;
}

/**
 * One-shot Messages API call for a Runner. No tools are offered to the model: the skills it
 * reads are in the prompt as data, so the tool allow-list cannot be exceeded. `max_tokens`
 * is sized so the output alone cannot pass the cost cap, and the real cost is read back from
 * the usage the API reports.
 */
export function createAnthropicComplete(options: AnthropicCompleteOptions) {
  const {
    apiKey,
    pricing,
    baseUrl = 'https://api.anthropic.com',
    maxOutputTokens = 4096,
  } = options;
  const doFetch = options.fetchImpl ?? fetch;
  return async (request: CompleteRequest): Promise<CompleteResult> => {
    const affordable = Math.floor((request.maxCostUsd * 1_000_000) / pricing.outputPerMTok);
    const max_tokens = Math.max(256, Math.min(maxOutputTokens, affordable));
    const response = await doFetch(`${baseUrl}/v1/messages`, {
      method: 'POST',
      signal: request.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: request.model,
        max_tokens,
        messages: [{ role: 'user', content: request.prompt }],
      }),
    });
    if (!response.ok) {
      throw new Error(`Model call failed with status ${response.status}`);
    }
    const data = (await response.json()) as {
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = (data.content ?? [])
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('');
    const costUsd =
      ((data.usage?.input_tokens ?? 0) * pricing.inputPerMTok +
        (data.usage?.output_tokens ?? 0) * pricing.outputPerMTok) /
      1_000_000;
    return { text, costUsd };
  };
}
