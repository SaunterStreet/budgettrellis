import { expect, it } from 'vitest';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-source-review-receipt-wrapper.json';
import { assembleSourceBrief } from './source-planning';
import { reviewFreshSourceUtility, SourceUtilityReviewReceiptError } from './source-utility-review';
import { generateBrief } from './index';
import type { BriefVariables } from './prompts';
const vars: BriefVariables = {
  readerPromise: incident.promise as BriefVariables['readerPromise'],
  authoringVersion: 'article-skeleton@3',
  requireContentPackage: true,
  topicTitle: incident.topic.title,
  primaryKeyword: incident.topic.primaryKeyword,
  secondaryKeywords: incident.topic.secondaryKeywords,
  notes: incident.topic.notes,
  categoryName: 'Budgeting',
  searchIntent: incident.topic.searchIntent,
  pinterestIntent: incident.topic.pinterestIntent,
  internalLinks: [],
};
function provider(reply: (r: TextGenerationRequest, n: number) => unknown) {
  const calls: TextGenerationRequest[] = [];
  return {
    calls,
    api: {
      name: 'fixture',
      configured: true,
      generateText: async () => {
        throw new Error('Text writing is outside this receipt fixture');
      },
      generateStructured: async (r: TextGenerationRequest) => {
        calls.push(r);
        return {
          data: reply(r, calls.length) as never,
          meta: {
            provider: 'fixture',
            model: 'fixture',
            promptVersion: r.promptVersion,
            timestamp: 'now',
            inputTokens: 100,
            outputTokens: 200,
            estimatedCostUsd: 0.001,
          },
        };
      },
    } as TextGenerationProvider,
  };
}
it('exact malformed critic wrapper repairs only its receipt; the valid source is not regenerated or edited', async () => {
  let sourceCalls = 0,
    reviewCalls = 0;
  const p = provider((r) =>
    r.task === 'brief.source-review'
      ? ++reviewCalls === 1
        ? incident.receiptResponse.data
        : { issue: null }
      : (++sourceCalls, incident.sourceResponse.data),
  );
  const rejected: unknown[] = [];
  const before = JSON.stringify(incident.sourceResponse.data);
  const result = await generateBrief(p.api, project, vars, async (meta) => {
    rejected.push(meta);
  });
  expect(sourceCalls).toBe(1);
  expect(reviewCalls).toBe(2);
  expect(rejected).toEqual([]);
  expect(result.brief.contentPackage!.centralSource!.block).toEqual(
    incident.sourceResponse.data.centralSource,
  );
  expect(result.meta.sourceUtilityReview!.sourceUtilityReviewReceiptRecovery).toMatchObject({
    used: true,
    reason: 'SCHEMA',
    firstMeta: { promptVersion: 'source-utility-review@19', estimatedCostUsd: 0.001 },
  });
  const reviews = p.calls.filter((r) => r.task === 'brief.source-review');
  expect(JSON.parse(reviews[0]!.prompt).source).toEqual(JSON.parse(reviews[1]!.prompt).source);
  expect(JSON.parse(reviews[1]!.prompt).formatCorrection).toContain(
    'no type/json_object/API wrapper',
  );
  expect(JSON.stringify(incident.sourceResponse.data)).toBe(before);
});
it('a second malformed receipt stays failed, retaining both paid metadata identities', async () => {
  const brief = assembleSourceBrief(incident.sourceResponse.data, vars) as Parameters<
    typeof reviewFreshSourceUtility
  >[1];
  const p = provider(() => incident.receiptResponse.data);
  const error = await reviewFreshSourceUtility(p.api, brief, vars).catch((e) => e);
  expect(error).toBeInstanceOf(SourceUtilityReviewReceiptError);
  expect(p.calls).toHaveLength(2);
  expect(error.output.meta.sourceUtilityReviewReceiptRecovery.firstMeta.estimatedCostUsd).toBe(
    0.001,
  );
});
it('a valid grounded rejection is never retried to obtain a preferred verdict', async () => {
  const brief = assembleSourceBrief(incident.sourceResponse.data, vars) as Parameters<
    typeof reviewFreshSourceUtility
  >[1];
  const p = provider(() => ({
    issue: {
      kind: 'UNSUPPORTED_PROPERTY',
      quote: incident.sourceResponse.data.centralSource.rows[0]![1],
      reason:
        'This explicit grounded verdict must be returned without fishing for another verdict.',
    },
  }));
  expect((await reviewFreshSourceUtility(p.api, brief, vars)).issues).toHaveLength(1);
  expect(p.calls).toHaveLength(1);
});
it('the historical19 malformed receipt still fails immediately under its retained contract', async () => {
  const brief = assembleSourceBrief(incident.sourceResponse.data, vars) as Parameters<
    typeof reviewFreshSourceUtility
  >[1];
  brief.contentPackage!.narrativeOutput = 'plain-slot@19';
  const p = provider(() => incident.receiptResponse.data);
  await expect(reviewFreshSourceUtility(p.api, brief, vars)).rejects.toBeInstanceOf(
    SourceUtilityReviewReceiptError,
  );
  expect(p.calls).toHaveLength(1);
});

it('a forged quotation cannot become a grounded receipt after bounded recovery', async () => {
  const brief = assembleSourceBrief(incident.sourceResponse.data, vars) as Parameters<
    typeof reviewFreshSourceUtility
  >[1];
  const p = provider(() => ({
    issue: {
      kind: 'UNSUPPORTED_PROPERTY',
      quote: 'Fabricated source text not present in the exact object.',
      reason: 'The quoted text is deliberately forged.',
    },
  }));
  const error = await reviewFreshSourceUtility(p.api, brief, vars).catch((e) => e);
  expect(error).toBeInstanceOf(SourceUtilityReviewReceiptError);
  expect(error.output.meta.sourceUtilityReviewReceiptRecovery.reason).toBe('QUOTE');
  expect(p.calls).toHaveLength(2);
  expect(JSON.parse(p.calls[1]!.prompt).source).toEqual(JSON.parse(p.calls[0]!.prompt).source);
});
