import { describe, it, expect } from 'vitest';
import {
  RECIPE_CANDIDATES,
  generateRecipeCandidates,
  recipeById,
  renderRecipe,
  materialRegions,
  recipeGeometrySimilarity,
  validateRecipeCapacity,
} from '@budgettrellis/creative-engine';
import type { CreativeSpec } from '@budgettrellis/creative-engine';
const recipe = recipeById('v4.number.poster');
const spec: CreativeSpec = {
  family: recipe.family,
  hookType: recipe.hook,
  templateKey: recipe.id,
  layout: recipe.id,
  headline: 'Make your savings goal manageable',
  subtitle: 'Choose a regular transfer and check your progress.',
  cta: 'See the savings plan',
  palette: 'sage',
  data: { bigValue: '$5,000', caption: 'An annual savings goal', items: [] },
};
describe('V4 grammar admission', () => {
  it('generates deterministic compatible metadata, not 100 source components', () => {
    expect(generateRecipeCandidates()).toEqual(RECIPE_CANDIDATES);
    expect(new Set(RECIPE_CANDIDATES.map((r) => r.id)).size).toBe(RECIPE_CANDIDATES.length);
    expect(RECIPE_CANDIDATES.length).toBeGreaterThanOrEqual(38);
    expect(RECIPE_CANDIDATES.every((r) => r.id.startsWith('v4.quality.'))).toBe(true);
  });
  it('colors and IDs do not constitute structural novelty', () => {
    const boxes = materialRegions(recipe);
    expect(
      recipeGeometrySimilarity(
        boxes,
        boxes.map((b) => ({ ...b, primitive: 'renamed' })),
      ),
    ).toBe(1);
    expect(
      recipeGeometrySimilarity(
        boxes,
        boxes.map((b) => ({ ...b, x: b.x + 2 })),
      ),
    ).toBeGreaterThan(0.85);
  });
  it('genuine region and card topology changes are distinguishable', () => {
    expect(
      recipeGeometrySimilarity(
        materialRegions(recipe),
        materialRegions(recipeById('v4.steps.left-rail')),
      ),
    ).toBeLessThan(0.85);
  });
  it('rejects mutated recipe definitions and unknown recipe IDs', () => {
    expect(() => recipeById('v4.fake')).toThrow();
    expect(() => renderRecipe({ ...recipe, topology: 'renamed' }, spec)).toThrow();
  });
  it('rejects overflow, empty regions, invisible CTA and unsupported photos', () => {
    for (const altered of [
      { ...spec, headline: 'x'.repeat(100) },
      { ...spec, cta: '' },
      { ...spec, data: {} },
      { ...spec, data: { ...spec.data, backgroundImage: 'url' } },
    ])
      expect(validateRecipeCapacity(recipe, altered).length).toBeGreaterThan(0);
  });
  it('escapes copy and uses bounded readable fitting', () => {
    expect(
      renderRecipe(recipe, { ...spec, headline: 'Save safely <script>alert</script>' }),
    ).not.toContain('<script>alert');
    expect(() =>
      renderRecipe(recipe, { ...spec, data: { ...spec.data, bigValue: '$' + '9'.repeat(100) } }),
    ).toThrow(/CAPACITY/);
  });
});
