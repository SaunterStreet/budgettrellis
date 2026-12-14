import { expect, it } from 'vitest';
import { RoutedTextProvider, type CostRecorder } from './control-plane';
import {
  ProviderAccountingError,
  ProviderResponseError,
  StructuredOutputError,
  physicalAttemptAccountingKey,
  type GenerationMetadata,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from './types';

const request: TextGenerationRequest = {
  task: 'brief.evidence-extract',
  promptVersion: 'evidence-ledger-extraction@1',
  prompt: 'Synthetic request content must never enter a cost receipt.',
  accountingKey: 'research-evidence:project:topic:packet:logical-call',
};
const metadata = (provider: string, tokens = 100): GenerationMetadata => ({
  provider,
  model: `${provider}-model`,
  promptVersion: request.promptVersion,
  timestamp: '2026-10-08T00:00:02.000Z',
  inputTokens: tokens,
  outputTokens: 20,
  estimatedCostUsd: 0.001,
  tokenUsageSource: 'provider',
});
type Handler = (req: TextGenerationRequest) => Promise<TextGenerationResult<unknown>>;
function harness(handlers: Handler[], failCostOrdinal?: number, openFirst = false) {
  const costs: Parameters<CostRecorder['record']>[0][] = [],
    calls: number[] = [],
    stored = new Map<string, string>();
  const candidates = handlers.map((handler, i) => {
    const invoke = async (req: TextGenerationRequest) => {
      calls.push(i);
      return handler(req);
    };
    const provider: TextGenerationProvider = {
      name: `provider-${i}`,
      configured: true,
      generateText: async (req) => (await invoke(req)) as TextGenerationResult<string>,
      generateStructured: async <T>(req: TextGenerationRequest) =>
        (await invoke(req)) as TextGenerationResult<T>,
    };
    return { label: provider.name, model: `${provider.name}-model`, provider };
  });
  const route = new RoutedTextProvider(
    'BRIEF_GENERATION',
    candidates,
    {
      check: async (name) =>
        openFirst && name === 'provider-0'
          ? { state: 'OPEN', consecutiveFailures: 4, openedAt: new Date() }
          : null,
      recordSuccess: async () => {},
      recordFailure: async () => {},
    },
    {
      record: async (input) => {
        costs.push(input);
        if (failCostOrdinal !== undefined && input.attemptOrdinal === failCostOrdinal)
          throw Error('Unconfirmed cost persistence');
        if (!input.accountingKey) return;
        const key = physicalAttemptAccountingKey(input.accountingKey, input.attemptOrdinal!),
          id = stored.get(key) ?? `cost-${stored.size + 1}`;
        stored.set(key, id);
        return { id };
      },
    },
  );
  return { route, costs, calls, stored };
}

it('records a paid transient failure before fallback and returns both exact physical receipts', async () => {
  const h = harness([
    async () => {
      throw new ProviderResponseError(
        'provider-0',
        'transient fixture',
        502,
        undefined,
        metadata('provider-0'),
      );
    },
    async () => {
      expect(h.costs).toHaveLength(1);
      expect(h.stored.size).toBe(1);
      return { data: { claims: [] }, meta: metadata('provider-1', 200) };
    },
  ]);
  const result = await h.route.generateStructured(request);
  expect(result.meta.physicalAttempts).toMatchObject([
    { attemptOrdinal: 1, success: false, costId: 'cost-1', usage: { inputTokens: 100 } },
    { attemptOrdinal: 2, success: true, costId: 'cost-2', usage: { inputTokens: 200 } },
  ]);
  expect(h.costs.map((c) => c.attemptOrdinal)).toEqual([1, 2]);
  expect(result.meta.physicalAttempts!.map((r) => r.idempotencyKey)).toEqual([
    physicalAttemptAccountingKey(request.accountingKey!, 1),
    physicalAttemptAccountingKey(request.accountingKey!, 2),
  ]);
  expect(JSON.stringify(result.meta.physicalAttempts)).not.toContain(request.prompt);
});

it('a paid malformed terminal response retains its one physical receipt and does not fall back', async () => {
  const h = harness([
    async () => {
      throw new StructuredOutputError('provider-0', {
        data: '{"claims":',
        meta: metadata('provider-0'),
      });
    },
    async () => ({ data: 'must not run', meta: metadata('provider-1') }),
  ]);
  const error = await h.route.generateStructured(request).catch((e) => e);
  expect(error).toBeInstanceOf(StructuredOutputError);
  expect(error.physicalAttempts).toMatchObject([{ success: false, costId: 'cost-1' }]);
  expect(error.output.meta.physicalAttempts).toEqual(error.physicalAttempts);
  expect(error.output.data).toBe('{"claims":');
  expect(h.calls).toEqual([0]);
});

it('unknown usage remains absent, open circuits remain recorded and actual calls stay bounded', async () => {
  const h = harness(
    Array.from({ length: 5 }, () => async () => {
      throw new ProviderResponseError('fixture', 'unknown-usage transient', 503);
    }),
    undefined,
    true,
  );
  const error = await h.route.generateStructured(request).catch((e) => e);
  expect(error).toBeInstanceOf(ProviderResponseError);
  expect(h.calls).toEqual([1, 2, 3]);
  expect(h.costs).toHaveLength(4);
  expect(h.costs[0]).toMatchObject({ fallbackReason: 'circuit OPEN' });
  expect(h.costs[0]!.accountingKey).toBeUndefined();
  expect(error.metadata).toBeUndefined();
  expect(error.physicalAttempts).toHaveLength(3);
  expect(error.physicalAttempts.every((r: { usage?: unknown }) => r.usage === undefined)).toBe(
    true,
  );
});

it('a cost checkpoint failure after a paid return is an unresolved accounting outcome and never opens fallback', async () => {
  const h = harness(
    [
      async () => ({ data: { claims: [] }, meta: metadata('provider-0') }),
      async () => ({ data: 'must not run', meta: metadata('provider-1') }),
    ],
    1,
  );
  const error = await h.route.generateStructured(request).catch((e) => e);
  expect(error).toBeInstanceOf(ProviderAccountingError);
  expect(error.physicalAttempts).toMatchObject([
    { attemptOrdinal: 1, success: true, usage: { inputTokens: 100 } },
  ]);
  expect(error.physicalAttempts[0].costId).toBeUndefined();
  expect(h.calls).toEqual([0]);
  expect(h.costs).toHaveLength(1);
});
