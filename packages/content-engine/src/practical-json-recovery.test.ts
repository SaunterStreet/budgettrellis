import { expect, it, vi } from 'vitest';
import {
  StructuredOutputError,
  ProviderAccountingError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief, generateContentPlan, readContentPlan } from './index';
import { derivePracticalReaderPromise } from './reader-promise';
const topic = {
  title: '3 Gathering Booking Checks',
  primaryKeyword: 'gathering booking checks',
  pinterestIntent: 'PINTEREST_ORIENTED',
  notes:
    'Central utility is the exact checklist. Exact checks: Confirm the event date; Read the cancellation terms; Mark details still unknown.',
};
const vars = {
  practicalAuthoring: true,
  authoringVersion: 'article-skeleton@3' as const,
  requireContentPackage: true,
  readerPromise: derivePracticalReaderPromise(topic),
  topicTitle: topic.title,
  notes: topic.notes,
  primaryKeyword: topic.primaryKeyword,
  secondaryKeywords: [],
  categoryName: 'Household',
  searchIntent: 'informational',
  pinterestIntent: topic.pinterestIntent,
};
const meta = {
  provider: 'fixture',
  model: 'fixture',
  promptVersion: 'brief-practical-source@1',
  timestamp: '2026-10-09T00:00:00Z',
  inputTokens: 120,
  outputTokens: 80,
  estimatedCostUsd: 0.002,
};
const malformed = () =>
  new StructuredOutputError('fixture', {
    data: '{"centralUtilityName":"Gathering booking checks",}',
    meta,
  });
it('replaces completed malformed JSON exactly once on the same frozen input and seals the complete result normally', async () => {
  const calls: TextGenerationRequest[] = [];
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => {
      calls.push(r);
      if (calls.length === 1) throw malformed();
      return {
        data: { centralUtilityName: 'Gathering booking checks' },
        meta: { ...meta, promptVersion: r.promptVersion },
      };
    },
  } as unknown as TextGenerationProvider;
  const rejected = vi.fn();
  const result = await generateBrief(provider, project, vars, rejected);
  expect(calls).toHaveLength(2);
  expect(calls[1]!.variables).toEqual(calls[0]!.variables);
  expect(calls[1]!.schemaHint).toEqual(calls[0]!.schemaHint);
  expect(calls[1]!.prompt).toContain(calls[0]!.prompt);
  expect(result.meta.packagePlanningRetry).toEqual({
    used: true,
    reasons: ['STRUCTURED_JSON'],
    firstMeta: meta,
  });
  expect(rejected).not.toHaveBeenCalled(); // failed physical call is already route-accounted
  const { plan } = await generateContentPlan(provider, {
    articleId: 'generic-json-article',
    projectId: 'generic-json-project',
    topicId: 'generic-json-topic',
    briefId: 'generic-json-brief',
    topicTitle: topic.title,
    readerPromise: vars.readerPromise,
    brief: result.brief,
    internalLinks: [],
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(calls).toHaveLength(2);
});
it.each(['invalid-json', 'invalid-schema'] as const)(
  'a second %s fails honestly rather than starting another replacement loop',
  async (kind) => {
    let calls = 0;
    const provider = {
      generateStructured: async () => {
        calls++;
        if (calls === 1 || kind === 'invalid-json') throw malformed();
        return { data: { centralUtilityName: 'Checks and' }, meta };
      },
    } as unknown as TextGenerationProvider;
    await expect(generateBrief(provider, project, vars)).rejects.toThrow();
    expect(calls).toBe(2);
  },
);
it('an unknown paid accounting outcome cannot enter JSON recovery', async () => {
  let calls = 0;
  const error = new ProviderAccountingError([], meta);
  const provider = {
    generateStructured: async () => {
      calls++;
      throw error;
    },
  } as unknown as TextGenerationProvider;
  await expect(generateBrief(provider, project, vars)).rejects.toBe(error);
  expect(calls).toBe(1);
});
