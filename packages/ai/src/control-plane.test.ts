import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  circuitAfterFailure,
  circuitDecision,
  isTransientProviderError,
  RoutedTextProvider,
  type CircuitStore,
  type CostRecorder,
} from './control-plane';
import {
  ProviderNotConfiguredError,
  ProviderResponseError,
  type TextGenerationProvider,
  type TextGenerationResult,
} from './types';
import { decryptSecret, encryptSecret, keyHint } from './crypto';

// ---------------------------------------------------------------------------
// Credential encryption (A2)
// ---------------------------------------------------------------------------

beforeEach(() => {
  process.env['CREDENTIAL_ENCRYPTION_KEY'] = 'a'.repeat(64);
});
afterEach(() => {
  delete process.env['CREDENTIAL_ENCRYPTION_KEY'];
});

it('encrypts and decrypts provider keys with AES-256-GCM', () => {
  const secret = 'sk-live-abc123-very-secret-value';
  const packed = encryptSecret(secret);
  expect(packed).not.toContain(secret);
  expect(packed.startsWith('v1:')).toBe(true);
  expect(packed.split(':')).toHaveLength(4);
  expect(decryptSecret(packed)).toBe(secret);
});

it('masks key hints to the last four characters only', () => {
  expect(keyHint('sk-abcdefghijklmnop')).toBe('…mnop');
  expect(keyHint('1234')).toBe('••••');
});

it('tampered ciphertext fails authentication instead of returning garbage', () => {
  const packed = encryptSecret('secret');
  const parts = packed.split(':');
  const flipped = `${parts[0]}:${parts[1]}:${parts[2]}:${Buffer.from('tampered!').toString('base64')}`;
  expect(() => decryptSecret(flipped)).toThrow();
});

// ---------------------------------------------------------------------------
// Error classification (A5): transient-only fallback
// ---------------------------------------------------------------------------

it('classifies transient vs permanent provider errors', () => {
  const transient = (status: number) => new ProviderResponseError('p', `HTTP ${status}`, status);
  expect(isTransientProviderError(transient(503))).toBe(true);
  expect(isTransientProviderError(transient(429))).toBe(true);
  expect(isTransientProviderError(transient(500))).toBe(true);
  expect(isTransientProviderError(transient(400))).toBe(false);
  expect(isTransientProviderError(transient(401))).toBe(false);
  expect(isTransientProviderError(transient(404))).toBe(false);
  expect(isTransientProviderError(new ProviderResponseError('p', 'empty completion'))).toBe(false);
  expect(isTransientProviderError(new Error('validation failed'))).toBe(false);
  expect(isTransientProviderError(new ProviderNotConfiguredError('p', 'x'))).toBe(false);
});

// ---------------------------------------------------------------------------
// Circuit breaker (A6)
// ---------------------------------------------------------------------------

it('opens the circuit after repeated transient failures and half-opens after cooldown', () => {
  let state = circuitAfterFailure(0);
  for (let i = 1; i < 4; i++) {
    state = circuitAfterFailure(state.consecutiveFailures);
  }
  expect(state.state).toBe('OPEN');
  const justOpened = new Date();
  expect(
    circuitDecision({ state: 'OPEN', consecutiveFailures: 4, openedAt: justOpened }, justOpened)
      .allow,
  ).toBe(false);
  const later = new Date(justOpened.getTime() + 11 * 60_000);
  const afterCooldown = circuitDecision(
    { state: 'OPEN', consecutiveFailures: 4, openedAt: justOpened },
    later,
  );
  expect(afterCooldown.allow).toBe(true);
  expect(afterCooldown.state).toBe('HALF_OPEN');
});

// ---------------------------------------------------------------------------
// Routed provider (A3/A5/A6): order, skip, fallback, bounds
// ---------------------------------------------------------------------------

function fakeProvider(
  name: string,
  behavior: 'ok' | '503' | '400' | 'unconfigured' | 'throw-validation',
): TextGenerationProvider {
  const ok = (model = name): TextGenerationResult<string> => ({
    data: `ok-${name}`,
    meta: {
      provider: name,
      model,
      promptVersion: 'v1',
      timestamp: new Date().toISOString(),
      inputTokens: 1,
      outputTokens: 1,
      tokenUsageSource: 'provider',
    },
  });
  return {
    name,
    configured: behavior !== 'unconfigured',
    generateText: async () => {
      if (behavior === 'ok') return ok();
      if (behavior === '503')
        throw new ProviderResponseError(
          name,
          'HTTP 503 (model overloaded — usually temporary)',
          503,
        );
      if (behavior === '400')
        throw new ProviderResponseError(name, 'HTTP 400 (invalid request)', 400);
      if (behavior === 'unconfigured') throw new ProviderNotConfiguredError(name, 'x');
      throw new Error('Generated article failed validation: blocks at 0');
    },
    generateStructured: async <T>() =>
      (behavior === 'ok'
        ? { ...ok(), data: { ok: true } as T }
        : Promise.reject(new Error('unused'))) as Promise<TextGenerationResult<T>>,
  } as TextGenerationProvider;
}

function harness(
  candidates: { label: string; provider: TextGenerationProvider; model: string }[],
  circuits: Record<
    string,
    { state: string; consecutiveFailures: number; openedAt?: Date | null }
  > = {},
) {
  const failures: { provider: string; reason: string }[] = [];
  const successes: string[] = [];
  const costs: { provider: string; success: boolean; fallbackReason?: string; meta?: unknown }[] =
    [];
  const circuit: CircuitStore = {
    check: async (p) =>
      circuits[p]
        ? {
            state: circuits[p]!.state as 'CLOSED' | 'OPEN' | 'HALF_OPEN',
            consecutiveFailures: circuits[p]!.consecutiveFailures,
            openedAt: circuits[p]!.openedAt ?? null,
          }
        : null,
    recordFailure: async (p, reason) => {
      failures.push({ provider: p, reason });
    },
    recordSuccess: async (p) => {
      successes.push(p);
    },
  };
  const cost: CostRecorder = {
    record: async (i) => {
      costs.push(i as never);
    },
  };
  const routed = new RoutedTextProvider('ARTICLE_GENERATION', candidates, circuit, cost);
  return { routed, failures, successes, costs };
}

const req = { task: 't', promptVersion: 'v1', prompt: 'p' };

it('uses the primary when healthy', async () => {
  const h = harness([
    { label: 'deepseek', provider: fakeProvider('deepseek', 'ok'), model: 'deepseek-flash' },
    { label: 'zai', provider: fakeProvider('zai', 'ok'), model: 'glm-5.3' },
  ]);
  const res = await h.routed.generateText(req);
  expect(res.data).toBe('ok-deepseek');
  expect(h.successes).toEqual(['deepseek']);
  expect(h.costs.filter((c) => c.success)).toHaveLength(1);
});

it('falls back to the next provider on transient failure only', async () => {
  const h = harness([
    { label: 'deepseek', provider: fakeProvider('deepseek', '503'), model: 'deepseek-flash' },
    { label: 'zai', provider: fakeProvider('zai', 'ok'), model: 'glm-5.3' },
  ]);
  const res = await h.routed.generateText(req);
  expect(res.data).toBe('ok-zai');
  expect(h.failures.map((f) => f.provider)).toEqual(['deepseek']);
  expect(h.costs.find((c) => c.provider === 'deepseek')?.fallbackReason).toContain('503');
});

it('does NOT fall back on validation/schema errors', async () => {
  const h = harness([
    {
      label: 'deepseek',
      provider: fakeProvider('deepseek', 'throw-validation'),
      model: 'deepseek-flash',
    },
    { label: 'zai', provider: fakeProvider('zai', 'ok'), model: 'glm-5.3' },
  ]);
  await expect(h.routed.generateText(req)).rejects.toThrow(/validation/);
  expect(h.successes).toHaveLength(0);
});

it('does NOT fall back on 4xx provider errors (request/auth bugs must surface)', async () => {
  const h = harness([
    { label: 'deepseek', provider: fakeProvider('deepseek', '400'), model: 'deepseek-flash' },
    { label: 'zai', provider: fakeProvider('zai', 'ok'), model: 'glm-5.3' },
  ]);
  await expect(h.routed.generateText(req)).rejects.toThrow(/400/);
});

it('skips unconfigured providers and open circuits without spending attempts', async () => {
  const h = harness(
    [
      {
        label: 'deepseek',
        provider: fakeProvider('deepseek', 'unconfigured'),
        model: 'deepseek-flash',
      },
      { label: 'gemini', provider: fakeProvider('gemini', 'ok'), model: 'gemini-3.5-flash' },
      { label: 'zai', provider: fakeProvider('zai', 'ok'), model: 'glm-5.3' },
    ],
    { gemini: { state: 'OPEN', consecutiveFailures: 4, openedAt: new Date() } },
  );
  const res = await h.routed.generateText(req);
  expect(res.data).toBe('ok-zai');
  const geminiCost = h.costs.find((c) => c.provider === 'gemini');
  expect(geminiCost?.fallbackReason).toContain('circuit OPEN');
});

it('bounds total attempts and throws the last transient error when everything fails', async () => {
  const h = harness([
    { label: 'deepseek', provider: fakeProvider('deepseek', '503'), model: 'a' },
    { label: 'zai', provider: fakeProvider('zai', '503'), model: 'b' },
    { label: 'gemini', provider: fakeProvider('gemini', '503'), model: 'c' },
  ]);
  await expect(h.routed.generateText(req)).rejects.toThrow(/503/);
  expect(h.costs.filter((c) => !c.success)).toHaveLength(3);
});

it('reports unconfigured when nothing on the route has credentials', () => {
  const h = harness([
    { label: 'deepseek', provider: fakeProvider('deepseek', 'unconfigured'), model: 'a' },
  ]);
  expect(h.routed.configured).toBe(false);
});

it('adapter-level malformed output never falls back (empty completion / truncation)', async () => {
  const { isTransientProviderError: classify } = await import('./control-plane');
  const empty = new ProviderResponseError(
    'deepseek',
    'empty completion (provider returned no final content)',
  );
  const truncated = new ProviderResponseError(
    'deepseek',
    'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
  );
  expect(classify(empty)).toBe(false);
  expect(classify(truncated)).toBe(false);
  // Malformed structured output must NOT reroute either (A5 contract).
  expect(
    classify(new ProviderResponseError('x', 'returned invalid JSON for a structured request')),
  ).toBe(false);
});

it('retains the circuit opening time when routing and skips a freshly barred provider', async () => {
  const first = fakeProvider('first', '400'),
    second = fakeProvider('second', 'ok');
  const circuit: CircuitStore = {
    check: async (p) =>
      p === 'first' ? { state: 'OPEN', consecutiveFailures: 4, openedAt: new Date() } : null,
    recordFailure: async () => {},
    recordSuccess: async () => {},
  };
  const costs: unknown[] = [];
  const route = new RoutedTextProvider(
    'BRIEF_GENERATION',
    [
      { label: 'first', model: 'm', provider: first },
      { label: 'second', model: 'm', provider: second },
    ],
    circuit,
    {
      record: async (v) => {
        costs.push(v);
      },
    },
  );
  expect((await route.generateText(reqForTest())).data).toBe('ok-second');
  expect(costs).toHaveLength(2);
});
function reqForTest() {
  return { task: 'brief.generate', promptVersion: 'test', prompt: 'Write JSON.' };
}

it('paid truncated responses keep usage once without fallback or circuit mutation', async () => {
  const meta = {
    provider: 'deepseek',
    model: 'm',
    promptVersion: 'article-source-review@15',
    timestamp: 'now',
    inputTokens: 1200,
    outputTokens: 4096,
    thinkingTokens: 4096,
    latencyMs: 200,
    estimatedCostUsd: 0.0053,
  };
  const error = new ProviderResponseError(
    'deepseek',
    'incomplete completion (finish_reason=length)',
    undefined,
    undefined,
    meta,
  );
  let firstCalls = 0,
    fallbackCalls = 0,
    failures = 0;
  const first: TextGenerationProvider = {
    name: 'deepseek',
    configured: true,
    generateText: async () => {
      firstCalls++;
      throw error;
    },
    generateStructured: async () => {
      firstCalls++;
      throw error;
    },
  };
  const fallback: TextGenerationProvider = {
    name: 'fallback',
    configured: true,
    generateText: async () => {
      fallbackCalls++;
      throw Error('must not call');
    },
    generateStructured: async () => {
      fallbackCalls++;
      throw Error('must not call');
    },
  };
  const receipts: unknown[] = [];
  const route = new RoutedTextProvider(
    'ARTICLE_GENERATION',
    [
      { label: 'deepseek', model: 'm', provider: first },
      { label: 'fallback', model: 'm', provider: fallback },
    ],
    {
      check: async () => null,
      recordFailure: async () => {
        failures++;
      },
      recordSuccess: async () => {},
    },
    {
      record: async (r) => {
        receipts.push(r);
      },
    },
  );
  await expect(route.generateStructured(reqForTest())).rejects.toBe(error);
  expect(firstCalls).toBe(1);
  expect(fallbackCalls).toBe(0);
  expect(failures).toBe(0);
  expect(receipts).toEqual([
    {
      provider: 'deepseek',
      model: 'm',
      task: 'ARTICLE_GENERATION',
      success: false,
      meta,
      fallbackReason: undefined,
      latencyMs: 200,
    },
  ]);
});
