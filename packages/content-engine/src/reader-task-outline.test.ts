import { expect, it } from 'vitest';
import { readerTaskOutline } from './reader-task-outline';
import { designCases, designedPackage } from './fixtures/designed-package';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { packageContractIssues } from './content-package';
function fixture(f = designCases.decision()) {
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  return { f, input: { ...f.context.brief, claims: f.context.brief.claims ?? [] } };
}
it('fresh source-only planning has three distinct code-owned tasks without changing rows, labels or conditions', () => {
  for (const make of Object.values(designCases)) {
    const { f, input } = fixture(make());
    const original = structuredClone(input);
    const out = readerTaskOutline(input, f.promise);
    expect(input).toEqual(original);
    expect(out.outline).toHaveLength(3);
    expect(out.utilityPlan!.sourceSections).toEqual([1]);
    expect(out.contentPackage!.centralSource?.block).toEqual(
      input.contentPackage!.centralSource?.block,
    );
    expect(out.calculationRequests?.map(({ sourceSection: _, ...c }) => c)).toEqual(
      input.calculationRequests?.map(({ sourceSection: _, ...c }) => c),
    );
    expect(packageContractIssues(out, f.promise)).toEqual([]);
    const context = { ...f.context, brief: out };
    const c = buildPlanningCatalog(context, 7);
    const plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
    expect(readContentPlan(plan)).toEqual(plan);
    const rebuilt = buildPlanningCatalog({ ...context, brief: plan.briefSnapshot }, 7);
    expect(rebuilt.entries.map((e) => e.id)).toEqual(c.entries.map((e) => e.id));
    const skeleton = compileArticleSkeleton(plan);
    expect(skeleton.sections[1]!.objects).toHaveLength(plan.objects.length);
    expect(skeleton.slots[0]!.purpose).toContain(
      'without walking through members or listing records to gather',
    );
  }
});
it('historical authoring and richer sourced briefs retain their exact planned outlines', () => {
  const { f, input } = fixture();
  input.contentPackage!.authoringVersion = 'article-skeleton@1';
  expect(readerTaskOutline(input, f.promise)).toEqual(input);
  input.contentPackage!.authoringVersion = 'article-skeleton@3';
  input.contentPackage!.secondarySources = [
    {
      sectionIndex: 0,
      block: { type: 'list', ordered: false, items: ['Additional personal records.'] },
    },
  ];
  expect(readerTaskOutline(input, f.promise)).toEqual(input);
});
it('reindexing cannot launder a wrong promise or missing canonical member', () => {
  const { f, input } = fixture();
  input.contentPackage!.promiseId = '0'.repeat(64);
  expect(() => readerTaskOutline(input, f.promise)).toThrow();
  const good = fixture();
  if (good.input.contentPackage!.centralSource!.block.type !== 'table') throw Error('table');
  good.input.contentPackage!.centralSource!.block.rows.pop();
  expect(() => readerTaskOutline(good.input, good.f.promise)).toThrow();
});

it('editorial controls never receive an opening task that presupposes a displayed utility', () => {
  const f = designedPackage({
    title: 'Personal reflections on keeping household notes',
    pinterestIntent: 'EDITORIAL',
  });
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const brief = readerTaskOutline(
    { ...f.context.brief, claims: f.context.brief.claims ?? [] },
    f.promise,
  );
  expect(brief).toEqual(f.context.brief);
  const context = { ...f.context, brief };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(compileArticleSkeleton(plan).slots[0]!.purpose).not.toContain('displayed utility');
});

it('fresh code-owned roles repair incomplete section metadata before sealing without altering any source copy', () => {
  const { f, input } = fixture();
  expect(f.promise.version).toBe('reader-promise@7');
  const originalSource = structuredClone(input.contentPackage!.centralSource!.block);
  input.contentPackage!.articleSections = [
    {
      sectionIndex: 0,
      role: 'CENTRAL',
      explanationGoal: 'Read the source and check your own decision inputs.',
    },
  ];
  input.outline.push({ heading: 'Unassigned writer heading', points: [], blockTypes: [] });
  expect(packageContractIssues(input, f.promise)).not.toEqual([]);
  const out = readerTaskOutline(input, f.promise);
  expect(packageContractIssues(out, f.promise)).toEqual([]);
  expect(out.contentPackage!.centralSource!.block).toEqual(originalSource);
  expect(input.outline).toHaveLength(2);
  const context = { ...f.context, brief: out };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  const wrong = structuredClone(input);
  wrong.contentPackage!.topicInputHash = '0'.repeat(64);
  expect(() => readerTaskOutline(wrong, f.promise)).toThrow();
  const unsafe = structuredClone(input);
  unsafe.contentPackage!.centralSource!.block = {
    type: 'list',
    ordered: false,
    items: ['Use half your income for repair.'],
  };
  expect(() => readerTaskOutline(unsafe, f.promise)).toThrow();
});

it('an explicit missing-source reason cannot be normalized into a success', () => {
  const { f, input } = fixture();
  input.utilityPlan!.missingReasons = ['No sufficient canonical source for this promise.'];
  expect(readerTaskOutline(input, f.promise)).toEqual(input);
});

it('fresh counted headlines cannot omit their counted utility noun', () => {
  const { f, input } = fixture(designCases.checklist());
  for (const name of [
    '4 Renewing a Storage Unit',
    '4 Before a Recurring Craft Order',
    'Four Before a Household Review',
  ]) {
    input.contentPackage!.centralUtilityName = name;
    expect(() => readerTaskOutline(input, f.promise)).toThrow('counted object');
  }
  input.contentPackage!.centralUtilityName = '4 Household Record Checks';
  expect(packageContractIssues(readerTaskOutline(input, f.promise), f.promise)).toEqual([]);
});

it('fresh central section headings keep the semantic subject without doubling an imperative title', () => {
  const f = designedPackage(
    { title: 'Calculate a Household Savings Goal', pinterestIntent: 'CALCULATION' },
    undefined,
    [
      {
        kind: 'savings-goal',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { goalDollars: 240, months: 8 },
      },
    ],
    'Household Savings Goal Calculation',
  );
  const { input } = fixture(f);
  expect(readerTaskOutline(input, f.promise).outline[1]!.heading).toBe(
    'Calculate a Household Savings Goal',
  );
});
