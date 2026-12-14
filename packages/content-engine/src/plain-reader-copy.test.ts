import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain10-writing-guidance.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { readerCopyQualityIssues } from './reader-copy-quality';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { sourceInputRoleIssues } from './source-input-roles';
import { editorialTaskDesignIssues } from './editorial-task-design';
import { deriveReaderPromise, assessPlanPromise, assessPromiseObject } from './reader-promise';
import { assembleSourceBrief } from './source-planning';
import { briefOutputSchema } from './contracts';
import { prepareFreshSourceBrief } from './reader-task-outline';

const retained = (id: string) =>
  incidents.cases.find((c) => c.id === id || c.id.endsWith('-' + id))!;
function grammar(id: string): ContentPlan {
  const p = structuredClone(readContentPlan(retained(id).plan));
  // Dispatch-only grammar probes are not asserted to be sealed plans.
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@11';
  return p;
}
const copy = (id: string, slot: string) =>
  (retained(id).narrative as Record<string, string[]>)[slot]![0]!;

it('retained unsupported Notes fields fail without forbidding actual or conditional personal fields', () => {
  for (const id of ['01', '05', '34', '40']) {
    const text = copy(id, ['34', '40'].includes(id) ? 'section-0' : 'opening');
    expect(readerCopyQualityIssues(text, grammar(id)).join(' ')).toContain('No Notes');
    expect(readerCopyQualityIssues(text, readContentPlan(retained(id).plan))).toEqual([]);
  }
  const p = grammar('01');
  for (const text of [
    'If your personal record has a Notes field, you can record the question in its Notes field.',
    'If you keep a Notes column, record the question in your Notes column.',
    'You can record the question in a personal note.',
  ])
    expect(readerCopyQualityIssues(text, p)).toEqual([]);
  for (const text of [
    'If you have a receipt, enter the question in its Notes field.',
    'If a personal record has a Notes field, you can use it. Enter the answer in the spreadsheet’s Notes field.',
  ])
    expect(readerCopyQualityIssues(text, p).join(' ')).toContain('No Notes');
  expect(
    readerCopyQualityIssues('Add the checked context to the Notes field.', grammar('31')),
  ).toEqual([]);
});
it('long reader sentences require bounded paragraph repair, with older dispatch unchanged', () => {
  const text = Array.from({ length: 71 }, () => 'detail').join(' ') + '.';
  expect(readerCopyQualityIssues(text, grammar('34')).join(' ')).toContain('70 words');
  expect(readerCopyQualityIssues(text, readContentPlan(retained('34').plan))).toEqual([]);
  expect(
    readerCopyQualityIssues(
      Array.from(
        { length: 3 },
        () => Array.from({ length: 24 }, () => 'detail').join(' ') + '.',
      ).join(' '),
      grammar('34'),
    ),
  ).toEqual([]);
});
it('fresh prompts separate the three phases without advertising fictitious form fields', () => {
  const p = grammar('31');
  for (const slot of [null, 0, 2]) {
    const prompt = plainSlotNarrativePrompt(p, slot);
    expect(prompt).not.toContain('Notes field');
    expect(prompt).not.toContain('NAME_ENTRY');
    expect(prompt).toContain('normally each has at most 35 words');
  }
  expect(plainSlotNarrativePrompt(p, null)).toContain(
    'Later paragraphs do preparation and application',
  );
  expect(plainSlotNarrativePrompt(p, 0)).toContain('Do not enter the object’s fields');
  expect(plainSlotNarrativePrompt(p, 2)).toContain('completed result');
});
it('preparation focuses the literal money entry instead of a name-only field', () => {
  for (const [id, label] of [
    ['31', 'Expected cost'],
    ['25', 'Cost'],
  ]) {
    const oldPlan = readContentPlan(retained(id!).plan);
    const context = {
      ...oldPlan.owner,
      topicTitle: oldPlan.topicTitle,
      brief: readerTaskOutline(
        grammar(id!).briefSnapshot as Parameters<typeof readerTaskOutline>[0],
        oldPlan.readerPromise!,
      ),
      internalLinks: oldPlan.internalLinks,
      readerPromise: oldPlan.readerPromise,
    };
    const catalog = buildPlanningCatalog(context, 7);
    const fresh = compileArticleSkeleton(
      compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
        catalogSemantics: 7,
      }),
    );
    const old = compileArticleSkeleton(readContentPlan(retained(id!).plan));
    expect(fresh.slots.find((s) => s.id === 'section-0')!.sourceFocus!.entry).toContain(label);
    expect(old.slots.find((s) => s.id === 'section-0')!.sourceFocus!.entry).not.toContain(label);
  }
});
it('collection estimates cannot stand in for an acquired total; sum must precede use', () => {
  const brief = { contentPackage: grammar('27').briefSnapshot.contentPackage };
  expect(sourceInputRoleIssues(brief, 'SCHEDULE').join(' ')).toContain('scalar');
  expect(
    sourceInputRoleIssues(
      { contentPackage: readContentPlan(retained('27').plan).briefSnapshot.contentPackage },
      'SCHEDULE',
    ),
  ).toEqual([]);
  const block = brief.contentPackage!.centralSource!.block;
  if (block.type !== 'list') throw Error('list');
  block.items[1] =
    'Week 2: Sum the estimates, set your total spending limit and compare it with estimates';
  expect(sourceInputRoleIssues(brief, 'SCHEDULE')).toEqual([]);
  for (const action of [
    'Week 2: Do not sum the estimates, set your total spending limit and compare it with estimates',
    'Week 2: Set your total spending limit and compare it with estimates, then sum the estimates',
  ]) {
    block.items[1] = action;
    expect(sourceInputRoleIssues(brief, 'SCHEDULE').join(' ')).toContain('scalar');
  }
});
it('a generic log cannot imply member-private visibility', () => {
  const brief = { contentPackage: grammar('21').briefSnapshot.contentPackage };
  expect(sourceInputRoleIssues(brief, 'COMPARISON').join(' ')).toContain('visibility');
  const block = brief.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('table');
  block.rows[1]![2] = 'Visibility depends on configured permissions';
  expect(sourceInputRoleIssues(brief, 'COMPARISON')).toEqual([]);
  block.rows[1]![2] = 'Each member sees their own log';
  block.columns[2] = 'Member-private separate contribution logs';
  expect(sourceInputRoleIssues(brief, 'COMPARISON')).toEqual([]);
});
it('new editorial action verbs pass while headings grant no causal or factual authority', () => {
  for (const id of ['aq-holdout-editorial-1', 'aq-holdout-editorial-2']) {
    const old = structuredClone(
      retained(id).failedOutput!,
    ) as unknown as ContentPlan['briefSnapshot'];
    const promise = deriveReaderPromise(retained(id).topic, 'TOPIC', 'reader-promise@7');
    old.contentPackage!.narrativeOutput = 'plain-slot@10';
    expect(editorialTaskDesignIssues(old, promise)).not.toEqual([]);
    old.contentPackage!.narrativeOutput = 'plain-slot@11';
    expect(editorialTaskDesignIssues(old, promise)).toEqual([]);
    old.outline[0]!.heading = 'Why this method always saves money';
    expect(editorialTaskDesignIssues(old, promise)).not.toEqual([]);
  }
});
it('a retained complete summation process seals and rebuilds normally without changing older shape rules', () => {
  const c = retained('13'),
    promise = deriveReaderPromise(c.topic, 'TOPIC', 'reader-promise@7');
  const brief = prepareFreshSourceBrief(
    briefOutputSchema.parse(
      assembleSourceBrief(c.failedOutput, {
        readerPromise: promise,
        requireContentPackage: true,
        authoringVersion: 'article-skeleton@3',
        topicTitle: c.topic.title,
        categoryName: 'Household',
        primaryKeyword: c.topic.primaryKeyword,
        secondaryKeywords: [],
        searchIntent: c.topic.searchIntent!,
        pinterestIntent: 'PINTEREST_ORIENTED',
        internalLinks: [],
      }),
    ),
    promise,
  );
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const context = {
    articleId: 'isolated-sum-process',
    projectId: 'isolated-proof',
    topicId: 'isolated-sum-process',
    briefId: 'isolated-brief',
    topicTitle: c.topic.title,
    brief: readerTaskOutline(brief, promise),
    internalLinks: [],
    readerPromise: promise,
  };
  const seal = () => {
    const catalog = buildPlanningCatalog(context, 7);
    return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  };
  const p = seal();
  expect(assessPlanPromise(p).state).toBe('FULFILLED');
  expect(readContentPlan(p)).toEqual(p);
  expect(seal()).toEqual(p);
  expect(p.objects[0]!.block).toEqual(c.failedOutput!.centralSource);
  expect(assessPromiseObject(promise, p.objects[0]!, [], 'plain-slot@10').state).toBe('MISSING');
  expect(compileArticleSkeleton(p).reviewContract).toMatchObject({
    writerPromptVersion: 'article-narrative-plain-slot@35',
    promptVersion: 'article-source-review@37',
    representationVersion: 'narrative-representation@37',
  });
  for (const mutate of [
    (q: ContentPlan) => (q.owner.articleId = 'foreign-article'),
    (q: ContentPlan) => (q.objects[0]!.name = 'Forged source'),
    (q: ContentPlan) => ((q.objects[0]!.block as { items: string[] }).items[2] = 'Ignore the sum'),
    (q: ContentPlan) => (q.briefSnapshot.contentPackage!.centralSource!.sectionIndex = 0),
    (q: ContentPlan) => (q.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@10'),
  ]) {
    const forged = structuredClone(p);
    mutate(forged);
    expect(() => readContentPlan(forged)).toThrow();
  }
});

it('the retained public writing narration fails only the fresh contract without rejecting ordinary reader context', async () => {
  const { default: incident } =
    await import('./fixtures/development-plain27-public-narration.json');
  const old = readContentPlan(incident.plan);
  const current = structuredClone(old);
  current.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@28'; // Dispatch probe only.
  expect(readerCopyQualityIssues(incident.text, current).join(' ')).toContain('Do not narrate');
  expect(readerCopyQualityIssues(incident.text, old).join(' ')).not.toContain('Do not narrate');
  for (const text of [
    'If you have a receipt, check whether it names the item you bought.',
    'This section of your receipt may list the shop address.',
  ])
    expect(readerCopyQualityIssues(text, current).join(' ')).not.toContain('Do not narrate');
});

it('an unqualified money field cannot silently become the actual paid amount in fresh prose', async () => {
  const { default: incident } = await import('./fixtures/development-plain25-paid-state.json');
  const old = readContentPlan(incident.plan);
  const current = structuredClone(old);
  current.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@29'; // Dispatch probe only.
  expect(readerCopyQualityIssues(incident.text, current).join(' ')).toContain(
    'does not establish completed payment',
  );
  expect(readerCopyQualityIssues(incident.text, old).join(' ')).not.toContain(
    'does not establish completed payment',
  );
  for (const text of [
    'If you already paid for the supply, check the amount you actually paid.',
    'Does your figure record the amount you actually paid?',
    'Check whether the amount refers to a quote, planned purchase or completed payment.',
  ])
    expect(readerCopyQualityIssues(text, current).join(' ')).not.toContain(
      'does not establish completed payment',
    );
});
