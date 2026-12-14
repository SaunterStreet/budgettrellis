import { describe, expect, it } from 'vitest';
import { reviewAdmission, type RecipeEvidence } from './certification';
import { COMPOSITION_RECIPES } from './composition';
const evidence: RecipeEvidence = {
  recipe: COMPOSITION_RECIPES[0]!,
  renderPassed: true,
  capacityPassed: true,
  dHash: '0000000000000000',
  artifactHash: 'render-v1',
  family: 'NUMBER_POSTER',
};
const decision = {
  id: evidence.recipe.id,
  artifactHash: evidence.artifactHash,
  decision: 'CERTIFY' as const,
};
describe('offline review admission', () => {
  it('requires a decision bound to the actual render', () => {
    expect(reviewAdmission([evidence], []).accepted).toEqual([]);
    expect(
      reviewAdmission([{ ...evidence, artifactHash: 'changed' }], [decision]).accepted,
    ).toEqual([]);
  });
  it('never lets a visual decision override technical failure', () => {
    expect(reviewAdmission([{ ...evidence, renderPassed: false }], [decision]).accepted).toEqual(
      [],
    );
    expect(reviewAdmission([{ ...evidence, capacityPassed: false }], [decision]).accepted).toEqual(
      [],
    );
  });
  it('blocks identical geometry under a renamed identity', () => {
    const other = { ...evidence, recipe: { ...evidence.recipe, id: 'renamed' } };
    const result = reviewAdmission([evidence, other], [decision, { ...decision, id: 'renamed' }]);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected[0]?.reason).toContain('DUPLICATE');
  });
  it('blocks a perceptual duplicate even with different declared geometry', () => {
    const other = { ...evidence, recipe: COMPOSITION_RECIPES[10]! };
    expect(
      reviewAdmission([evidence, other], [decision, { ...decision, id: other.recipe.id }]).accepted,
    ).toHaveLength(1);
  });
  it('accepts individual valid evidence without claiming the library milestone', () => {
    const r = reviewAdmission([evidence], [decision]);
    expect(r.accepted).toEqual([evidence.recipe.id]);
    expect(r.milestonePassed).toBe(false);
  });
  it('retains explicit reject and rework decisions', () => {
    for (const status of ['REWORK', 'REJECT'] as const)
      expect(reviewAdmission([evidence], [{ ...decision, decision: status }]).accepted).toEqual([]);
  });
});
