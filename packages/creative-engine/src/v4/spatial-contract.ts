import type { CompositionRecipe, CompositionRegion } from './composition';
export const COMPOSITION_STAGES = [
  'ALLOCATE_REGIONS',
  'FIT_DOMINANT',
  'FIT_SUPPORT',
  'PLACE_PROOF',
  'PLACE_CTA_BRAND',
  'DECORATE',
  'GEOMETRY_QA',
  'FEED_REVIEW',
] as const;
export interface SpatialRelationship {
  before: string;
  after: string;
  axis: 'vertical' | 'horizontal';
  minimumGap: number;
}
/** Authored reading order is independent of DOM order and palette. For each
 * consecutive semantic region, record the allocated major spatial relationship.
 * This validates discrete contracts, not a runtime nonlinear optimization loop.
 */
export function spatialRelationships(recipe: CompositionRecipe): SpatialRelationship[] {
  const ordered = [...recipe.regions].sort((a, b) => a.order - b.order);
  return ordered.slice(1).map((next, i) => {
    const previous = ordered[i]!;
    const vertical = next.y >= previous.y + previous.height;
    return {
      before: previous.name,
      after: next.name,
      axis: vertical ? 'vertical' : 'horizontal',
      minimumGap: 24,
    };
  });
}
export function validateSpatialContract(recipe: CompositionRecipe): string[] {
  const errors: string[] = [];
  const regions = new Map(recipe.regions.map((r) => [r.name, r]));
  if (regions.size !== recipe.regions.length) errors.push('duplicate semantic region');
  for (const relationship of spatialRelationships(recipe)) {
    const a = regions.get(relationship.before)!,
      b = regions.get(relationship.after)!;
    const gap =
      relationship.axis === 'vertical'
        ? b.y - a.y - a.height
        : Math.max(b.x - a.x - a.width, a.x - b.x - b.width);
    if (gap < relationship.minimumGap) errors.push(`WEAK_READING_FLOW: ${a.name} -> ${b.name}`);
  }
  const overlaps = (a: CompositionRegion, b: CompositionRegion) =>
    Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
  recipe.regions.forEach((a, i) => {
    for (const b of recipe.regions.slice(i + 1))
      if (overlaps(a, b)) errors.push(`REGION_OVERFLOW: ${a.name}/${b.name}`);
  });
  return errors;
}
