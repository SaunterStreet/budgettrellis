import { recipeGeometrySimilarity, materialRegions, type LayoutRecipe } from './grammar';
import { perceptualSimilarity } from '../perceptual';
import { V3_SIMILARITY_THRESHOLDS } from '../similarity';
export interface RecipeEvidence {
  recipe: LayoutRecipe;
  renderPassed: boolean;
  capacityPassed: boolean;
  dHash: string;
  artifactHash: string;
  family: string;
}
export interface ReviewDecision {
  id: string;
  artifactHash: string;
  decision: 'CERTIFY' | 'REWORK' | 'REJECT';
  reason?: string;
}
/** Offline proposal only. Never writes the production allowlist. Decisions bind to
 * the actual artifact bytes; changed output invalidates a previous visual review.
 */
export function reviewAdmission(evidence: RecipeEvidence[], decisions: ReviewDecision[]) {
  const accepted: RecipeEvidence[] = [];
  const rejected: { id: string; reason: string }[] = [];
  for (const e of evidence) {
    const matches = decisions.filter(
      (d) => d.id === e.recipe.id && d.artifactHash === e.artifactHash,
    );
    if (!e.renderPassed || !e.capacityPassed) {
      rejected.push({ id: e.recipe.id, reason: 'TECHNICAL_BLOCK' });
      continue;
    }
    if (matches.length !== 1 || matches[0]!.decision !== 'CERTIFY') {
      rejected.push({ id: e.recipe.id, reason: 'VISUAL_REVIEW_REQUIRED' });
      continue;
    }
    const duplicate = accepted.find(
      (a) =>
        recipeGeometrySimilarity(materialRegions(a.recipe), materialRegions(e.recipe)) >=
          V3_SIMILARITY_THRESHOLDS.sameBatchStructuralBlock ||
        perceptualSimilarity(a.dHash, e.dHash) >= V3_SIMILARITY_THRESHOLDS.sameBatchPerceptualBlock,
    );
    if (duplicate) {
      rejected.push({ id: e.recipe.id, reason: 'DUPLICATE: ' + duplicate.recipe.id });
      continue;
    }
    accepted.push(e);
  }
  const families: Record<string, number> = {};
  for (const a of accepted) families[a.family] = (families[a.family] ?? 0) + 1;
  return {
    accepted: accepted.map((a) => a.recipe.id),
    rejected,
    families,
    // Initial quality-first rollout: eight reviewed recipes, not the retired
    // 40-recipe expansion milestone. Hard render/dedup gates above are unchanged.
    milestonePassed: accepted.length >= 8,
  };
}
