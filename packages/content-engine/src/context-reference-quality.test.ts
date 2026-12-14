import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-context-qa.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { narrativeRepresentationIssues } from './narrative-representation';
import { narrativeTruthIssues } from './narrative-truth';
import { compileArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';

it('retained source-bound cost examples do not impersonate a worked calculation', () => {
  const c = incident.cases.find((c) => c.id === 'ar2-holdout-05')!;
  const oldPlan = readContentPlan(c.plan),
    plan = freshPlan(oldPlan);
  const text = Object.values(c.candidate).flat()[0]!;
  expect(narrativeRepresentationIssues([text], plan)).not.toContain(
    'Narrative refers to a displayed worked example that the sealed source does not contain. Explain the actual object; personal tools must stay separate.',
  );
  for (const text of [
    'The worked example costs more than the listed categories.',
    'Read the displayed example and its calculated result.',
    'The example supplies a checked total.',
  ])
    expect(narrativeRepresentationIssues([text], plan)).not.toEqual([]);
  const brief = structuredClone(plan.briefSnapshot);
  delete brief.contentPackage!.secondarySources;
  brief.contentPackage!.articleSections![0]!.role = 'EXPLANATION';
  const ctx = {
    ...plan.owner,
    topicTitle: plan.topicTitle,
    internalLinks: plan.internalLinks,
    readerPromise: plan.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(ctx, 7);
  const noExamples = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  expect(
    narrativeRepresentationIssues(['Read the example costs listed here.'], noExamples),
  ).not.toEqual([]);
  const changed = structuredClone(plan);
  changed.objects[1]!.block = { type: 'list', ordered: false, items: ['Forged examples'] };
  expect(() => readContentPlan(changed)).toThrow();
});

it('optional personal storage order does not impose an order on independent source members', () => {
  const c = incident.cases.find((c) => c.id === 'ar2-holdout-02')!;
  const oldPlan = readContentPlan(c.plan),
    plan = freshPlan(oldPlan);
  const issue = 'Independent source prompts do not establish a required sequence.';
  const sentence =
    'If you keep a folder for wedding expenses, the shoes receipt can sit with the other outfit receipts in the order you filed them.';
  expect(narrativeTruthIssues([sentence], plan)).not.toContain(issue);
  for (const text of [
    'Work through the source items in the order you filed them.',
    'The checks can be completed in the order you filed them.',
    'You must keep the source items in the listed order.',
    'The receipt can sit in the order you filed them, but you must perform the checks in sequence.',
  ])
    expect(narrativeTruthIssues([text], plan)).toContain(issue);
  const brief = structuredClone(plan.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@32';
  const ctx = {
    ...plan.owner,
    topicTitle: plan.topicTitle,
    internalLinks: plan.internalLinks,
    readerPromise: plan.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(ctx, 7);
  const old = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  expect(narrativeTruthIssues([sentence], old)).toContain(issue);
});

it('the actual category application request develops an already assigned expense without repeating classification', async () => {
  const c = incident.cases.find((c) => c.id === 'ar2-holdout-06')!;
  const oldPlan = readContentPlan(c.plan),
    plan = freshPlan(oldPlan),
    before = JSON.stringify(plan);
  const slots = compileArticleSkeleton(plan).slots;
  expect(slots.find((s) => s.sectionIndex === 2)!.sourceFocus).toEqual(
    slots.find((s) => s.sectionIndex === 1)!.sourceFocus,
  );
  let captured = false;
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (r: TextGenerationRequest) => {
      const data = JSON.parse(r.prompt),
        id = data.requestedParagraph.id;
      if (id === 'section-2') {
        expect(data.requestedParagraph.readerOperation).toContain('expense already assigned');
        expect(data.requestedParagraph.readerOperation).not.toContain(
          'reason or context for assigning',
        );
        expect(r.system).toContain('classification is complete');
        captured = true;
        throw Error('CAPTURED_COMPLETED_CATEGORY_CONTEXT');
      }
      return {
        data: c.accepted![id as keyof typeof c.accepted]![0],
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: 'now',
          promptVersion: r.promptVersion,
        },
      };
    },
    generateStructured: async (r: TextGenerationRequest) => ({
      data: { issues: [null] },
      meta: {
        provider: 'fixture',
        model: 'fixture',
        timestamp: 'now',
        promptVersion: r.promptVersion,
      },
    }),
  } as TextGenerationProvider;
  await expect(generateSkeletonNarrative(api, plan)).rejects.toThrow(
    'CAPTURED_COMPLETED_CATEGORY_CONTEXT',
  );
  expect(captured).toBe(true);
  expect(JSON.stringify(plan)).toBe(before);
});

function freshPlan(old: ContentPlan) {
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@33';
  const ctx = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(ctx, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
}

it('actual routine preparation hides executable checks while old sealed writing projections stay unchanged', async () => {
  const c = incident.cases.find((c) => c.id === 'ar2-holdout-09')!,
    old = readContentPlan(c.plan),
    plan = freshPlan(old);
  const before = JSON.stringify(old);
  expect(
    compileArticleSkeleton(old).slots.find((s) => s.sectionIndex === 0)!.sourceFocus,
  ).toBeDefined();
  expect(
    compileArticleSkeleton(plan).slots.find((s) => s.sectionIndex === 0)!.sourceFocus,
  ).toBeUndefined();
  let captured = false;
  const api = {
    name: 'fixture',
    configured: true,
    generateStructured: async () => {
      throw Error('Unexpected structured call before preparation');
    },
    generateText: async (r: TextGenerationRequest) => {
      const data = JSON.parse(r.prompt);
      expect(data.requestedParagraph.id).toBe('section-0');
      expect(data.canonicalSources[0].block.items).toEqual([]);
      expect(
        data.requestedParagraph.neighboringSources.every(
          (o: { block: { items?: string[] } }) => !o.block.items?.length,
        ),
      ).toBe(true);
      expect(data.requestedParagraph.readerOperation).toContain('personal occasion');
      expect(r.promptVersion).toBe('article-narrative-plain-slot@33');
      captured = true;
      throw Error('CAPTURED_ROUTINE_PREPARATION');
    },
  } as TextGenerationProvider;
  await expect(generateSkeletonNarrative(api, plan)).rejects.toThrow(
    'CAPTURED_ROUTINE_PREPARATION',
  );
  expect(captured).toBe(true);
  expect(JSON.stringify(old)).toBe(before);
});
