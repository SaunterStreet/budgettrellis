import { afterEach, expect, it, vi } from 'vitest';
import { GeminiTextProvider } from './gemini';
const req = { task: 'test', prompt: 'Test', promptVersion: 'test-v1' };
afterEach(() => vi.unstubAllGlobals());
it('fails fast without credentials', async () => {
  await expect(new GeminiTextProvider('').generateText(req)).rejects.toThrow(/configured/);
});
it.each([429, 500])('surfaces HTTP %s for queue retries', async (status) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status })),
  );
  await expect(new GeminiTextProvider('test').generateText(req)).rejects.toThrow(`HTTP ${status}`);
});
it('rejects malformed structured completions', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: 'not JSON' }] } }] }),
    ),
  );
  await expect(new GeminiTextProvider('test').generateStructured(req)).rejects.toThrow(
    /invalid JSON/,
  );
});
it('counts thinking tokens and current model pricing', async () => {
  const fetchMock = vi.fn(async (_url: string, _options?: RequestInit) =>
    Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }],
      usageMetadata: {
        promptTokenCount: 1000000,
        candidatesTokenCount: 500000,
        thoughtsTokenCount: 500000,
      },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  const result = await new GeminiTextProvider('test', 'gemini-2.5-flash').generateStructured(req);
  expect(result.meta.estimatedCostUsd).toBe(2.8);
  expect(result.meta.outputTokens).toBe(1000000);
  expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain('key=');
});
it('surfaces timeout and network failures', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new DOMException('timeout', 'TimeoutError');
    }),
  );
  await expect(new GeminiTextProvider('test').generateText(req)).rejects.toThrow('timeout');
});
it('records provider usage and zero Free Tier estimate without claiming billing data', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }],
        usageMetadata: {
          promptTokenCount: 7,
          candidatesTokenCount: 1,
          thoughtsTokenCount: 0,
          totalTokenCount: 8,
        },
      }),
    ),
  );
  const result = await new GeminiTextProvider('test', 'gemini-2.5-flash', 'free').generateText(req);
  expect(result.meta).toMatchObject({
    inputTokens: 7,
    outputTokens: 1,
    totalTokens: 8,
    thinkingTokens: 0,
    tokenUsageSource: 'provider',
    pricingTier: 'free',
    estimatedCostUsd: 0,
  });
});
it('marks fallback token estimates and does not invent provider totals', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] })),
  );
  const result = await new GeminiTextProvider('test', 'unpriced-model', 'paid').generateText(req);
  expect(result.meta.tokenUsageSource).toBe('estimated');
  expect(result.meta.totalTokens).toBeUndefined();
  expect(result.meta.estimatedCostUsd).toBeUndefined();
});
it('sends JSON mode, minimal output/thinking budgets and an abort signal', async () => {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json({
      candidates: [
        { finishReason: 'STOP', content: { parts: [{ text: '{"status":"ok","number":5}' }] } },
      ],
    }),
  );
  vi.stubGlobal('fetch', mock);
  const result = await new GeminiTextProvider('test').generateStructured({
    ...req,
    temperature: 0,
    maxOutputTokens: 16,
    thinkingBudget: 0,
  });
  expect(result.data).toEqual({ status: 'ok', number: 5 });
  // default model is gemini-3.6-flash, which maps a zero budget to thinkingLevel 'low'
  const init = mock.mock.calls[0]![1]!;
  expect(JSON.parse(String(init.body)).generationConfig).toEqual({
    temperature: 0,
    maxOutputTokens: 16,
    thinkingConfig: { thinkingLevel: 'low' },
    responseMimeType: 'application/json',
  });
  expect(init.signal).toBeInstanceOf(AbortSignal);
  expect(mock).toHaveBeenCalledTimes(1);
});
it.each([
  ['gemini-3.5-flash', { thinkingLevel: 'low' }],
  ['gemini-3.6-flash', { thinkingLevel: 'low' }],
  ['gemini-3-pro-image', { thinkingLevel: 'low' }],
  ['gemini-2.5-flash', { thinkingBudget: 0 }],
] as const)('translates the thinking budget for %s', async (model, expected) => {
  const mock = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }] }),
  );
  vi.stubGlobal('fetch', mock);
  await new GeminiTextProvider('test', model).generateText({ ...req, thinkingBudget: 0 as never });
  expect(JSON.parse(String(mock.mock.calls[0]![1]!.body)).generationConfig.thinkingConfig).toEqual(
    expected as Record<string, unknown>,
  );
  await new GeminiTextProvider('test', model).generateText({
    ...req,
    thinkingBudget: 512 as never,
  });
  const cfg2 = JSON.parse(String(mock.mock.calls[1]![1]!.body)).generationConfig
    .thinkingConfig as Record<string, unknown>;
  expect(cfg2).toEqual(
    model.startsWith('gemini-3') ? { thinkingLevel: 'high' } : { thinkingBudget: 512 },
  );
});
it.each([400, 401, 403, 429, 503])(
  'never leaks raw provider errors or retries internally for HTTP %s',
  async (status) => {
    const mock = vi.fn(async () =>
      Response.json(
        { error: { status: 'RESOURCE_EXHAUSTED', message: 'secret-sentinel' } },
        { status },
      ),
    );
    vi.stubGlobal('fetch', mock);
    const err = await new GeminiTextProvider('secret-sentinel').generateText(req).catch((e) => e);
    expect(err.message).toContain(`HTTP ${status}`);
    expect(JSON.stringify(err)).not.toContain('secret-sentinel');
    expect(err.detail).toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
  },
);
it.each(['MAX_TOKENS', 'SAFETY'])(
  'rejects unfinished or blocked output: %s',
  async (finishReason) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          candidates: [{ finishReason, content: { parts: [{ text: 'partial' }] } }],
        }),
      ),
    );
    await expect(new GeminiTextProvider('test').generateText(req)).rejects.toThrow(/Incomplete/);
  },
);
it('does not retain raw malformed completion text', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ candidates: [{ content: { parts: [{ text: 'secret-sentinel' }] } }] }),
    ),
  );
  const err = await new GeminiTextProvider('test').generateStructured(req).catch((e) => e);
  expect(err.detail).toBeUndefined();
  expect(JSON.stringify(err)).not.toContain('secret-sentinel');
});
it('validates pricing tier', () =>
  expect(() => new GeminiTextProvider('test', 'gemini-2.5-flash', 'invalid')).toThrow(
    /PRICING_TIER/,
  ));
