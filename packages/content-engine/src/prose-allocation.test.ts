import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain17-prose-quotas.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton, slotTextIssues } from './article-skeleton';
import { planHash } from './plan-contract';
import { narrativeTruthIssues } from './narrative-truth';
function rebuild(old: ContentPlan) {
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@18';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it.each(incidents.cases)(
  'retained $id has a paragraph allocation miss, not a document length verdict',
  (c) => {
    const old = readContentPlan(c.plan),
      oldHash = planHash(old);
    const oldSlot = compileArticleSkeleton(old).slots.find((s) => s.id === c.slotId)!;
    expect(slotTextIssues(oldSlot, c.copy)).toEqual(c.failure.reasons);
    const fresh = rebuild(old),
      skeleton = compileArticleSkeleton(fresh);
    const slot = skeleton.slots.find((s) => s.id === c.slotId)!;
    expect(slotTextIssues(slot, c.copy)).toEqual([]);
    expect(slot.targetWords).toBe(oldSlot.targetWords);
    expect(slot.maxCharacters).toBe(oldSlot.maxCharacters);
    expect(skeleton.minimumWords).toBe(300);
    expect(skeleton.slots.every((s) => s.minimumWords == null)).toBe(true);
    expect(fresh.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(readContentPlan(fresh)).toEqual(fresh);
    expect(planHash(readContentPlan(old))).toBe(oldHash);
    // This is only a format/allocation assertion: source review remains mandatory.
    expect(skeleton.reviewContract?.promptVersion).toBe('article-source-review@20');
  },
);
it('new allocation contract retains bounded prose, source truth and anti-markup guards', () => {
  const p = rebuild(readContentPlan(incidents.cases[0]!.plan)),
    s = compileArticleSkeleton(p).slots[0]!;
  expect(slotTextIssues(s, ['Too short.'])).not.toEqual([]);
  expect(slotTextIssues(s, ['text '.repeat(400)])).not.toEqual([]);
  expect(
    slotTextIssues(s, ['Enter $50 as the expense amount in your own personal notes.']),
  ).not.toEqual([]);
  expect(
    slotTextIssues(s, ['<script>Never preserve this source as reader prose.</script>']),
  ).not.toEqual([]);
  expect(narrativeTruthIssues(['A payment line often shows the same amount.'], p)).not.toEqual([]);
});
