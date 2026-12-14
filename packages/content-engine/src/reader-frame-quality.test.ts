import { expect, it } from 'vitest';
import incident from './fixtures/development-plain21-reader-frame.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { readerCopyQualityIssues } from './reader-copy-quality';
import { readerFrameIssues } from './reader-frame-quality';
import { plainSlotNarrativePrompt } from './narrative-prompt';
function fresh() {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@22';
  const c = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(c, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
}
it('exact machine-clean incident now rejects public validation language and modal memory benefit without changing its source', () => {
  const old = readContentPlan(incident.plan),
    p = fresh(),
    copy = incident.article.blocks
      .filter((b) => b.type === 'paragraph')
      .map((b) => b.text)
      .join(' ');
  const issues = readerCopyQualityIssues(copy, p);
  expect(issues.some((s) => s.includes('memory benefit'))).toBe(true);
  expect(issues.some((s) => s.includes('validation'))).toBe(true);
  expect(readerFrameIssues(copy, old)).toEqual([]);
  expect(p.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(p)).toEqual(p);
});
it('preparation, central explanation and application bind different retained elements where the source supports it', () => {
  const p = fresh(),
    s = compileArticleSkeleton(p),
    old = compileArticleSkeleton(readContentPlan(incident.plan));
  expect(s.slots.map((x) => x.sourceFocus?.entry)).toEqual(
    p.objects[0]!.block.type === 'list' ? p.objects[0]!.block.items : [],
  );
  expect(old.slots[1]!.sourceFocus!.entry).toBe(old.slots[2]!.sourceFocus!.entry);
  expect(plainSlotNarrativePrompt(p, 1)).toContain('Explain the reader’s actual use directly');
  expect(old.id).toBe(incident.narrativeCheckpoint.skeletonId);
});
it('modal and definite causal memory claims fail; open personal questions, negation and actual lookup stay available', () => {
  const p = fresh();
  for (const copy of [
    'That date could help you recall which contributions the notes cover.',
    'A reminder may help you remember the purchase.',
    'Your annotation makes it easier to remember the choice.',
    'Why does your annotation help you remember?',
    'The receipt does not list every item, but the note helps you remember them.',
  ])
    expect(readerFrameIssues(copy, p)).not.toEqual([]);
  for (const copy of [
    'Would a note help you recall the purchase?',
    'Your annotation does not help you recall every detail.',
    'Your annotation may not help you remember every detail.',
    'You can look up the recorded date beside your own entry.',
  ])
    expect(readerFrameIssues(copy, p)).toEqual([]);
});
