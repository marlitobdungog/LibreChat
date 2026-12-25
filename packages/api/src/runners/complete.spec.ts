import { createRunnerComplete, normalizeProvider } from './complete';
import { createOpenAIComplete } from './openai';

const base = {
  prompt: 'p',
  tools: [],
  maxCostUsd: 0.05,
  signal: new AbortController().signal,
};

const okResponse = (body: object) => ({ ok: true, json: async () => body });
const openaiBody = {
  choices: [{ message: { content: 'hello' } }],
  usage: { prompt_tokens: 1000, completion_tokens: 200 },
};

describe('openai adapter', () => {
  it('posts chat completions with a bearer key, no tools, and prices from usage', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse(openaiBody));
    const out = await createOpenAIComplete({
      apiKey: 'sk-test',
      pricing: { inputPerMTok: 0.2, outputPerMTok: 1.2 },
      fetchImpl: fetchImpl as never,
    })({ ...base, model: 'gpt-5.6-luna' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.authorization).toBe('Bearer sk-test');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('gpt-5.6-luna');
    expect(body.tools).toBeUndefined();
    expect(body.messages).toEqual([{ role: 'user', content: 'p' }]);
    expect(out.text).toBe('hello');
    expect(out.costUsd).toBeCloseTo((1000 * 0.2 + 200 * 1.2) / 1_000_000);
  });

  it('keeps room for reasoning tokens under a tiny cap and sizes to the cost cap otherwise', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse(openaiBody));
    const complete = createOpenAIComplete({
      apiKey: 'k',
      pricing: { inputPerMTok: 1, outputPerMTok: 10 },
      fetchImpl: fetchImpl as never,
    });
    await complete({ ...base, model: 'm', maxCostUsd: 0.001 });
    await complete({ ...base, model: 'm', maxCostUsd: 0.05 });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).max_completion_tokens).toBe(1024);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).max_completion_tokens).toBe(5000);
  });

  it('fails without leaking the response body', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 401 });
    await expect(
      createOpenAIComplete({
        apiKey: 'k',
        pricing: { inputPerMTok: 1, outputPerMTok: 1 },
        fetchImpl: fetchImpl as never,
      })({ ...base, model: 'm' }),
    ).rejects.toThrow('status 401');
  });
});

describe('createRunnerComplete', () => {
  const lookupPrice = jest.fn().mockReturnValue({ inputPerMTok: 0.2, outputPerMTok: 1.2 });
  const make = (env: Record<string, string>, fetchImpl: jest.Mock) =>
    createRunnerComplete({ env, lookupPrice, fetchImpl: fetchImpl as never });

  it('normalizes provider spellings and rejects unknown ones', () => {
    expect(normalizeProvider(undefined)).toBe('anthropic');
    expect(normalizeProvider('openAI')).toBe('openai');
    expect(normalizeProvider('Anthropic')).toBe('anthropic');
    expect(normalizeProvider('google')).toBeUndefined();
  });

  it('routes openAI to OpenAI with the built-in price', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse(openaiBody));
    const out = await make(
      { OPENAI_API_KEY: 'sk' },
      fetchImpl,
    )({
      ...base,
      provider: 'openAI',
      model: 'gpt-5.6-luna',
    });
    expect(fetchImpl.mock.calls[0][0]).toContain('/chat/completions');
    expect(lookupPrice).toHaveBeenCalledWith('gpt-5.6-luna');
    expect(out.costUsd).toBeCloseTo((1000 * 0.2 + 200 * 1.2) / 1_000_000);
  });

  it('still routes to Anthropic by default', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(
        okResponse({
          content: [{ type: 'text', text: 'a' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
      );
    const out = await make(
      { ANTHROPIC_API_KEY: 'k' },
      fetchImpl,
    )({
      ...base,
      model: 'claude-haiku-5-5',
    });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
    expect(out.text).toBe('a');
  });

  it('lets RUNNERS_PRICE_* override the table, only when both are set', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(okResponse(openaiBody));
    const both = {
      OPENAI_API_KEY: 'k',
      RUNNERS_PRICE_INPUT_PER_MTOK: '1',
      RUNNERS_PRICE_OUTPUT_PER_MTOK: '2',
    };
    const out = await make(both, fetchImpl)({ ...base, provider: 'openai', model: 'm' });
    expect(out.costUsd).toBeCloseTo((1000 * 1 + 200 * 2) / 1_000_000);
    const one = { OPENAI_API_KEY: 'k', RUNNERS_PRICE_INPUT_PER_MTOK: '1' };
    const out2 = await make(one, fetchImpl)({ ...base, provider: 'openai', model: 'm' });
    expect(out2.costUsd).toBeCloseTo((1000 * 0.2 + 200 * 1.2) / 1_000_000);
  });

  it('fails cleanly with no key, no price, or an unsupported provider', async () => {
    const fetchImpl = jest.fn();
    await expect(make({}, fetchImpl)({ ...base, provider: 'openai', model: 'm' })).rejects.toThrow(
      'OPENAI_API_KEY',
    );
    await expect(make({}, fetchImpl)({ ...base, model: 'm' })).rejects.toThrow('ANTHROPIC_API_KEY');
    const noPrice = createRunnerComplete({
      env: { OPENAI_API_KEY: 'k' },
      lookupPrice: () => undefined,
      fetchImpl: fetchImpl as never,
    });
    await expect(noPrice({ ...base, provider: 'openai', model: 'mystery' })).rejects.toThrow(
      'No price known for mystery',
    );
    await expect(make({}, fetchImpl)({ ...base, provider: 'google', model: 'm' })).rejects.toThrow(
      'provider yet',
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
