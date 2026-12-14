import { GOLDEN_RECIPES, goldenFamily, goldenCapacity, renderGoldenSpec } from './golden-recipes';
import { validateSpatialContract } from './spatial-contract';
/** Authored quality catalog; historical recipes remain addressable, never promoted. */
import * as legacy from './legacy-grammar';
import {
  COMPOSITION_RECIPES,
  compositionGeometry,
  renderComposition,
  type CompositionRecipe,
} from './composition';
import type { CreativeSpec } from '../types';
export type { Box, Region, LayoutRecipe, Dominant } from './legacy-grammar';
export {
  GRAMMAR_VERSION,
  DESIGN_VERSION,
  DOMINANTS,
  PRIMITIVES,
  recipeGeometrySimilarity,
} from './legacy-grammar';
export { COMPOSITION_FAMILIES } from './composition';
export const RECIPE_CANDIDATES: legacy.LayoutRecipe[] = COMPOSITION_RECIPES;
export const RAW_RECIPE_COMBINATIONS = RECIPE_CANDIDATES.length;
export function generateRecipeCandidates(): legacy.LayoutRecipe[] {
  return structuredClone(RECIPE_CANDIDATES);
}
const byId = new Map(COMPOSITION_RECIPES.map((r) => [r.id, r]));
export function recipeById(id: string): legacy.LayoutRecipe {
  return GOLDEN_RECIPES.find((r) => r.id === id) ?? byId.get(id) ?? legacy.recipeById(id);
}
export function materialRegions(r: legacy.LayoutRecipe): legacy.Region[] {
  if (goldenFamily(r.id)) return r.regions;
  return 'compositionFamily' in r
    ? compositionGeometry(r as CompositionRecipe)
    : legacy.materialRegions(r);
}
export function primitiveParts(r: legacy.LayoutRecipe) {
  return legacy.primitiveParts(r);
}
export function validateRecipeCapacity(r: legacy.LayoutRecipe, s: CreativeSpec): string[] {
  if (goldenFamily(r.id)) {
    if (JSON.stringify(r) !== JSON.stringify(recipeById(r.id))) return ['mutated Golden recipe'];
    return goldenCapacity(s);
  }
  const errors = legacy.validateRecipeCapacity(r, s);
  if (byId.has(r.id)) {
    errors.push(...validateSpatialContract(r as CompositionRecipe));
    if (s.data.items?.some((i) => i.length > 65 || !i.trim())) errors.push('item text capacity');
    if ((s.data.bigValue?.length ?? 0) > 18) errors.push('dominant value capacity');
    if ((s.data.caption?.length ?? 0) > 90) errors.push('caption capacity');
  }
  return errors;
}
export function renderRecipe(r: legacy.LayoutRecipe, s: CreativeSpec): string {
  if (goldenFamily(r.id)) {
    const errors = validateRecipeCapacity(r, s);
    if (errors.length) throw new Error('RECIPE_CAPACITY_FAIL: ' + errors.join(', '));
    return renderGoldenSpec(s).html;
  }
  if (!byId.has(r.id)) return legacy.renderRecipe(r, s);
  if (JSON.stringify(r) !== JSON.stringify(recipeById(r.id)))
    throw new Error('RECIPE_CAPACITY_FAIL: mutated recipe');
  const errors = validateRecipeCapacity(r, s);
  if (errors.length) throw new Error('RECIPE_CAPACITY_FAIL: ' + errors.join(', '));
  return renderComposition(r as CompositionRecipe, s);
}
