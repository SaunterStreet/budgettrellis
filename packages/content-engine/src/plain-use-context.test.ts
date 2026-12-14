import { expect, it } from 'vitest';
import retained from './fixtures/development-use-context-incidents.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { narrativeTruthIssues } from './narrative-truth';
import { designCases } from './fixtures/designed-package';
import { readerTaskOutline } from './reader-task-outline';
import { derivePackageReaderPromise } from './reader-promise';
function fresh(raw: unknown) {
  const old = readContentPlan(raw);
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: structuredClone(old.briefSnapshot),
  };
  context.brief.contentPackage!.narrativeOutput = 'plain-slot@6';
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection(
    { objectIds: catalog.entries.map((entry) => entry.id) },
    context,
    { catalogSemantics: 7 },
  );
  expect(plan.objects.map((object) => object.block)).toEqual(
    old.objects.map((object) => object.block),
  );
  expect(readContentPlan(raw)).toEqual(old);
  return plan;
}
it.each(retained.cases)(
  'rejects exact retained $id prose against an unchanged, normally rebuilt source',
  (c) => {
    const plan = fresh(c.plan);
    expect(narrativeTruthIssues([c.paragraph], plan)).not.toEqual([]);
    expect(narrativeTruthIssues([c.paragraph], readContentPlan(c.plan))).toEqual([]);
    expect(readContentPlan(plan)).toEqual(plan);
  },
);
it('supplies exact expected-cost context without an invented filled value or timing default', () => {
  const plan = fresh(retained.cases[0]!.plan),
    s = compileArticleSkeleton(plan);
  const field = s.slots[0]!.sourceUseContext!.temporalFieldLabels[0]!;
  expect(field.label).toBe('Expected cost');
  expect(plan.objects.some((object) => object.id === field.objectId)).toBe(true);
  expect(s.slots[0]!.targetWords).toBe(50);
  expect(
    narrativeTruthIssues(
      ['You can use a prior receipt as a basis for estimating the expected cost.'],
      plan,
    ),
  ).toEqual([]);
});
it('separates a reader-selected reference example from a required first lookup and rejects forged skeleton context', () => {
  const plan = fresh(retained.cases[2]!.plan),
    s = compileArticleSkeleton(plan);
  expect(s.slots.find((slot) => slot.sectionIndex === 0)!.sourceFocus!.use).toBe(
    'OPTIONAL_EXAMPLE',
  );
  expect(
    narrativeTruthIssues(
      [
        'For example, if Materials is the term you need, then find the entry for Materials and read its complete definition.',
      ],
      plan,
    ),
  ).toEqual([]);
  const forged = structuredClone(plan);
  forged.objects[0]!.block.type = 'paragraph' as never;
  expect(() => readContentPlan(forged)).toThrow();
});
it('frequency inspection and a complete question remain advice; empirical frequency and truncation still fail', () => {
  const plan = fresh(retained.cases[0]!.plan);
  expect(
    narrativeTruthIssues(['You can check how often a purchase appears in your own records.'], plan),
  ).toEqual([]);
  expect(narrativeTruthIssues(['What is this note for?'], plan)).toEqual([]);
  expect(
    narrativeTruthIssues(
      ['You can check how often purchases appear; a payment often proves the earmarked purpose.'],
      plan,
    ),
  ).not.toEqual([]);
  expect(narrativeTruthIssues(['You can record the context and'], plan)).not.toEqual([]);
});
it('all editorial outline lengths have explicit code budgets, with no canonical object invented', () => {
  const f = designCases.categories();
  f.promise = derivePackageReaderPromise({
    title: 'Reflecting on Your Household Records',
    pinterestIntent: 'ARTIFACT_OPTIONAL',
  });
  const brief = structuredClone(f.context.brief);
  brief.contentPackage!.narrativeOutput = 'plain-slot@6';
  brief.contentPackage!.promiseId = f.promise.id;
  brief.contentPackage!.topicInputHash = f.promise.inputHash;
  brief.contentPackage!.centralUtilityName = f.promise.topicSnapshot.title;
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  brief.contentPackage!.centralSource = undefined;
  brief.contentPackage!.creativeRepresentations = [];
  brief.utilityPlan = { promiseId: f.promise.id, sourceSections: [] };
  brief.outline = Array.from({ length: 5 }, (_, i) => ({
    heading: [
      'Choose the question',
      'Describe your record',
      'Discuss the meaning',
      'Review your choice',
      'Keep your context',
    ][i]!,
    points: [],
    blockTypes: ['heading', 'paragraph'] as const,
  }));
  brief.contentPackage!.articleSections = brief.outline.map((row, sectionIndex) => ({
    sectionIndex,
    role: 'EXPLANATION',
    explanationGoal:
      'Develop the reader-controlled reflection requested by this heading: ' + row.heading,
  }));
  const context = {
    ...f.context,
    topicTitle: f.promise.topicSnapshot.title,
    readerPromise: f.promise,
    brief: readerTaskOutline({ ...brief, claims: [] }, f.promise),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: [] }, context, { catalogSemantics: 7 });
  expect(catalog.entries).toEqual([]);
  const s = compileArticleSkeleton(plan);
  expect(s.slots).toHaveLength(6);
  expect(s.slots.every((slot) => slot.targetWords != null)).toBe(true);
  expect(s.slots[0]!.targetWords).toBe(50);
});
