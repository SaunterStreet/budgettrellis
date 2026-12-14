import { expect, it } from 'vitest';
import incident from './fixtures/development-plain24-distributed-focus.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { packageProseIssues } from './content-package';
import { developedMemberReferences } from './distributed-source-references';
import type { Block } from './blocks';
function fixture() {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@25';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const copy = [
    ...Object.values(incident.narrativeCheckpoint.valid).flat(),
    ...incident.narrativeCheckpoint.rejected['section-2'],
  ];
  return { old, plan, copy, blocks: copy.map((text) => ({ type: 'paragraph' as const, text })) };
}
it('the exact assembly incident distinguishes developed separate member references from a copied set without changing its source', () => {
  const { old, plan, blocks } = fixture();
  const duplicate = (p: typeof plan) =>
    packageProseIssues(blocks, p).filter((s) => s.includes('canonical member set'));
  expect(duplicate(old)).not.toEqual([]);
  expect(duplicate(plan)).toEqual([]);
  // Other defects in that retained prose are not waived or certified here.
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(plan)).toEqual(plan);
});
it('a single-paragraph complete set and bare distributed copies still fail', () => {
  const { plan } = fixture();
  const b = plan.objects[0]!.block;
  if (b.type !== 'list') throw Error('fixture');
  for (const paragraphs of [
    b.items,
    [b.items.join('; ')],
    b.items.map((m) => `The named suggestion is ${m}. You can use this suggestion for your task.`),
  ]) {
    const blocks: Block[] = paragraphs.map((text) => ({ type: 'paragraph', text }));
    expect(packageProseIssues(blocks, plan).some((s) => s.includes('canonical member set'))).toBe(
      true,
    );
  }
  const members = b.items.map((s) => s.toLowerCase());
  expect(developedMemberReferences(members, [members.join('; ')])).toBe(false);
});
it('adding the entire set to each developed paragraph cannot hide behind the focus contract', () => {
  const { plan, copy } = fixture();
  const b = plan.objects[0]!.block;
  if (b.type !== 'list') throw Error('fixture');
  const blocks: Block[] = copy.map((text) => ({
    type: 'paragraph',
    text: text + ' ' + b.items.join('; '),
  }));
  expect(packageProseIssues(blocks, plan).some((s) => s.includes('canonical member set'))).toBe(
    true,
  );
});
