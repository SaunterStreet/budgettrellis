import type { Block } from './blocks';
import type { ContentPlan } from './content-plan';
import { planHash } from './plan-contract';

/** Place canonical utilities in their source sections, not all after the
 * first heading. Only byte-equivalent narrative duplicates are removed. */
export function assemblePlanArticle(narrative: readonly Block[], plan: ContentPlan): Block[] {
  const clean = (b: Block) => {
    const { sourceObjectId: _source, ...copy } = b;
    if (copy.type === 'paragraph') delete copy.quantitativeFactId;
    return copy;
  };
  const objectCopies = new Set(plan.objects.map((o) => planHash(clean(o.block))));
  const headings = narrative.flatMap((b, index) =>
    b.type === 'heading' ? [{ index, text: b.text.trim().toLowerCase() }] : [],
  );
  const placements = new Map<number, ContentPlan['objects']>();
  const unplaced: ContentPlan['objects'] = [];
  for (const object of plan.objects) {
    const sourceHeadings = object.sourceSections.map((i) =>
      plan.briefSnapshot.outline[i]?.heading.trim().toLowerCase(),
    );
    const heading = headings.find((h) => sourceHeadings.includes(h.text));
    if (!heading) unplaced.push(object);
    else placements.set(heading.index, [...(placements.get(heading.index) ?? []), object]);
  }
  if (plan.briefSnapshot.contentPackage?.version === 'content-package@2') {
    // Natural introduction within the planned section comes before its object.
    // Move only the placement index, never source copy, identity or seal.
    for (const [index, objects] of [...placements]) {
      const end = headings.find((h) => h.index > index)?.index ?? narrative.length;
      const intro = narrative.findIndex((b, i) => i > index && i < end && b.type === 'paragraph');
      if (intro >= 0) {
        placements.delete(index);
        placements.set(intro, [...(placements.get(intro) ?? []), ...objects]);
      }
    }
  }
  const result: Block[] = [];
  for (const [index, block] of narrative.entries()) {
    if (!objectCopies.has(planHash(clean(block)))) result.push(block);
    for (const object of placements.get(index) ?? [])
      result.push({ ...object.block, sourceObjectId: object.id });
  }
  // Missing section labels never cause loss, inferred placement or a changed
  // seal. Retain unmatched objects exactly once at the end.
  for (const object of unplaced) result.push({ ...object.block, sourceObjectId: object.id });
  return result;
}
