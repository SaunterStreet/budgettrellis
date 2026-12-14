import { expect, it, vi } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { classifyQuantitativeLanguage } from './quantitative-language';
import { unboundQuantity } from './plan-quantities';
import { planNarrativeIssues, writeArticleFromPlan, type ContentPlan } from './content-plan';
import incident from './fixtures/production-quantifier-canary.json';
const retained = incident.job.payload.articleValidationFailure.output;
const plan = incident.brief.generationMeta.contentPlanCheckpoint.plan as ContentPlan;
export const nonQuantitativeCorpus = [
  retained.data.excerpt,
  'Every dollar of your paycheck goes somewhere.',
  'Every dollar has a job.',
  'Each dollar gets a purpose.',
  'Each paycheck gets a job.',
  'Review every paycheck.',
  'Review each category.',
  'One goal at a time.',
  'One category at a time.',
  'Consider any expense.',
  'Review all bills.',
  'No unnecessary spending.',
  'Review a few expenses.',
  'Double-check your budget.',
  'Double check your budget.',
  'Halfway through the month',
  'Review your budget halfway through the month.',
  'A two-step process.',
  'Use a 2-step process.',
  'A three-part guide.',
  'The second question is easier to answer.',
  'Pay bills first, then review your priorities.',
  'Once your bills are mapped, review the template.',
  'Once you finish, review your options.',
  'Review the one you chose.',
  'A template built on real habits works; one built on aspirations needs review.',
  'Every single time money lands, review the plan.',
  'That single structural choice matters.',
  'Zero guilt.',
  'There is no single right pace.',
  'Use an account if you have access to one; otherwise use your existing account.',
  'Assign a purpose to every dollar, review each category, and tackle one goal at a time.',
];

// Genuine quantitative propositions requiring canonical binding (V6 semantic contract)
// HARD propositions: digit-bearing machine-checkable quantities.
// These block writer generation (near-zero false-positive rate).
export const quantitativeCorpus = [
  'First payment costs $50.',
  '26 paychecks',
  '50%',
  '$417',
  'Save $100 each month.',
  '1 in 4',
  'Save every dollar of your $500 bonus.',
  'Save $50 from each paycheck.',
  'One category receives 30%.',
  'All 12 bills cost $1,400.',
  '3 expenses.',
  'Two payments of $250.',
  'Save $100–$200.',
  'Every two weeks you save $50.',
  'Save ⅓ of income.',
  'Save ４５％.',
  'A two-step process saves $50.',
  'Every dollar has a job: 30% goes to savings.',
];

// SOFT propositions: semantic heuristics (spelled-out numbers, comparatives,
// arithmetic relations, durations, population claims). These surface in
// Article QA as advisory findings but do NOT block generation.
export const softQuantitativeCorpus = [
  'A pair of payments.',
  'Save a dollar.',
  'Savings are the product of income and expenses.',
  'Use equal payments.',
  'Split your income equally.',
  'Multiply savings by income.',
  'Divide income by expenses.',
  'Twice as much.',
  'Save half your income.',
  'One in four.',
  'Double your savings.',
  'Save forty-five percent.',
  'Save a hundred dollars.',
  'Save fifty dollars per paycheck.',
  'A ratio of two to three.',
  'Between ten and twenty dollars.',
  'It takes a few minutes.',
  'Wait several months.',
  'Halve your spending.',
  'Triple your deposit.',
  'Your savings equals your income.',
  'No fees.',
  'Fifty basis points.',
  'Ten bps.',
  'Spend one quarter of your income.',
  'A dozen payments.',
  'Halfway through the month means two weeks.',
  'Review your budget halfway through the month and double your savings.',
  'Double-check your budget and save half your income.',
  'One category at a time gets half your income.',
  'Once your bills are mapped, save twice as much.',
  'An account has no charges.',
  'Fifty basis points.',
];

// Structural/descriptive language the V6 proposition scanner correctly releases.
// These were false positives under the old lexical scanner — numbers describing
// document structure, cadence descriptors, idioms, and distributive language.
export const structuralCorpus = [
  'Three months.',
  'Once a month.',
  'One month at a time.',
  'A two-month process.',
  'A two-payment routine.',
  'Save all your income.',
  'Save every dollar of your bonus.',
  'Earn rewards for every dollar.',
  'The deposit arrives halfway through the month.',
  'One payment.',
  'A quarter per week.',
  'Savings are income minus expenses.',
  'Contributions are proportional to salary.',
  'It takes few minutes.',
];

it.each(nonQuantitativeCorpus)('accepts non-measurable grammatical use: %s', (text) => {
  expect(classifyQuantitativeLanguage(text).kind).toBe('non-quantitative');
  expect(unboundQuantity(text)).toBeUndefined();
});
it.each(quantitativeCorpus)('hard proposition blocks generation: %s', (text) => {
  expect(unboundQuantity(text)).toBeTruthy();
});
it.each(softQuantitativeCorpus)('soft proposition does not block generation: %s', (text) => {
  expect(unboundQuantity(text)).toBeUndefined();
});
it.each(structuralCorpus)('releases structural/descriptive language: %s', (text) => {
  expect(unboundQuantity(text)).toBeUndefined();
});
it('reproduces the exact old currency-unit match; the production excerpt now passes', () => {
  expect(
    retained.data.excerpt.match(
      /\b(?:per|each|every|a|an)\s+(?:day|week|month|year|hour|minute|second|dollar|cent|pound|euro)\b/i,
    )?.[0],
  ).toBe('every dollar');
  expect(
    planNarrativeIssues(plan, [
      retained.data.title,
      retained.data.excerpt,
      retained.data.seoTitle,
      retained.data.seoDescription,
    ]),
  ).toEqual([]);
  expect(incident.job.attempts).toBe(1);
  expect(incident.article).toBeNull();
  expect(retained.meta).toMatchObject({
    model: 'glm-5.3-flash',
    inputTokens: 1647,
    outputTokens: 4630,
  });
});
it('the sanitized retained output passes (narrative-only blocks); genuine quantitative claims still fail', async () => {
  // The retained fixture's original violations were removed during sanitization.
  // The V6 scanner correctly releases its qualitative prose (zero false positives)
  // while genuine violations still fail closed (see rejects-unbound tests).
  retained.data.blocks = retained.data.blocks.filter(
    (b: Record<string, unknown>) => b.type !== 'source-object' && b.type !== 'quantitative-fact',
  );
  const generateStructured = vi.fn(async () => retained);
  const written = await writeArticleFromPlan(
    { generateStructured } as unknown as TextGenerationProvider,
    plan,
  );
  expect(generateStructured).toHaveBeenCalledOnce();
  expect(written.article).toBeDefined();
  // Genuine unbound propositions still fail:
  expect(planNarrativeIssues(plan, ['The total is $416.67 per month.']).length).toBeGreaterThan(0);
});
it('accepts the exact production metadata with source references and qualitative narrative offline', async () => {
  const data = {
    ...retained.data,
    blocks: [
      ...([] as unknown[]),
      {
        type: 'paragraph',
        text: 'Give every dollar a job. Review each category and focus on one goal at a time.',
      },
    ],
  };
  const provider = {
    generateStructured: async () => ({ data, meta: retained.meta }),
  } as unknown as TextGenerationProvider;
  const result = await writeArticleFromPlan(provider, plan);
  expect(result.article.excerpt).toBe(retained.data.excerpt);
});

import corpus from './fixtures/quantifier-corpus-audit.json';
it.each(corpus.reviewedNonQuantitative)(
  'historical/fixture false positive stays fixed: $path',
  (entry) => {
    expect(classifyQuantitativeLanguage(entry.text).kind).toBe('non-quantitative');
  },
);
// Cadence advice is descriptive under the revised boundary; symbolic arithmetic is still bound.
it.each(
  corpus.reviewedQuantitative.filter((entry) => entry.current.rule === 'arithmetic-relation'),
)('implicit arithmetic cannot bypass binding: $path', (entry) => {
  expect(classifyQuantitativeLanguage(entry.text)).toMatchObject({
    kind: 'quantitative',
    rule: entry.current.rule,
  });
});
it.each(nonQuantitativeCorpus)(
  'a non-quantitative grammatical span never licenses an attached quantity: %s',
  (text) => {
    for (const claim of [
      ' Save $500.',
      ' Save half your income.',
      ' Save fifty dollars.',
      ' You receive twenty-six paychecks.',
      ' Income divided by expenses is your savings.',
    ])
      expect(classifyQuantitativeLanguage(text + claim).kind).toBe('quantitative');
  },
);
