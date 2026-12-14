import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain11-delivery.json';
import previous from './fixtures/development-plain10-writing-guidance.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import {
  compileArticleSkeleton,
  assembleArticleSkeleton,
  slotTextIssues,
} from './article-skeleton';
import { blocksToPlainText } from './blocks';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { readerCopyQualityIssues } from './reader-copy-quality';
import { readerTaskBoundaryIssues } from './reader-task-boundary';
import { editorialTaskDesignIssues } from './editorial-task-design';
import { deriveReaderPromise } from './reader-promise';
import { sourceInputRoleIssues } from './source-input-roles';
const incident = (id: string) =>
  incidents.cases.find((c) => c.id === id || c.id.endsWith('-' + id))!;
const copy = (id: string, slot: string) =>
  (incident(id).narrative as Record<string, string[]>)[slot]![0]!;
function compile(id: string, output: 'plain-slot@11' | 'plain-slot@12') {
  const old = readContentPlan(incident(id).plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = output;
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
function grammar(id: string): ContentPlan {
  const p = structuredClone(
    readContentPlan(previous.cases.find((c) => c.id.endsWith('-' + id))!.plan),
  );
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@12';
  return p;
}
it('the retained underlength run fails its first short slot, preserving the document floor and literal source', () => {
  const p = compile('01', 'plain-slot@12'),
    s = compileArticleSkeleton(p),
    old = compileArticleSkeleton(compile('01', 'plain-slot@11'));
  expect(s.minimumWords).toBe(300);
  const before = s.slots.find((s) => s.id === 'section-0')!;
  expect(before.minimumWords).toBeGreaterThan(85);
  expect(slotTextIssues(before, [copy('01', 'section-0')]).join(' ')).toContain('useful words');
  expect(
    slotTextIssues(
      old.slots.find((s) => s.id === 'section-0')!,
      [copy('01', 'section-0')],
    ),
  ).toEqual([]);
  const n = Object.fromEntries(
    s.slots.map((slot) => [
      slot.id,
      [
        Array(slot.minimumWords ?? slot.targetWords)
          .fill('word')
          .join(' '),
      ],
    ]),
  );
  const blocks = assembleArticleSkeleton(s, p, n);
  expect(blocksToPlainText(blocks).split(/\s+/).length).toBeGreaterThanOrEqual(300);
  expect(
    blocks.filter((b) => 'sourceObjectId' in b).map(({ sourceObjectId: _id, ...b }) => b),
  ).toEqual(p.objects.map((o) => o.block));
  expect(readContentPlan(p)).toEqual(p);
});
it('a reference application receives one exact local definition instead of generic copy-permission work', () => {
  const p = compile('40', 'plain-slot@12'),
    s = compileArticleSkeleton(p),
    old = compileArticleSkeleton(compile('40', 'plain-slot@11'));
  expect(s.slots.find((s) => s.id === 'section-0')!.sourceFocus).toBeUndefined();
  expect(s.slots.find((s) => s.id === 'section-2')!.sourceFocus!.entry).toContain(
    'Returned contribution',
  );
  expect(s.slots.find((s) => s.id === 'section-2')!.readerOperation).toContain(
    'exact local definition',
  );
  expect(old.slots.find((s) => s.id === 'section-2')!.sourceFocus).toBeUndefined();
  expect(plainSlotNarrativePrompt(p, 0)).toContain(
    'locate its underlying information without doing that action',
  );
  expect(plainSlotNarrativePrompt(p, 2)).toContain('a few distinct context details');
});
it('a generic spreadsheet does not acquire a formula merely from the totals cell', () => {
  const p = grammar('21'),
    pkg = p.briefSnapshot.contentPackage!;
  pkg.centralSource!.block = incident('20').source![0]!.block as NonNullable<
    typeof pkg.centralSource
  >['block'];
  expect(sourceInputRoleIssues({ contentPackage: pkg }, 'COMPARISON').join(' ')).toContain(
    'formula',
  );
  const b = pkg.centralSource!.block;
  if (b.type !== 'table') throw Error('table');
  b.columns[2] = 'Formula-based Expense Spreadsheet';
  expect(sourceInputRoleIssues({ contentPackage: pkg }, 'COMPARISON')).toEqual([]);
});
it('a replacement price cannot silently become a chosen savings goal', () => {
  const p = grammar('34');
  expect(readerCopyQualityIssues(copy('34', 'section-0'), p).join(' ')).toContain('savings goal');
  expect(
    readerCopyQualityIssues(
      'Locate the amount you choose to save, which may be part of the replacement cost. Choose the months for that goal.',
      p,
    ),
  ).toEqual([]);
});
it('exact unsupported reflective rankings and psychological mechanisms fail without rejecting actual observation', () => {
  const p = grammar('44');
  for (const text of [
    copy('aq-holdout-editorial-1', 'opening'),
    copy('aq-holdout-editorial-1', 'section-1'),
  ])
    expect(readerTaskBoundaryIssues(text, p)).not.toEqual([]);
  expect(
    readerTaskBoundaryIssues(
      'You might pause and see whether the other person adds anything, then ask what they meant.',
      p,
    ),
  ).toEqual([]);
  const c = incident('aq-holdout-editorial-2');
  const optional = structuredClone(p.briefSnapshot);
  optional.outline = c.outline!;
  expect(
    editorialTaskDesignIssues(
      optional,
      deriveReaderPromise(c.topic, 'TOPIC', 'reader-promise@7'),
    ).join(' '),
  ).toContain('premise');
});
it('preparation identifies a reference question while the displayed guide owns the lookup', () => {
  const p = compile('40', 'plain-slot@12');
  expect(
    readerTaskBoundaryIssues(copy('40', 'section-0'), p, {
      sectionIndex: 0,
      readerPhase: 'BEFORE_OBJECT',
    }).join(' '),
  ).toContain('Term/Meaning');
  expect(
    readerTaskBoundaryIssues(
      'If you have the record, locate the term you want to check and note where you saw it.',
      p,
      { sectionIndex: 0, readerPhase: 'BEFORE_OBJECT' },
    ),
  ).toEqual([]);
});
