import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import incident from './fixtures/development-plain23-entry-context.json';
import { readContentPlan } from './content-plan';
import { comparisonDimensionIssues } from './comparison-dimension-quality';
import { reviewFreshSourceUtility, SourceUtilityReviewReceiptError } from './source-utility-review';
import { buildBriefPrompt } from './prompts';
function setup() {
  const old = readContentPlan(incident.cases.find((c) => c.id === 'ar2-holdout-20')!.plan);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@25';
  const vars = {
    readerPromise: old.readerPromise,
    authoringVersion: 'article-skeleton@3' as const,
    requireContentPackage: true,
    topicTitle: old.topicTitle,
    categoryName: 'Budgeting',
    primaryKeyword: old.topicTitle,
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'PINTEREST_ORIENTED',
    internalLinks: [],
  };
  return { old, brief, vars };
}
it('different headings cannot disguise exactly repeated alternative cells; old source remains verifiable', () => {
  const { old, brief } = setup();
  const block = brief.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('fixture');
  block.rows[1] = ['Another heading', ...block.rows[0]!.slice(1)];
  expect(comparisonDimensionIssues(brief).join(' ')).toContain('same complete alternative cells');
  brief.contentPackage!.narrativeOutput = 'plain-slot@23';
  expect(comparisonDimensionIssues(brief)).toEqual([]);
  expect(readContentPlan(old)).toEqual(old);
});
it('the exact human-rejected comparison receives a grounded bounded additional review; a valid rejection is never retried', async () => {
  const { old, brief, vars } = setup();
  const before = JSON.stringify(brief);
  const requests: TextGenerationRequest[] = [];
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => {
      requests.push(r);
      return {
        data: {
          issue: {
            kind: 'REDUNDANT_DIMENSION',
            quote: 'Physical folder chosen by reader',
            reason:
              'Storage place repeats the paper versus digital distinction already given under Record medium; neither cell describes a different reader operation.',
          },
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
  const out = await reviewFreshSourceUtility(provider, brief, vars);
  expect(out.issues[0]).toContain('REDUNDANT_DIMENSION');
  expect(requests).toHaveLength(1);
  expect(requests[0]!.promptVersion).toBe('source-utility-review@15');
  expect(requests[0]!.system).toContain('different reader-use questions');
  expect(JSON.parse(requests[0]!.prompt).source.block).toEqual(old.objects[0]!.block);
  expect(JSON.stringify(brief)).toBe(before);
  expect(buildBriefPrompt(project, vars).promptVersion).toBe('brief-source-design@24');
  expect(buildBriefPrompt(project, vars).prompt).toContain('different actual reader operations');
});
it('the extra quality signal cannot cite a forged difference or edit the source to obtain approval', async () => {
  const { brief, vars } = setup();
  const before = JSON.stringify(brief);
  let calls = 0;
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => {
      calls++;
      return {
        data: {
          issue: {
            kind: 'REDUNDANT_DIMENSION',
            quote: 'Never present in the source',
            reason:
              'This is an ungrounded invented source difference, which must not become a repair instruction.',
          },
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
  await expect(reviewFreshSourceUtility(provider, brief, vars)).rejects.toBeInstanceOf(
    SourceUtilityReviewReceiptError,
  );
  expect(calls).toBe(2);
  expect(JSON.stringify(brief)).toBe(before);
});
