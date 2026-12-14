import { describe, expect, it, vi } from 'vitest';
import { buildFactSheet, CERTIFIED_RECIPE_IDS, recipeById } from '@budgettrellis/creative-engine';
import fixture from '../fixtures/director-live-proof-1.json';
import {
  factDictionary,
  validateCreativeDirection,
  validateDirectionPool,
  fingerprint,
  DIRECTOR_PATTERN_HOOKS,
} from './contracts';
import { directorRequest, approximateTokens, type CreativeDirectorContext } from './prompts';
import { goldenFallbackDirections } from './fixture-directions';
const recipes = CERTIFIED_RECIPE_IDS.map(recipeById).map((r) => ({
  recipeId: r.id,
  archetype: r.archetype,
  hook: r.hook,
  density: r.density,
  headlineChars: r.capacity.headlineChars,
}));
const context = {
  facts: factDictionary(buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })),
  archetypes: recipes.map((r) => r.archetype),
  photoAllowed: false,
  recipes,
};
describe('first live Director response regression — no transport or render', () => {
  it('keeps the actual returned pool rejected instead of relabeling its invalid mechanisms', () => {
    expect(() => validateDirectionPool(fixture, context)).toThrow();
    const accepted: string[] = [],
      rejected: string[] = [];
    for (const d of fixture.directions) {
      try {
        validateCreativeDirection(d, context);
        accepted.push(d.id);
      } catch {
        rejected.push(d.id);
      }
    }
    expect(accepted).toEqual(['monthly_plan_howto', 'biweekly_plan_howto', 'paycheck_allocation']);
    expect(rejected).toHaveLength(9);
  });
  it('retains strict finance, mechanism and certification rules', () => {
    for (const id of [
      'daily_math_equation',
      'goal_number_breakdown',
      'progress_timeline',
      'weekly_checklist',
      'tracker_reference',
    ])
      expect(() =>
        validateCreativeDirection(
          fixture.directions.find((d) => d.id === id),
          context,
        ),
      ).toThrow();
  });
  it('accepts a compatible fixture pool without changing caps or permitted recipes', () => {
    expect(validateDirectionPool({ directions: goldenFallbackDirections() }, context)).toHaveLength(
      12,
    );
  });
  it('versions the fix and supplies exact certified tuples plus the same authoritative mechanism rules', () => {
    const c: CreativeDirectorContext = {
      articleIdentity: 'fixture',
      title: 'Save $5,000 in a year',
      angle: 'Savings habits',
      facts: context.facts,
      headings: [],
      platform: 'Pinterest',
      batch: {
        identity: 'fixture',
        hooks: { NUMBER: 3, CHALLENGE: 3 },
        archetypes: { STAT_GRID: 1 },
      },
      history: [],
      capabilities: {
        grammarVersion: 'layout-grammar@v4',
        archetypes: context.archetypes,
        patterns: Object.keys(DIRECTOR_PATTERN_HOOKS),
        photo: false,
        recipes,
      },
      performance: { sample: 'INSUFFICIENT_DATA', signals: [] },
    };
    const request = directorRequest(c);
    expect(request.promptVersion).toBe('creative-director@v3.2');
    expect(request.system).toContain(JSON.stringify(DIRECTOR_PATTERN_HOOKS));
    expect(JSON.parse(request.prompt).capabilities.recipes).toEqual(recipes);
    expect(request.system).toContain('NOT available capabilities');
    expect(approximateTokens(request.system + request.prompt)).toBeLessThan(3000);
    expect(fingerprint({ ...request, promptVersion: 'creative-director@v1' })).not.toBe(
      fingerprint(request),
    );
  });
  it('validates and diagnoses without a provider request', () => {
    const fetch = vi.fn(() => {
      throw new Error('live transport forbidden');
    });
    vi.stubGlobal('fetch', fetch);
    try {
      expect(() => validateDirectionPool(fixture, context)).toThrow();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
