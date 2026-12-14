import { afterEach, expect, it, vi } from 'vitest';
import { createDeepSeekProvider } from './deepseek';
import { createZaiProvider } from './zai';
import { extractJson } from './openai-compatible';

afterEach(() => vi.unstubAllGlobals());

const req = {
  task: 'article.generate',
  promptVersion: 'article@v1',
  prompt: 'Write the article as JSON.',
  system: 'You are an editor.',
};

function chatResponse(overrides: Record<string, unknown> = {}, status = 200) {
  return Response.json(
    {
      choices: [{ message: { content: '{"title":"How to Save"}' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 800,
        total_tokens: 920,
        completion_tokens_details: { reasoning_tokens: 140 },
      },
      ...overrides,
    },
    { status },
  );
}

it('deepseek: sends OpenAI-compatible JSON-mode request and parses provider usage', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createDeepSeekProvider('sk-test', 'deepseek-flash');
  const result = await provider.generateStructured(req);
  expect(result.data).toEqual({ title: 'How to Save' });
  const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe('https://api.deepseek.com/chat/completions');
  const body = JSON.parse(String(init.body));
  expect(body.model).toBe('deepseek-flash');
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages[0]).toEqual({ role: 'system', content: 'You are an editor.' });
  expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-test');
  expect(result.meta).toMatchObject({
    inputTokens: 120,
    outputTokens: 800,
    thinkingTokens: 140,
    tokenUsageSource: 'provider',
    latencyMs: expect.any(Number),
  });
  // Conservative PEAK-rate estimate: 120*$0.30/M + 940*$1.20/M (incl. reasoning)
  expect(result.meta.estimatedCostUsd).toBeCloseTo(0.000996, 6);
});

it('deepseek v4-pro: no unverified pricing — estimate stays unavailable', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => chatResponse()),
  );
  const provider = createDeepSeekProvider('sk-test', 'deepseek-v4-pro');
  const result = await provider.generateStructured(req);
  expect(result.meta.estimatedCostUsd).toBeUndefined();
});

it('structured source envelopes satisfy the JSON-mode wire requirement even without the format word', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createDeepSeekProvider('fixture-key', 'deepseek-flash');
  const sourcePrompt = 'Write only {"prose":["one source-bound paragraph"]}.';
  await provider.generateStructured({
    ...req,
    prompt: sourcePrompt,
    system: 'Use only the retained source.',
  });
  const body = JSON.parse(String(mock.mock.calls[0]![1]!.body));
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages[0]).toEqual({
    role: 'system',
    content: 'Use only the retained source.\nReturn one valid JSON object.',
  });
  expect(body.messages[1]).toEqual({ role: 'user', content: sourcePrompt });
  expect(req.system).toBe('You are an editor.');
});

it('zai: glm-5.3 always thinks — sends thinking enabled with low effort', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createZaiProvider('zk-test', 'glm-5.3');
  await provider.generateStructured(req);
  const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe('https://api.z.ai/api/paas/v4/chat/completions');
  const body = JSON.parse(String(init.body));
  expect(body.thinking).toEqual({ type: 'enabled' });
  expect(body.reasoning_effort).toBe('low');
  expect(body.response_format).toEqual({ type: 'json_object' });
});

it('zai: glm-4.x honors thinking disabled for cheap tasks', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createZaiProvider('zk-test', 'glm-4.7');
  await provider.generateText({ ...req, thinkingBudget: 0 });
  const body = JSON.parse(
    String((mock.mock.calls[0] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(body.thinking).toEqual({ type: 'disabled' });
});

it.each([429, 500, 503])('classifies HTTP %s as transient-capable status', async (status) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => chatResponse({}, status)),
  );
  const provider = createDeepSeekProvider('sk-test');
  const err = await provider.generateText(req).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  expect((err as ProviderResponseErrorLike).status).toBe(status);
});

it.each([400, 401, 402])('surfaces HTTP %s without transient status', async (status) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => chatResponse({}, status)),
  );
  const provider = createDeepSeekProvider('sk-test');
  const err = await provider.generateText(req).catch((e: unknown) => e);
  expect((err as ProviderResponseErrorLike).status).toBe(status);
  expect((err as ProviderResponseErrorLike).message).toContain(String(status));
});

it('rejects empty completions (DeepSeek json_object known issue) without detail leakage', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        choices: [{ message: { content: '' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 5 },
      }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  const err = await provider.generateStructured(req).catch((e: unknown) => e);
  expect((err as Error).message).toContain('empty completion');
});

it('rejects non-stop finish reasons (length cut-offs)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ choices: [{ message: { content: '{"trunc' }, finish_reason: 'length' }] }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  await expect(provider.generateStructured(req)).rejects.toThrow(/incomplete completion/);
});

it('falls back to local token estimates when usage is absent', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ choices: [{ message: { content: '{"ok":1}' }, finish_reason: 'stop' }] }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  const result = await provider.generateStructured(req);
  expect(result.meta.tokenUsageSource).toBe('estimated');
  expect(result.meta.inputTokens).toBeGreaterThan(0);
});

it('extracts JSON from fenced or prose-wrapped responses', () => {
  expect(extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
  expect(extractJson('Sure! Here it is:\n{"a": {"b": 2}} hope that helps')).toBe('{"a": {"b": 2}}');
  expect(() => extractJson('no json here')).toThrow();
});

it('fails fast without credentials', async () => {
  const provider = createDeepSeekProvider(undefined);
  await expect(provider.generateText(req)).rejects.toThrow(/configured/);
});

interface ProviderResponseErrorLike extends Error {
  status?: number;
}

// ---------------------------------------------------------------------------
// Production regression: DeepSeek thinking exhausted max_tokens (deepseek-flash)
// ---------------------------------------------------------------------------

it('deepseek: sends thinking disabled by default (budget-exhaustion fix)', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createDeepSeekProvider('sk-test', 'deepseek-flash');
  await provider.generateStructured(req);
  const body = JSON.parse(
    String((mock.mock.calls[0] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(body.thinking).toEqual({ type: 'disabled' });
});

it('deepseek: thinkingBudget > 0 re-enables thinking explicitly', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createDeepSeekProvider('sk-test', 'deepseek-flash');
  await provider.generateStructured({ ...req, thinkingBudget: 2048 });
  const body = JSON.parse(
    String((mock.mock.calls[0] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(body.thinking).toEqual({ type: 'enabled' });
});

it('reports finish_reason=length (thinking budget exhaustion) with actionable wording', async () => {
  // Exact production shape: reasoning consumed the budget; content empty/truncated.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        choices: [
          {
            message: { content: '', reasoning_content: 'x'.repeat(1600) },
            finish_reason: 'length',
          },
        ],
        usage: {
          prompt_tokens: 84,
          completion_tokens: 384,
          completion_tokens_details: { reasoning_tokens: 360 },
        },
      }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  const err = await provider.generateStructured(req).catch((e: unknown) => e);
  expect((err as Error).message).toContain('finish_reason=length');
  expect((err as Error).message).toContain('max_tokens');
  expect((err as ProviderResponseErrorLike).status).toBeUndefined(); // not transient
  const paid = err as {
    metadata: {
      inputTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      estimatedCostUsd: number;
    };
  };
  expect(paid.metadata).toMatchObject({ inputTokens: 84, outputTokens: 384, thinkingTokens: 360 });
  expect(paid.metadata.estimatedCostUsd).toBeCloseTo((84 * 0.3 + 384 * 1.2) / 1e6, 6);
  expect(JSON.stringify(err)).not.toContain('x'.repeat(50));
});

it('genuinely empty provider response (finish stop) still throws, never uses reasoning as content', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        choices: [
          {
            message: { content: null, reasoning_content: 'the answer is 42' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 5 },
      }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  const err = await provider.generateStructured(req).catch((e: unknown) => e);
  expect((err as Error).message).toContain('empty completion');
  expect((err as Error).message).not.toContain('42');
});

it('successful thinking-mode extraction: final content parsed, reasoning kept only as token metadata', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        choices: [
          {
            message: { content: '{"title":"T"}', reasoning_content: 'thinking...' },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 500,
          total_tokens: 600,
          completion_tokens_details: { reasoning_tokens: 300 },
        },
      }),
    ),
  );
  const provider = createDeepSeekProvider('sk-test');
  const result = await provider.generateStructured(req);
  expect(result.data).toEqual({ title: 'T' });
  expect(result.meta.thinkingTokens).toBe(300);
  expect(result.meta.tokenUsageSource).toBe('provider');
});

it('real timeout is transient, bounded and never exposes raw request details', async () => {
  const { isTransientProviderError, RoutedTextProvider } = await import('./control-plane');
  const timeout = new DOMException('private-request-sentinel', 'TimeoutError');
  const fetchMock = vi.fn().mockRejectedValueOnce(timeout).mockResolvedValueOnce(chatResponse());
  vi.stubGlobal('fetch', fetchMock);
  const records: unknown[] = [];
  const routed = new RoutedTextProvider(
    'BRIEF_GENERATION',
    [
      {
        label: 'deepseek',
        model: 'deepseek-flash',
        provider: createDeepSeekProvider('credential-sentinel'),
      },
      {
        label: 'zai',
        model: 'glm-5.3-flash',
        provider: createZaiProvider('credential-sentinel', 'glm-5.3-flash'),
      },
    ],
    { check: async () => null, recordSuccess: async () => {}, recordFailure: async () => {} },
    {
      record: async (v) => {
        records.push(v);
      },
    },
  );
  expect((await routed.generateStructured(req)).data).toEqual({ title: 'How to Save' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(records).toHaveLength(2);
  expect(JSON.stringify(records)).not.toContain('private-request-sentinel');
  expect(JSON.stringify(records)).not.toContain('credential-sentinel');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeout));
  const err = await createDeepSeekProvider('credential-sentinel')
    .generateStructured(req)
    .catch((e) => e);
  expect(err.status).toBe(504);
  expect(isTransientProviderError(err)).toBe(true);
  expect(err.message).not.toContain('sentinel');
});

it.each(['ECONNRESET', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'])(
  'known transient network cause %s can use the configured fallback',
  async (code) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('private-request-sentinel', { cause: { code } })),
    );
    const err = await createDeepSeekProvider('credential-sentinel')
      .generateStructured(req)
      .catch((e) => e);
    expect(err.status).toBe(503);
    expect(JSON.stringify(err)).not.toContain('sentinel');
  },
);

it('certificate failures do not silently switch providers', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValue(
        new Error('private-request-sentinel', { cause: { code: 'CERT_HAS_EXPIRED' } }),
      ),
  );
  const err = await createDeepSeekProvider('credential-sentinel')
    .generateStructured(req)
    .catch((e) => e);
  expect(err.status).toBeUndefined();
  expect(JSON.stringify(err)).not.toContain('sentinel');
});

it('HTTP 200 followed by a timed-out completion body reaches bounded fallback instead of empty-content failure', async () => {
  const { RoutedTextProvider } = await import('./control-plane');
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw new DOMException('private-body-sentinel', 'AbortError');
      },
    })
    .mockResolvedValueOnce(chatResponse());
  vi.stubGlobal('fetch', fetchMock);
  const records: unknown[] = [];
  const route = new RoutedTextProvider(
    'BRIEF_GENERATION',
    [
      {
        label: 'deepseek',
        model: 'deepseek-flash',
        provider: createDeepSeekProvider('credential-sentinel'),
      },
      {
        label: 'zai',
        model: 'glm-5.3-flash',
        provider: createZaiProvider('credential-sentinel', 'glm-5.3-flash'),
      },
    ],
    { check: async () => null, recordFailure: async () => {}, recordSuccess: async () => {} },
    {
      record: async (v) => {
        records.push(v);
      },
    },
  );
  expect((await route.generateStructured(req)).data).toEqual({ title: 'How to Save' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(records[0]).toMatchObject({ success: false });
  expect(JSON.stringify(records)).not.toContain('sentinel');
});

it('a permanent credential status remains permanent even when its body cannot be read', async () => {
  const body = vi.fn().mockRejectedValue(new DOMException('private-body-sentinel', 'AbortError'));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: body }));
  const err = await createDeepSeekProvider('credential-sentinel')
    .generateStructured(req)
    .catch((e) => e);
  expect(err.status).toBe(401);
  expect(body).not.toHaveBeenCalled();
  expect(JSON.stringify(err)).not.toContain('sentinel');
});

it.each([
  ['glm-5.3-flash', 0.000418],
  ['glm-5.3-flashx', 0.001044],
  ['glm-5.3', 0.003688],
] as const)('zai: %s retains a labeled conservative official token estimate', (model, cost) => {
  vi.stubGlobal('fetch', async () => chatResponse());
  return createZaiProvider('credential-sentinel', model)
    .generateStructured(req)
    .then((result) => expect(result.meta.estimatedCostUsd).toBe(cost));
});

it('an explicit low effort remains bounded and cannot turn thinking on by itself', async () => {
  const mock = vi.fn(async (_u: string, _i?: RequestInit) => chatResponse());
  vi.stubGlobal('fetch', mock);
  const provider = createDeepSeekProvider('fixture-key', 'deepseek-flash');
  await provider.generateStructured({
    ...req,
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 4096,
  });
  const first = JSON.parse(
    String((mock.mock.calls[0] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(first.thinking).toEqual({ type: 'enabled' });
  expect(first.reasoning_effort).toBe('low');
  expect(first.max_tokens).toBe(4096);
  await provider.generateStructured({ ...req, thinkingBudget: 0, thinkingEffort: 'low' });
  const second = JSON.parse(
    String((mock.mock.calls[1] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(second.thinking).toEqual({ type: 'disabled' });
  expect(second.reasoning_effort).toBeUndefined();
});

it('the exact Z.AI completed response preserves its sole balanced JSON object despite stray suffix punctuation', () => {
  expect(extractJson('{"issue":null}\n\n,\n}\n')).toBe('{"issue":null}');
  expect(
    JSON.parse(
      extractJson('{"note":"A } brace and an escaped \\" quote", "nested":{"ok":true}} trailing }'),
    ),
  ).toEqual({ note: 'A } brace and an escaped " quote', nested: { ok: true } });
  expect(() => extractJson('{"a":1} {"a":2}')).toThrow('ambiguous');
  expect(() => extractJson('{"issue":{"kind":"SOURCE_SCOPE"')).toThrow('incomplete');
  expect(() => JSON.parse(extractJson('{"issue":null,}'))).toThrow();
});
