import { narrativeQualityIssues } from './narrative-quality';
import { centralOpening } from './narrative-guidance';
import { expect, it } from 'vitest';
import { type TextGenerationProvider, type TextGenerationRequest } from '@budgettrellis/ai';
import incidents from './fixtures/development-plain16-application-claims.json';
import delivery from './fixtures/development-plain11-delivery.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { utilityProseTask, preparationProseTask } from './utility-prose-task';
import { applicationClaimIssues } from './application-claim-quality';
import { readerCopyQualityIssues } from './reader-copy-quality';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { plainProsePartCopy } from './fixtures/plain-prose-parts';
import { planHash } from './plan-contract';
function fresh(old: ContentPlan, version: 'plain-slot@16' | 'plain-slot@17' = 'plain-slot@17') {
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = version;
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const c = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it('real machine-clean retained copy exposes unsupported payment, recipient-needs and workflow-count classes', () => {
  for (const [id, expected] of [
    ['ar2-holdout-24', 'repayment agreement'],
    ['ar2-holdout-06', 'familiarity'],
    ['ar2-holdout-21', 'workflow step count'],
  ] as const) {
    const c = incidents.cases.find((c) => c.id === id)!,
      old = readContentPlan(c.plan),
      before = planHash(old),
      p = fresh(old);
    const text = c
      .article!.blocks.filter((b) => b.type === 'paragraph')
      .map((b) => b.text!)
      .join(' ');
    expect(applicationClaimIssues(text, p).some((s) => s.includes(expected))).toBe(true);
    expect(readerCopyQualityIssues(text, p).some((s) => s.includes(expected))).toBe(true);
    expect(p.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(planHash(readContentPlan(old))).toBe(before);
  }
});
it.each([
  'If you paid for lunch, they owe the amount even though they never agreed to repay it.',
  'If you paid for lunch, a meeting agreement does not change the amount they owe.',
  'If you paid for a colleague, note what they owe although they agreed to meet tomorrow.',
])('an unrelated or negated agreement does not waive a payment claim: %s', (text) => {
  expect(
    applicationClaimIssues(
      text,
      fresh(readContentPlan(incidents.cases.find((c) => c.id === 'ar2-holdout-24')!.plan)),
    ),
  ).not.toEqual([]);
});
it.each([
  'If you paid for lunch and they agreed to repay you, note the agreed amount they owe.',
  'Paying for lunch does not mean that the other person owes you money.',
  'Ask the recipient what context they want beside the record.',
  'Their familiarity does not determine the explanation they need.',
])('qualified agreements, negation and actual recipient questions remain permitted: %s', (text) => {
  expect(
    applicationClaimIssues(
      text,
      fresh(readContentPlan(incidents.cases.find((c) => c.id === 'ar2-holdout-24')!.plan)),
    ),
  ).toEqual([]);
});
it('comparison and tracker units retain their distinct operations, not generic result explanation', () => {
  const comparison = fresh(
    readContentPlan(incidents.cases.find((c) => c.id === 'ar2-holdout-21')!.plan),
  );
  expect(utilityProseTask(comparison, 'MAIN')).toContain('preference');
  expect(utilityProseTask(comparison, 'MAIN')).toContain('do not restate row differences');
  const tracker = fresh(
    readContentPlan(incidents.cases.find((c) => c.id === 'ar2-holdout-24')!.plan),
  );
  expect(utilityProseTask(tracker, 'MAIN')).toContain('repayment agreement');
  expect(utilityProseTask(tracker, 'CONTEXT')).toContain(
    'never require a recipient for every guide',
  );
  const s = compileArticleSkeleton(comparison);
  expect(s.slots.find((s) => s.id === 'section-2.main')!.readerOperation).toBe(
    utilityProseTask(comparison, 'MAIN'),
  );
  expect(s.minimumWords).toBe(300);
});
it('a routine-owned preparation action gets a distinct scope section through normal sealing and rebuild', () => {
  for (const id of ['ar2-holdout-10', 'ar2-holdout-14']) {
    const old = readContentPlan(incidents.cases.find((c) => c.id === id)!.plan),
      p = fresh(old),
      s = compileArticleSkeleton(p);
    expect(p.briefSnapshot.outline[0]!.heading).toBe('Choose the situation you want to review');
    expect(s.slots.find((s) => s.id === 'section-0.main')!.readerOperation).toBe(
      preparationProseTask(p, 'MAIN'),
    );
    expect(preparationProseTask(p, 'MAIN')).toContain('without gathering');
    expect(readContentPlan(p)).toEqual(p);
    expect(p.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(fresh(old, 'plain-slot@16').briefSnapshot.outline[0]!.heading).toBe(
      old.briefSnapshot.outline[0]!.heading,
    );
  }
});
it('source review receives the same precise unit purpose and phase, without an incompatible whole-paragraph planning goal', async () => {
  const p = fresh(readContentPlan(delivery.cases[0]!.plan)),
    reviews: TextGenerationRequest[] = [];
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async (r) => ({
      data: plainProsePartCopy[JSON.parse(r.prompt).requestedParagraph.id]!,
      meta: meta(r),
    }),
    generateStructured: async (r) => {
      reviews.push(r);
      return { data: { issues: [null] } as never, meta: meta(r) };
    },
  };
  const result = await generateSkeletonNarrative(provider, p);
  expect(reviews).toHaveLength(4);
  for (const r of reviews) {
    const payload = JSON.parse(r.prompt),
      c = payload.candidates[0];
    expect(c.readerPhase).toBeDefined();
    expect(c.purpose).toBe(c.readerOperation);
    expect(c).not.toHaveProperty('planningTask');
    expect(payload.canonicalSources.map((o: { block: unknown }) => o.block)).toEqual(
      p.objects.map((o) => o.block),
    );
    expect(r.promptVersion).toBe('article-source-review@19');
  }
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  expect(() =>
    readNarrativeCheckpoint(
      result.checkpoint,
      fresh(readContentPlan(delivery.cases[0]!.plan), 'plain-slot@16'),
    ),
  ).toThrow();
  const blocks = assembleArticleSkeleton(result.skeleton, p, result.narrative);
  expect(blocks.filter((b) => b.sourceObjectId).map(({ sourceObjectId: _id, ...b }) => b)).toEqual(
    p.objects.map((o) => o.block),
  );
});

it('exact code guidance occupies the opening position; generic or changed prose gets no opening exception', () => {
  const p = fresh(readContentPlan(incidents.cases.find((c) => c.id === 'ar2-holdout-06')!.plan));
  const blocks = [
    { type: 'paragraph' as const, text: centralOpening(p)! },
    { type: 'heading' as const, level: 2 as const, text: p.briefSnapshot.outline[0]!.heading },
    { type: 'paragraph' as const, text: 'You can choose the personal record you want to review.' },
  ];
  expect(narrativeQualityIssues(blocks, p)).toEqual([]);
  expect(
    narrativeQualityIssues(
      [{ ...blocks[0]!, text: 'Use the complete guide with your records.' }, ...blocks.slice(1)],
      p,
    ).some((s) => s.includes('Opening needs')),
  ).toBe(true);
});
