import { describe, expect, it } from 'vitest';
import { buildFactSheet, CERTIFIED_RECIPE_IDS, recipeById } from '@budgettrellis/creative-engine';
import first from '../fixtures/director-live-proof-1.json';
import second from '../fixtures/director-live-proof-2.json';
import {
  factDictionary,
  validateDirectorCandidatePool,
  validateDirectionPool,
  DIRECTOR_VALIDATION_VERSION,
  fingerprint,
} from './contracts';
import { assignV4Recipes, validateDirectorProposal } from './planning';
const article = {
  title: 'How to Save $5,000 in a Year: A Realistic Monthly, Biweekly, and Weekly Plan',
  content: [],
};
const recipes = CERTIFIED_RECIPE_IDS.map(recipeById).map((r) => ({
  recipeId: r.id,
  archetype: r.archetype,
  hook: r.hook,
  density: r.density,
  headlineChars: r.capacity.headlineChars,
}));
const context = {
  facts: factDictionary(buildFactSheet({ title: article.title, blocks: [] })),
  archetypes: recipes.map((r) => r.archetype),
  photoAllowed: false,
  recipes,
};
describe('Director candidate pool — captured live fixtures, no transport or render', () => {
  it('retains v1 rejection and the strict legacy full-pool validator', () => {
    expect(() => validateDirectorCandidatePool(first, context)).toThrow(
      'insufficient valid candidates',
    );
    expect(() => validateDirectionPool(second, context)).toThrow();
  });
  it('rejects four v2 candidates without relabeling them; eight valid candidates supply a six-recipe plan', () => {
    const accepted = validateDirectorProposal(second, context, article);
    expect(accepted.directions).toHaveLength(8);
    expect(accepted.rejected).toHaveLength(4);
    expect(accepted.rejected.map((r) => r.id)).toEqual([
      'weekly_small_wins',
      'missed_period_recovery',
      'twice_monthly_fit',
      'cadence_compare_table',
    ]);
    const plan = assignV4Recipes({ article, directions: accepted.directions, count: 6 });
    expect(plan.complete).toBe(true);
    expect(plan.qa.passed).toBe(true);
    expect(new Set(plan.selected.map((c) => c.spec.templateKey)).size).toBe(6);
    expect(new Set(plan.selected.map((c) => c.direction.hookType)).size).toBeGreaterThanOrEqual(4);
    for (const d of accepted.directions)
      expect(d).toEqual(second.directions.find((x) => x.id === d.id));
  });
  it('never accepts invented facts or changes numbers while filtering', () => {
    const bad = structuredClone(second);
    bad.directions[0]!.headlineTemplate = 'Save $99999';
    const result = validateDirectorCandidatePool(bad, context);
    expect(result.directions.some((d) => d.id === bad.directions[0]!.id)).toBe(false);
    expect(result.rejected.some((d) => d.id === bad.directions[0]!.id)).toBe(true);
  });
  it('rejects a large individually valid pool that cannot satisfy authoritative final-batch constraints', () => {
    const repeated = {
      directions: Array.from({ length: 12 }, (_, i) => ({
        ...second.directions[0]!,
        id: `repeated_${i}`,
      })),
    };
    expect(validateDirectorCandidatePool(repeated, context).directions).toHaveLength(12);
    expect(() => validateDirectorProposal(repeated, context, article)).toThrow(
      'no complete diverse six-member plan',
    );
  });
  it('keeps duplicate identities and malformed envelopes fatal', () => {
    const bad = structuredClone(second);
    bad.directions[1]!.id = bad.directions[0]!.id;
    expect(() => validateDirectorCandidatePool(bad, context)).toThrow('duplicate direction id');
    expect(() =>
      validateDirectorCandidatePool({ directions: second.directions.slice(0, 6) }, context),
    ).toThrow();
  });
  it('isolates new validation semantics in request identity and revalidates cached schema input', () => {
    expect(
      fingerprint({ article: 'same', validationVersion: DIRECTOR_VALIDATION_VERSION }),
    ).not.toBe(fingerprint({ article: 'same' }));
    expect(validateDirectorCandidatePool(JSON.parse(JSON.stringify(second)), context)).toEqual(
      validateDirectorCandidatePool(second, context),
    );
  });
});
