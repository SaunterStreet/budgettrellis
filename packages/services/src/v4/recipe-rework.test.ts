import { describe, expect, it } from 'vitest';
import { recipeReworkAlternatives } from './recipe-rework';
import { assignV4Recipes } from './planning';
import { deterministicDirections } from './fixture-directions';
import {
  RECIPE_CANDIDATES,
  CERTIFIED_RECIPE_IDS,
  recipeById,
  structuralSignature,
} from '@budgettrellis/creative-engine';
import { composeForArchetype } from '../creative-v3';
import fixture from '../fixtures/batch3-rework.json';
import { factSheetFor } from '../creative-state';
describe('quality recipes use existing direction and rework contracts', () => {
  it('admits eight operator-approved Golden designs and excludes the pending reworks', () => {
    expect(CERTIFIED_RECIPE_IDS).toHaveLength(14);
    for (const family of ['comparison', 'calendar_plan', 'stat_dashboard', 'envelope_budget'])
      expect(CERTIFIED_RECIPE_IDS).not.toContain('v4.golden.v1.' + family);
  });
  it('assigns six compatible candidate recipes without selecting an unsupported direction slot', () => {
    const result = assignV4Recipes({
      article: fixture.article,
      directions: deterministicDirections(),
      recipes: RECIPE_CANDIDATES.map((r) => r.id),
    });
    expect(result.complete).toBe(true);
    expect(new Set(result.selected.map((c) => recipeById(c.spec.templateKey).archetype)).size).toBe(
      6,
    );
    expect(result.qa.passed).toBe(true);
  });
  it('adapts a composed base to bounded matching recipes without changing facts or hook', () => {
    const base = composeForArchetype(
      fixture.article,
      factSheetFor(fixture.article),
      'HERO_NUMBER',
    )!;
    const alternatives = recipeReworkAlternatives(
      [base],
      RECIPE_CANDIDATES.map((r) => r.id),
    );
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.length).toBeLessThanOrEqual(6);
    for (const c of alternatives) {
      expect(c.hookType).toBe(base.hookType);
      expect(c.data.bigValue).toBe(base.data.bigValue);
      expect(structuralSignature(c).compositionArchetype).toBe('HERO_NUMBER');
    }
  });
  it('does not manufacture a fallback when no certified recipe exists', () => {
    const base = composeForArchetype(
      fixture.article,
      factSheetFor(fixture.article),
      'HERO_NUMBER',
    )!;
    expect(recipeReworkAlternatives([base])).toEqual([]);
  });
});
