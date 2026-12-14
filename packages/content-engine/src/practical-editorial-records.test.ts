/** Offline verdict fixtures test review propagation, not model understanding. */
import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { designedPackage } from './fixtures/designed-package';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection, articlePlanIssues } from './content-plan';
import { planHash } from './plan-contract';
import {
  generatePracticalArticle,
  PRACTICAL_DRAFT_PROMPT,
  PRACTICAL_REVIEW_PROMPT,
} from './practical-article';

function costPlan() {
  const f = designedPackage(
    {
      title: 'Household Project Cost Reference',
      primaryKeyword: 'household project costs',
      pinterestIntent: 'REFERENCE',
      notes:
        'Use a reference of quoted costs, included components, additional costs and personal records; no default amounts.',
    },
    {
      type: 'table',
      columns: ['Term', 'Meaning'],
      rows: [
        ['Quoted total', 'The quoted amount already includes materials and tools'],
        ['Additional transport cost', 'A monetary charge outside the quoted total, if confirmed'],
        ['Price difference', 'A comparison between alternatives, not another expense'],
        ['Travel time', 'A duration record, kept separate from monetary costs'],
        ['Receipt amount', 'Only the readable amount the document actually shows'],
      ],
    },
  );
  f.context.brief.contentPackage!.articleWriting = 'WHOLE_ARTICLE';
  const catalog = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((entry) => entry.id) }, f.context, {
    catalogSemantics: 7,
  });
}
const cases = [
  {
    name: 'overlapping quoted total and components',
    bad: 'Add the quoted total, its included materials and tools, separate transport and the price difference to find your cost.',
    good: 'Count the quoted total once. Add transport only if charged separately; included materials and tools and the price difference are not additional costs.',
    feedback:
      'The sum counts included materials and tools again and adds a price comparison as a new expense. Sum only confirmed additional monetary charges alongside the quote once.',
    instruction: 'Distinguish component cost, included cost, additional cost and total.',
  },
  {
    name: 'different measurement units in a money total',
    bad: 'Add the amount paid, the travel distance and the work hours for the total cost.',
    good: 'Keep travel distance and work hours in their own units; sum only monetary charges for the cost total.',
    feedback:
      'The instruction adds distance and duration to money. Keep those measurements separate from the monetary total.',
    instruction: 'dates, counts, distances and time are not money',
  },
  {
    name: 'known zero hidden as a blank',
    bad: 'If no spending occurred, leave the amount blank; a blank month counts as a confirmed zero.',
    good: 'Record zero for confirmed no spending. Use unknown for an unestablished amount, missing for absent evidence and not applicable when the cost does not apply.',
    feedback:
      'A confirmed zero and an unfilled entry are different evidence states. Record a known zero explicitly rather than treating a blank as proof of no spending.',
    instruction: 'known zero, unknown amount, missing evidence and not-applicable are distinct',
  },
  {
    name: 'unknown, missing and not applicable collapsed',
    bad: 'If the receipt is missing or the cost does not apply, record zero for both and use the same blank for unknown amounts.',
    good: 'Keep a cost that does not apply distinct from missing evidence. A missing receipt does not establish an amount, and an unknown amount remains unknown.',
    feedback:
      'Missing evidence does not prove zero spending, and a cost that does not apply is not an unknown amount. Keep each state labeled separately.',
    instruction: 'turn an unknown amount into zero',
  },
  {
    name: 'unreadable receipt amount inferred from a readable date',
    bad: 'An unreadable amount can be filled from the readable date; if the date is present the spending total is confirmed.',
    good: 'Transcribe a readable date and leave the amount unknown until a document actually shows it.',
    feedback:
      'The readable date does not establish an unreadable amount. Preserve the date while leaving the unsupported amount unknown.',
    instruction: 'An unreadable amount remains unknown even if another field is readable',
  },
  {
    name: 'whole mixed-category bill assigned to one category',
    bad: 'If one receipt includes project supplies and groceries, enter its whole total as project supplies and note the groceries in the description.',
    good: 'Keep the whole-bill amount separate. Transcribe the supplies amount only when documented; otherwise the supplies allocation remains unknown.',
    feedback:
      'A bill containing supplies and groceries does not prove its whole amount is supplies spending. Use documented category amounts or keep the allocation unknown.',
    instruction:
      'a mixed-category bill cannot establish a category total without documented category amounts',
  },
];

it.each(cases)(
  'one independent editorial rejection permits one safe rewrite for $name',
  async (test) => {
    const plan = costPlan(),
      before = planHash(plan),
      requests: TextGenerationRequest[] = [];
    let draftCount = 0,
      reviewCount = 0;
    const provider = {
      name: 'offline-editorial-verdict',
      configured: true,
      generateText: async () => {
        throw Error('Unexpected separate prose call.');
      },
      generateStructured: async (request: TextGenerationRequest) => {
        requests.push(request);
        const data =
          request.promptVersion === PRACTICAL_DRAFT_PROMPT
            ? {
                excerpt:
                  'Use your own project records to distinguish amounts, costs and unconfirmed details.',
                blocks: [
                  {
                    type: 'paragraph',
                    text: 'Review your own quote and records before planning the project.',
                  },
                  { type: 'heading', level: 2, text: plan.briefSnapshot.outline[0]!.heading },
                  { type: 'paragraph', text: ++draftCount === 1 ? test.bad : test.good },
                ],
              }
            : ++reviewCount === 1
              ? { passed: false, feedback: [test.feedback] }
              : { passed: true, feedback: [] };
        return {
          data,
          meta: {
            provider: 'offline-editorial-verdict',
            model: 'fixture',
            promptVersion: request.promptVersion,
            timestamp: '2026-10-09T00:00:00.000Z',
          },
        };
      },
    } as TextGenerationProvider;
    const result = await generatePracticalArticle(provider, plan);
    expect(requests.map((request) => request.promptVersion)).toEqual([
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
    ]);
    const reviews = requests.filter((request) => request.promptVersion === PRACTICAL_REVIEW_PROMPT);
    expect(reviews[0]!.system).toContain(test.instruction);
    expect(
      JSON.parse(reviews[0]!.prompt).article.blocks.some(
        (block: { text?: string }) => block.text === test.bad,
      ),
    ).toBe(true);
    const hard = JSON.parse(reviews[0]!.prompt).hardCorrectnessFailures as string[];
    expect(hard.every((message) => /FINANCIAL_(?:STATE|SCOPE)/.test(message))).toBe(true);
    expect(JSON.parse(requests[2]!.prompt).wholeArticleRewriteFeedback).toEqual([
      ...new Set([...hard, test.feedback]),
    ]);
    expect(
      JSON.parse(reviews[1]!.prompt).article.blocks.some(
        (block: { text?: string }) => block.text === test.good,
      ),
    ).toBe(true);
    expect(
      result.article.blocks.some((block) => block.type === 'paragraph' && block.text === test.bad),
    ).toBe(false);
    expect(result.packageRetry.reasons).toEqual([...new Set([...hard, test.feedback])]);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
    expect(planHash(plan)).toBe(before);
  },
);

it('documented itemized category amounts are allowed without inventing a split or recounting the whole bill', async () => {
  const plan = costPlan(),
    requests: TextGenerationRequest[] = [];
  const provider = {
    name: 'offline-editorial-verdict',
    configured: true,
    generateStructured: async (request: TextGenerationRequest) => {
      requests.push(request);
      return {
        data:
          request.promptVersion === PRACTICAL_DRAFT_PROMPT
            ? {
                excerpt:
                  'Use documented category amounts when an itemized receipt actually provides them.',
                blocks: [
                  { type: 'paragraph', text: 'Keep the whole bill and category records separate.' },
                  { type: 'heading', level: 2, text: plan.briefSnapshot.outline[0]!.heading },
                  {
                    type: 'paragraph',
                    text: 'Transcribe the documented supplies amount from an itemized receipt and keep groceries separate. Never add the whole bill on top of those components.',
                  },
                ],
              }
            : { passed: true, feedback: [] },
        meta: {
          provider: 'offline-editorial-verdict',
          model: 'fixture',
          promptVersion: request.promptVersion,
          timestamp: '2026-10-09T00:00:00.000Z',
        },
      };
    },
  } as TextGenerationProvider;
  const result = await generatePracticalArticle(provider, plan);
  expect(requests).toHaveLength(2);
  expect(result.packageRetry.used).toBe(false);
  expect(result.article.claims).toEqual(plan.claims);
});
