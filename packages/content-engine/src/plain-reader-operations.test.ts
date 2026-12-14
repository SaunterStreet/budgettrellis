import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection, readContentPlan } from './content-plan';
import {
  compileArticleSkeleton,
  assembleArticleSkeleton,
  slotTextIssues,
} from './article-skeleton';
import { blocksToPlainText } from './blocks';
import { narrativeTruthIssues } from './narrative-truth';
import { plainSlotNarrativePrompt } from './narrative-prompt';
function fixture(
  output: 'plain-slot@3' | 'plain-slot@4' | 'plain-slot@5' = 'plain-slot@4',
  make = designCases.categories,
) {
  const f = make();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  f.context.brief.contentPackage!.narrativeOutput = output;
  const brief = readerTaskOutline({ ...f.context.brief, claims: [] }, f.promise),
    context = { ...f.context, brief };
  const c = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it('code-owned narrative budgets fulfill the existing publication floor with exact source blocks and no quota recovery', () => {
  for (const make of [
    designCases.categories,
    designCases.worksheet,
    designCases.comparison,
    designCases.calculation,
  ]) {
    const plan = fixture('plain-slot@4', make),
      s = compileArticleSkeleton(plan);
    const narrative = Object.fromEntries(
      s.slots.map((slot) => [slot.id, [Array(slot.minimumWords).fill('word').join(' ')]]),
    );
    expect(s.slots.every((slot) => slot.minimumWords != null)).toBe(true);
    for (const slot of s.slots) expect(slotTextIssues(slot, narrative[slot.id]!)).toEqual([]);
    const blocks = assembleArticleSkeleton(s, plan, narrative);
    expect(blocksToPlainText(blocks).split(/\s+/).length).toBeGreaterThanOrEqual(320);
    expect(
      blocks.filter((b) => 'sourceObjectId' in b).map(({ sourceObjectId: _id, ...b }) => b),
    ).toEqual(plan.objects.map((o) => o.block));
    expect(s.slots.find((slot) => slot.sectionIndex === 2)!.readerOperation).toBeTruthy();
    expect(readContentPlan(plan)).toEqual(plan);
  }
  const legacy = compileArticleSkeleton(fixture('plain-slot@3'));
  expect(
    legacy.slots.every((slot) => slot.minimumWords == null && slot.readerOperation == null),
  ).toBe(true);
  expect(legacy.reviewContract!.promptVersion).toBe('article-source-review@6');
});
it('short copy fails the exact fresh slot; editorial and utility opening/repair instructions are explicit', () => {
  const p = fixture(),
    s = compileArticleSkeleton(p),
    slot = s.slots[0]!;
  expect(
    slotTextIssues(slot, [
      'You can inspect your own records before choosing which entry you want to discuss.',
    ]).join(' '),
  ).toContain('useful words');
  expect(plainSlotNarrativePrompt(p, null)).toContain('Source members are withheld deliberately');
  expect(plainSlotNarrativePrompt(p, 2)).toContain('requestedParagraph.readerOperation');
  expect(plainSlotNarrativePrompt(p, 2)).toContain('read previousFailure');
});
it('the exact new development probability, scope and planned-money failures are source-bound rejections, preserving @3', () => {
  const p = fixture();
  for (const text of [
    'A payment line often shows the same amount.',
    'A changed timeframe is the detail most likely to shift the result.',
    'Look for existing commitments that would keep you from attending both days.',
    'That figure anchors everything the two of you will discuss.',
    'A bank statement can show what you have set aside for this purpose.',
    'Your planned contribution is the money you have set aside.',
  ]) {
    expect(narrativeTruthIssues([text], p)).not.toEqual([]);
    expect(narrativeTruthIssues([text], fixture('plain-slot@3'))).toEqual([]);
  }
  expect(
    narrativeTruthIssues(
      [
        'If you have a contribution note, you can record what you intend to give without treating that intention as money already available.',
      ],
      p,
    ),
  ).toEqual([]);
});

it('fresh allocations are targets, not local quotas, while the unchanged document floor and exact source persist', () => {
  const p = fixture('plain-slot@5'),
    s = compileArticleSkeleton(p);
  expect(s.minimumWords).toBe(300);
  expect(
    s.slots.every(
      (slot) => slot.minimumWords == null && slot.maximumWords == null && slot.targetWords != null,
    ),
  ).toBe(true);
  const brief =
    'You can record your own category choice beside your entry before sharing it for discussion.';
  expect(slotTextIssues(s.slots[0]!, [brief])).toEqual([]);
  const n = Object.fromEntries(s.slots.map((slot) => [slot.id, [brief]]));
  // Assembly does not manufacture length or content; the writer and article QA
  // still enforce the actual publication floor after all slots are reviewed.
  expect(blocksToPlainText(assembleArticleSkeleton(s, p, n)).split(/\s+/).length).toBeLessThan(300);
  expect(s.reviewContract!.promptVersion).toBe('article-source-review@8');
  expect(narrativeTruthIssues(['The code-owned source entry defines the amount.'], p)).not.toEqual(
    [],
  );
});
