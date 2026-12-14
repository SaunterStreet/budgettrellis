import { it, expect } from 'vitest';
import incidents from './fixtures/development-plain9-task-boundaries.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { readerTaskBoundaryIssues, personalEaseChoiceCopy } from './reader-task-boundary';
import { narrativeTruthIssues } from './narrative-truth';
import { packageProseIssues } from './content-package';
import { sourceInputRoleIssues } from './source-input-roles';
import { repeatedContextIssues } from './repeated-context';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import type { Block } from './blocks';

const retained = (id: string) =>
  incidents.cases.find((c) => c.id === id || c.id.endsWith('-' + id))!;
// Grammar probes deliberately change only the dispatch metadata. They make
// no claim to be a new valid seal; normal lifecycle behavior is tested below.
function grammar(id: string): ContentPlan {
  const p = structuredClone(readContentPlan(retained(id).plan));
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@10';
  return p;
}
function copy(id: string, slot: string): string {
  return (retained(id).narrative as Record<string, string[]>)[slot]![0]!;
}
const phase = (readerPhase: 'BEFORE_OBJECT' | 'AFTER_OBJECT') => ({
  sectionIndex: readerPhase === 'BEFORE_OBJECT' ? 0 : 2,
  readerPhase,
});
function sourceProbe(id: string) {
  return { contentPackage: grammar(id).briefSnapshot.contentPackage };
}

it('distinct focused mentions are not a copied member set; full and paragraph-level duplication still fail', () => {
  const p = grammar('01');
  const before: Block = { type: 'paragraph', text: copy('01', 'section-0') };
  const after: Block = { type: 'paragraph', text: copy('01', 'section-2') };
  const duplicate = (blocks: Block[], plan = p) =>
    packageProseIssues(blocks, plan).filter((x) => x.includes('member set'));
  expect(duplicate([before, after])).toEqual([]);
  expect(duplicate([before, after], readContentPlan(retained('01').plan))).not.toEqual([]);
  const members = (p.objects[0]!.block as { items: string[] }).items;
  expect(duplicate([{ type: 'paragraph', text: members.slice(0, 2).join('. ') }])).not.toEqual([]);
  expect(duplicate(members.map((text) => ({ type: 'paragraph', text })))).not.toEqual([]);
});
it('definite missing worksheet references fail while conditional personal worksheets remain allowed', () => {
  for (const id of ['09', '10'])
    expect(
      readerTaskBoundaryIssues(copy(id, 'section-2'), grammar(id), phase('AFTER_OBJECT')).join(' '),
    ).toContain('No worksheet');
  const p = grammar('09');
  for (const text of [
    'If you keep your own worksheet, you can note who confirmed that check.',
    'You can add the actual confirmation date to a personal note.',
  ])
    expect(readerTaskBoundaryIssues(text, p, phase('AFTER_OBJECT'))).toEqual([]);
  expect(
    readerTaskBoundaryIssues(
      'If you have a worksheet, add that question to your own copy of the worksheet.',
      p,
      phase('AFTER_OBJECT'),
    ),
  ).toEqual([]);
});
it('internal field typing and personal-copy restrictions never become reader instructions', () => {
  expect(readerTaskBoundaryIssues(copy('31', 'opening'), grammar('31')).join(' ')).toContain(
    'internal',
  );
  expect(
    readerTaskBoundaryIssues(copy('31', 'section-2'), grammar('31'), phase('AFTER_OBJECT')).join(
      ' ',
    ),
  ).toContain('Notes field');
  expect(
    readerTaskBoundaryIssues(copy('31', 'section-2'), grammar('31'), phase('AFTER_OBJECT')).join(
      ' ',
    ),
  ).toContain('editable');
  expect(
    readerTaskBoundaryIssues(
      'You can add the actual cost scope to Notes and correct a personal entry after checking it.',
      grammar('31'),
      phase('AFTER_OBJECT'),
    ),
  ).toEqual([]);
});
it('preparation cannot fill the worksheet or assign the central category ahead of its task', () => {
  expect(
    readerTaskBoundaryIssues(copy('31', 'section-0'), grammar('31'), phase('BEFORE_OBJECT')).join(
      ' ',
    ),
  ).toContain('filling');
  expect(
    readerTaskBoundaryIssues(copy('06', 'section-0'), grammar('06'), phase('BEFORE_OBJECT')).join(
      ' ',
    ),
  ).toContain('category');
  expect(
    readerTaskBoundaryIssues(
      'If you have a nursery receipt, you can check its date and price before choosing a category.',
      grammar('06'),
      phase('BEFORE_OBJECT'),
    ),
  ).toEqual([]);
});
it('the last period has no invented continuation; first-period listing is not repeated as preparation', () => {
  expect(
    readerTaskBoundaryIssues(copy('37', 'section-2'), grammar('37'), phase('AFTER_OBJECT')).join(
      ' ',
    ),
  ).toContain('final');
  expect(
    readerTaskBoundaryIssues(copy('38', 'section-0'), grammar('38'), phase('BEFORE_OBJECT')).join(
      ' ',
    ),
  ).toContain('same period');
  expect(
    readerTaskBoundaryIssues(
      'You can choose where to keep the receipts before beginning the challenge.',
      grammar('37'),
      phase('BEFORE_OBJECT'),
    ),
  ).toEqual([]);
});
it('receipt reconciliation does not silently allocate personal contributions', () => {
  expect(
    readerTaskBoundaryIssues(copy('14', 'section-2'), grammar('14'), phase('AFTER_OBJECT')).join(
      ' ',
    ),
  ).toContain('allocate');
  expect(
    readerTaskBoundaryIssues(
      'You can note the date and the receipt scope beside the totals you confirmed.',
      grammar('14'),
      phase('AFTER_OBJECT'),
    ),
  ).toEqual([]);
});
it('exact psychological, physical-trace and universal tradeoff claims fail without rejecting questions', () => {
  for (const [id, slot, reason] of [
    ['aq-holdout-editorial-1', 'section-0', 'psychological'],
    ['aq-holdout-editorial-2', 'section-1', 'Physical'],
    ['feq-holdout-artifact_optional-1', 'section-2', 'trade money'],
  ])
    expect(readerTaskBoundaryIssues(copy(id!, slot!), grammar(id!)).join(' ')).toContain(reason!);
  expect(
    readerTaskBoundaryIssues(
      'You can ask whether the giver knows what caused that mark, then record the answer they actually gave.',
      grammar('aq-holdout-editorial-2'),
    ),
  ).toEqual([]);
  expect(
    readerTaskBoundaryIssues(
      'Ask whether that history shapes how the other person feels, and check your understanding with them.',
      grammar('aq-holdout-editorial-1'),
    ),
  ).toEqual([]);
});
it('a personal ease choice is permitted but adjacent empirical method rankings still fail', () => {
  const p = grammar('44');
  const text = copy('44', 'section-2');
  expect(personalEaseChoiceCopy(text)).not.toContain('most easily');
  expect(narrativeTruthIssues([text], p).filter((x) => x.includes('ease rankings'))).toEqual([]);
  expect(
    narrativeTruthIssues([text + ' This method is easiest and most likely to work.'], p).join(' '),
  ).toContain('ease rankings');
  expect(narrativeTruthIssues([text], readContentPlan(retained('44').plan)).join(' ')).toContain(
    'ease rankings',
  );
});
it('same contextual examples repeated in three paragraphs fail; two mentions and source names do not', () => {
  const p = grammar('24');
  const blocks = ['opening', 'section-0', 'section-2'].map((id) => ({
    type: 'paragraph' as const,
    text: copy('24', id),
  }));
  expect(repeatedContextIssues(blocks, p)).not.toEqual([]);
  expect(repeatedContextIssues(blocks.slice(0, 2), p)).toEqual([]);
  expect(repeatedContextIssues(blocks, readContentPlan(retained('24').plan))).toEqual([]);
});
it('a planned expense total cannot acquire its distinct spending-limit baseline', () => {
  const b = sourceProbe('28');
  expect(sourceInputRoleIssues(b, 'SCHEDULE').join(' ')).toContain('baseline');
  const block = b.contentPackage!.centralSource!.block;
  if (block.type !== 'list') throw Error('list');
  block.items[1] = "Week 2: Record each item's price and your chosen spending limit";
  expect(sourceInputRoleIssues(b, 'SCHEDULE')).toEqual([]);
  block.items[1] = "Week 2: Record each item's price and your planned spending total";
  expect(sourceInputRoleIssues(b, 'SCHEDULE')).not.toEqual([]);
  expect(
    sourceInputRoleIssues(
      { contentPackage: readContentPlan(retained('28').plan).briefSnapshot.contentPackage },
      'SCHEDULE',
    ),
  ).toEqual([]);
});
it('a summed price operand must be obtained explicitly before comparison', () => {
  const b = sourceProbe('28');
  b.contentPackage!.centralSource!.block = {
    type: 'list',
    ordered: true,
    items: [
      'List the costume pieces you plan to buy',
      'Record each price and your chosen spending limit',
      'Compare the summed prices with your spending limit',
    ],
  };
  expect(sourceInputRoleIssues(b, 'STEP_PROCESS').join(' ')).toContain('summation');
  b.contentPackage!.centralSource!.block.items[2] =
    'Sum the prices, then compare the summed prices with your spending limit';
  expect(sourceInputRoleIssues(b, 'STEP_PROCESS')).toEqual([]);
});
it('category totals need an explicit overall aggregate for a whole-budget comparison', () => {
  const b = sourceProbe('38');
  expect(sourceInputRoleIssues(b, 'CHALLENGE').join(' ')).toContain('overall');
  const block = b.contentPackage!.centralSource!.block;
  if (block.type !== 'list') throw Error('list');
  block.items[3] = 'Day 4: Add all recorded amounts into one total';
  expect(sourceInputRoleIssues(b, 'CHALLENGE')).toEqual([]);
});
it('negated, crossed-action and after-use acquisitions cannot satisfy required operands', () => {
  const b = sourceProbe('28');
  const check = (items: string[]) => {
    b.contentPackage!.centralSource!.block = { type: 'list', ordered: true, items };
    return sourceInputRoleIssues(b, 'STEP_PROCESS');
  };
  expect(
    check([
      'Record the item prices',
      'Do not record a spending limit',
      'Compare the prices with your spending limit',
    ]),
  ).not.toEqual([]);
  expect(
    check([
      'Record the item prices',
      'The spending limit is unknown',
      'Compare the prices with your spending limit',
    ]),
  ).not.toEqual([]);
  expect(
    check([
      'Record each price and your spending limit',
      'Do not sum the prices',
      'Compare the summed prices with your spending limit',
    ]),
  ).not.toEqual([]);
  expect(
    check([
      'Record each price and your spending limit',
      'Compare the summed prices, then sum the prices',
    ]),
  ).not.toEqual([]);
  expect(
    check([
      'Record each price and your chosen limit',
      'Sum the prices, then compare the summed prices with your limit',
    ]),
  ).toEqual([]);
});
it('a generic log cannot establish funds custody; unspecified custody remains truthful', () => {
  const b = sourceProbe('21');
  expect(sourceInputRoleIssues(b, 'COMPARISON').join(' ')).toContain('funds');
  const block = b.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('table');
  block.rows[0]![2] = 'Not determined by the log';
  expect(sourceInputRoleIssues(b, 'COMPARISON')).toEqual([]);
});
it('normal fresh lifecycle seals and rebuilds the new task contract, with source/owner/old-plan forgeries rejected', () => {
  const old = readContentPlan(retained('30').plan),
    before = JSON.stringify(old);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@10';
  const normalized = readerTaskOutline(
    { ...brief, claims: brief.claims ?? [] },
    old.readerPromise!,
  );
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief: normalized,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const seal = () => {
    const c = buildPlanningCatalog(context, 7);
    return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  };
  const p = seal();
  expect(readContentPlan(p)).toEqual(p);
  expect(seal()).toEqual(p);
  expect(compileArticleSkeleton(p).reviewContract).toMatchObject({
    writerPromptVersion: 'article-narrative-plain-slot@10',
    promptVersion: 'article-source-review@13',
    representationVersion: 'narrative-representation@12',
  });
  for (const mutate of [
    (q: ContentPlan) => (q.owner.articleId = 'another-article'),
    (q: ContentPlan) => (q.objects[0]!.name = 'Forged source'),
    (q: ContentPlan) =>
      ((q.objects[0]!.block as { rows: string[][] }).rows[0]![0] = 'Changed cost'),
    (q: ContentPlan) => (q.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@9'),
  ]) {
    const forged = structuredClone(p);
    mutate(forged);
    expect(() => readContentPlan(forged)).toThrow();
  }
  expect(JSON.stringify(readContentPlan(retained('30').plan))).toBe(before);
  const prompt = plainSlotNarrativePrompt(p, 0);
  expect(prompt).toContain('not an instruction to perform');
  expect(prompt).not.toContain('prepare or carry out sourceFocus');
});
