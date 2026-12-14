import { expect, it } from 'vitest';
import {
  ProviderResponseError,
  RoutedTextProvider,
  type CostRecorder,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type GenerationMetadata,
} from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief, generateContentPlan, readContentPlan } from './index';
import { designCases } from './fixtures/designed-package';
const vars = (f: ReturnType<typeof designCases.categories>) => ({
  readerPromise: f.promise,
  requireContentPackage: true,
  authoringVersion: 'article-skeleton@3' as const,
  topicTitle: f.context.topicTitle,
  categoryName: 'Household',
  primaryKeyword: 'household',
  secondaryKeywords: [],
  searchIntent: 'informational',
  pinterestIntent: f.promise.kind,
  internalLinks: [],
});
const firstMeta: GenerationMetadata = {
  provider: 'fixture',
  model: 'fixture',
  promptVersion: 'brief-source-design@19',
  timestamp: 'now',
  inputTokens: 500,
  outputTokens: 8192,
  estimatedCostUsd: 0.01,
};
it('recovers the characterized paid length truncation once on the same provider without accepting incomplete source', async () => {
  const f = designCases.categories(),
    calls: TextGenerationRequest[] = [],
    receipts: GenerationMetadata[] = [];
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => {
      calls.push(r);
      if (calls.length === 1)
        throw new ProviderResponseError(
          'fixture',
          'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
          undefined,
          undefined,
          firstMeta,
        );
      return {
        data:
          r.task === 'brief.source-review'
            ? { issue: null }
            : {
                centralUtilityName: f.context.brief.contentPackage!.centralUtilityName,
                centralSource: f.context.brief.contentPackage!.centralSource!.block,
              },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  const result = await generateBrief(provider, project, vars(f), async (m) => {
    receipts.push(m);
  });
  expect(calls).toHaveLength(3);
  expect(calls[0]).toMatchObject({
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 8192,
  });
  expect(calls[1]).toMatchObject({
    thinkingBudget: 0,
    maxOutputTokens: 8192,
    promptVersion: 'brief-completion-recovery@1',
  });
  expect(calls[1]!.thinkingEffort).toBeUndefined();
  expect(calls[1]!.prompt).toBe(calls[0]!.prompt);
  expect(calls[1]!.schemaHint).toEqual(calls[0]!.schemaHint);
  expect(receipts).toEqual([]);
  expect(result.meta.completionRecovery).toEqual({
    used: true,
    reason: 'LENGTH_TRUNCATED',
    firstMeta,
  });
  const { plan } = await generateContentPlan(provider, { ...f.context, brief: result.brief });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.objects[0]!.block).toEqual(f.plan.objects[0]!.block);
});
it.each([
  new ProviderResponseError('fixture', 'timeout', 503, undefined, firstMeta),
  new ProviderResponseError(
    'fixture',
    'empty completion (provider returned no final content)',
    undefined,
    undefined,
    firstMeta,
  ),
  new ProviderResponseError(
    'fixture',
    'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
  ),
])('never retries an unavailable, ambiguous or unaccounted provider outcome', async (error) => {
  let count = 0;
  const provider = {
    generateStructured: async () => {
      count++;
      throw error;
    },
  } as unknown as TextGenerationProvider;
  await expect(generateBrief(provider, project, vars(designCases.categories()))).rejects.toBe(
    error,
  );
  expect(count).toBe(1);
});
it('a second truncated completion remains a reported provider failure, with no endless retry', async () => {
  let count = 0,
    receipts = 0;
  const error = new ProviderResponseError(
    'fixture',
    'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
    undefined,
    undefined,
    firstMeta,
  );
  const provider = {
    generateStructured: async () => {
      count++;
      throw error;
    },
  } as unknown as TextGenerationProvider;
  await expect(
    generateBrief(provider, project, vars(designCases.categories()), async () => {
      receipts++;
    }),
  ).rejects.toBe(error);
  expect(count).toBe(2);
  expect(receipts).toBe(0);
});

it('the real router charges the truncated attempt exactly once; brief contract accounting adds no duplicate', async () => {
  const f = designCases.categories();
  const costs: Parameters<CostRecorder['record']>[0][] = [];
  let calls = 0,
    contractReceipts = 0;
  const raw: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('unexpected text request');
    },
    generateStructured: async (r) => {
      calls++;
      if (calls === 1)
        throw new ProviderResponseError(
          'fixture',
          'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
          undefined,
          undefined,
          firstMeta,
        );
      return {
        data: (r.task === 'brief.source-review'
          ? { issue: null }
          : {
              centralUtilityName: f.context.brief.contentPackage!.centralUtilityName,
              centralSource: f.context.brief.contentPackage!.centralSource!.block,
            }) as never,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  };
  const routed = new RoutedTextProvider(
    'BRIEF_GENERATION',
    [{ label: 'fixture', model: 'fixture', provider: raw }],
    {
      check: async () => null,
      recordFailure: async () => {
        throw Error('permanent truncation must not open circuit');
      },
      recordSuccess: async () => {},
    },
    {
      record: async (c) => {
        costs.push(c);
      },
    },
  );
  await generateBrief(routed, project, vars(f), async () => {
    contractReceipts++;
  });
  expect(costs).toHaveLength(3);
  expect(costs.filter((c) => !c.success)).toHaveLength(1);
  expect(costs.find((c) => !c.success)!.meta).toMatchObject({
    inputTokens: 500,
    outputTokens: 8192,
  });
  expect(contractReceipts).toBe(0);
});
