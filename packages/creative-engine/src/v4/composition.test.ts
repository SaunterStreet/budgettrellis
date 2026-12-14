import { validateSpatialContract } from './spatial-contract';
import { describe, expect, it } from 'vitest';
import { COMPOSITION_RECIPES, COMPOSITION_FAMILIES, compositionParts } from './composition';
import {
  recipeGeometrySimilarity,
  materialRegions,
  validateRecipeCapacity,
  renderRecipe,
} from './grammar';
import { diagnoseComposition } from './diagnostics';
import { PlaywrightRenderer } from '../renderer';
import type { CreativeSpec } from '../types';
const recipe = COMPOSITION_RECIPES[0]!;
const spec: CreativeSpec = {
  family: recipe.family,
  hookType: recipe.hook,
  templateKey: recipe.id,
  layout: recipe.id,
  headline: 'Plan your savings goal',
  subtitle: 'A regular transfer builds a savings habit.',
  cta: 'See the savings plan',
  palette: 'sage',
  data: { bigValue: '$5,000.00', caption: 'Your annual savings goal', items: [] },
};
describe('authored composition contracts', () => {
  it('has curated named families and unique stable recipes', () => {
    expect(COMPOSITION_FAMILIES.length).toBeGreaterThanOrEqual(12);
    expect(COMPOSITION_FAMILIES.length).toBeLessThanOrEqual(20);
    expect(new Set(COMPOSITION_RECIPES.map((r) => r.id)).size).toBe(COMPOSITION_RECIPES.length);
    for (const family of COMPOSITION_FAMILIES)
      expect(
        COMPOSITION_RECIPES.filter((r) => r.compositionFamily === family).length,
      ).toBeGreaterThanOrEqual(2);
  });
  it('allocates nonoverlapping bounded semantic regions before decoration', () => {
    for (const r of COMPOSITION_RECIPES) {
      expect(validateSpatialContract(r)).toEqual([]);
      expect(diagnoseComposition(r).diagnostics.filter((d) => d.severity === 'BLOCK')).toEqual([]);
      for (let i = 0; i < r.regions.length; i++)
        for (let j = i + 1; j < r.regions.length; j++) {
          const a = r.regions[i]!,
            b = r.regions[j]!;
          expect(
            Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
              Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y),
          ).toBe(false);
        }
      expect(compositionParts(r).length).toBeGreaterThan(0);
    }
  });
  it('does not claim renamed or recolored geometry is unique', () => {
    expect(
      recipeGeometrySimilarity(
        materialRegions(recipe),
        materialRegions({ ...recipe, id: 'renamed' }),
      ),
    ).toBe(1);
  });
  it('rejects oversize financial values and unsupported media before rendering', () => {
    expect(
      validateRecipeCapacity(recipe, {
        ...spec,
        data: { ...spec.data, bigValue: '$' + '9'.repeat(40) },
      }),
    ).toContain('dominant value capacity');
    expect(
      validateRecipeCapacity(recipe, {
        ...spec,
        data: { ...spec.data, backgroundImage: 'https://example.invalid/photo' },
      }),
    ).toContain('unsupported photo');
  });
  it('reports localized narrow-column diagnostics without inventing a beauty score', () => {
    const r = {
      ...recipe,
      regions: recipe.regions.map((x) => (x.role === 'proof' ? { ...x, width: 200 } : x)),
    };
    expect(diagnoseComposition(r).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'TEXT_TOO_NARROW', region: 'proof' }),
      ]),
    );
  });
  it('fits actual browser glyphs, currency and wrapping within readable floors', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      for (const headline of [
        'A narrow word: iiiiiiiiii',
        'A wide word: WWWWWWWWWW',
        'Could a small habit fund your next goal?',
      ]) {
        const result = await renderer.renderWithQA(
          renderRecipe(recipe, {
            ...spec,
            headline,
            data: { ...spec.data, bigValue: '$125,000.00' },
          }),
          { failOnQa: false },
        );
        expect(result.qa.fontFit?.every((f) => f.passed && f.attempts <= 130)).toBe(true);
        expect(result.qa.fontFit?.every((f) => f.fontPx >= 24)).toBe(true);
        expect(result.qa.regional?.regions.length).toBe(4);
      }
    } finally {
      await renderer.close();
    }
  });
  it('fails an unbreakable long word rather than shrinking below the floor', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      const result = await renderer.renderWithQA(
        renderRecipe(recipe, { ...spec, headline: 'W'.repeat(60) }),
        { failOnQa: false },
      );
      expect(result.qa.passed).toBe(false);
      expect(result.qa.fontFit?.find((f) => f.region === 'TITLE')?.passed).toBe(false);
    } finally {
      await renderer.close();
    }
  });
});
