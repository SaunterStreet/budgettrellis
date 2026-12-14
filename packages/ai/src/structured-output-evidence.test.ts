import { afterEach, expect, it, vi } from 'vitest';
import { createDeepSeekProvider } from './deepseek';
import { StructuredOutputError } from './types';
import { RoutedTextProvider, type CostRecorder } from './control-plane';
afterEach(() => vi.unstubAllGlobals());
it('a paid malformed JSON completion retains final content and reported usage without changing fallback policy', async () => {
  const raw = '{"slots":[{"id":"opening","paragraphs":["Unclosed response"}]}';
  const fetch = vi.fn(async () =>
    Response.json({
      choices: [{ finish_reason: 'stop', message: { content: raw } }],
      usage: { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const costs: Parameters<CostRecorder['record']>[0][] = [];
  const fallback = vi.fn(async () => {
    throw Error('Permanent parse failures must not reroute');
  });
  const routed = new RoutedTextProvider(
    'ARTICLE_GENERATION',
    [
      { label: 'deepseek', model: 'deepseek-flash', provider: createDeepSeekProvider('fixture') },
      {
        label: 'fallback',
        model: 'fixture',
        provider: {
          name: 'fallback',
          configured: true,
          generateText: fallback,
          generateStructured: fallback,
        },
      },
    ],
    { check: async () => null, recordFailure: async () => {}, recordSuccess: async () => {} },
    {
      record: async (value) => {
        costs.push(value);
      },
    },
  );
  const error = await routed
    .generateStructured({
      task: 'article.from-plan',
      promptVersion: 'article-narrative-slots@1',
      prompt: 'Return JSON.',
    })
    .catch((e) => e);
  expect(error).toBeInstanceOf(StructuredOutputError);
  expect(error.output.data).toBe(raw);
  expect(error.output.meta).toMatchObject({
    inputTokens: 120,
    outputTokens: 80,
    totalTokens: 200,
    tokenUsageSource: 'provider',
  });
  expect(costs).toHaveLength(1);
  expect(costs[0]).toMatchObject({ success: false, meta: { inputTokens: 120, outputTokens: 80 } });
  expect(JSON.stringify(error.output)).not.toContain('authorization');
  expect(fallback).not.toHaveBeenCalled();
});
