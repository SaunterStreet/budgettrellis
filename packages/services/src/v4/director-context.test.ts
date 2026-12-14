import { describe, expect, it, vi } from 'vitest';
import { CERTIFIED_RECIPE_IDS, DIRECTOR_RECIPE_IDS } from '@budgettrellis/creative-engine';
import { DIRECTOR_PATTERN_HOOKS, DIRECTOR_PATTERN_PROMISES } from './contracts';
import { v4ShadowContext, recentCreativeContext } from './planning';
import captured from './fixtures/batch5-director-v31.json';
import finalPool from './fixtures/final-director-first.json';
import { validateDirectorCandidatePool } from './contracts';
import { assignV4Recipes } from './planning';
import { validateCreativeDirection } from './contracts';
import { directorRequest } from './prompts';
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    article: {
      findUniqueOrThrow: async () => ({
        id: 'article',
        projectId: 'project',
        title: 'How to save $5,000 in a year',
        excerpt: 'A practical savings plan.',
        content: [],
      }),
    },
    creative: { findMany: async () => [] },
  }),
}));
vi.mock('../creative-v3', async (original) => ({
  ...(await original<object>()),
  noveltyUsage: async () => ({ archetypes: new Map() }),
}));
vi.mock('./performance', () => ({
  creativePerformanceSummary: async () => ({ sample: 'INSUFFICIENT_DATA', signals: [] }),
}));
describe('production Director context contract', () => {
  it('separates actual canonical facts from inputs and rounded derived totals before composition', async () => {
    const c = await v4ShadowContext('article');
    const receipt = c.capabilities.recipes!.find((r) => r.recipeId.endsWith('receipt_breakdown'))!;
    expect(receipt.semantics!.requiredFacts).toContain('annual_goal');
    expect(receipt.visible!.canonicalFacts).toEqual(['monthly_target']);
    expect(receipt.visible!.derived).toEqual([{ role: 'TOTAL', value: 5000.04 }]);
    const checklist = c.capabilities.recipes!.find((r) =>
      r.recipeId.endsWith('checklist_utility'),
    )!;
    expect(checklist.visible!.canonicalFacts).toEqual([]);
    const validation = {
      facts: c.facts,
      archetypes: c.capabilities.archetypes,
      photoAllowed: false,
      recipes: c.capabilities.recipes,
    };
    for (const id of ['saving_actions_checklist', 'monthly_ledger_breakdown']) {
      expect(() =>
        validateCreativeDirection(
          captured.directions.find((d) => d.id === id),
          validation,
        ),
      ).toThrow('CLAIM_NOT_RENDERED');
    }
    const input = captured.directions.find((d) => d.id === 'monthly_ledger_breakdown')!;
    const honest = { ...input, promise: { ...input.promise, factIds: ['monthly_target'] } };
    expect(() => validateCreativeDirection(honest, validation)).not.toThrow();
    expect(input.promise.factIds).toContain('annual_goal');
  });
  it('bounds recent copy context without disclosing unrelated row data', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({
      templateKey: 'recipe',
      headline: `headline ${i}`,
      cta: 'Read the plan',
      private: 'not context',
    }));
    const recent = recentCreativeContext(rows);
    expect(recent).toHaveLength(6);
    expect(recent[0]!.headline).toBe('headline 99');
    expect(recent.at(-1)!.headline).toBe('headline 94');
    expect(JSON.stringify(recent)).not.toContain('private');
  });
  it('keeps the final live pool honest: rejects unrendered promises and assigns a complete six', async () => {
    const c = await v4ShadowContext('article');
    const pool = validateDirectorCandidatePool(finalPool, {
      facts: c.facts,
      archetypes: c.capabilities.archetypes,
      photoAllowed: false,
      recipes: c.capabilities.recipes,
    });
    expect(pool.rejected.find((d) => d.id === 'monthly_ledger_rows')?.reason).toContain(
      'CLAIM_NOT_RENDERED',
    );
    const plan = assignV4Recipes({
      article: { title: c.title, content: [] },
      directions: pool.directions,
    });
    expect(plan.complete).toBe(true);
    expect(plan.qa.passed).toBe(true);
    expect(plan.selected).toHaveLength(6);
    expect(plan.selected.some((c) => c.direction.id === 'monthly_ledger_rows')).toBe(false);
  });
  it('shares every pattern with the validator and supplies only certified recipe semantics', async () => {
    const context = await v4ShadowContext('article');
    expect(context.capabilities.patterns).toEqual(Object.keys(DIRECTOR_PATTERN_HOOKS));
    expect(context.capabilities.patterns).toEqual(
      expect.arrayContaining(['editorial', 'breakdown']),
    );
    expect(context.capabilities.recipes?.map((r) => r.recipeId)).toEqual(DIRECTOR_RECIPE_IDS);
    expect(DIRECTOR_RECIPE_IDS.every((id) => CERTIFIED_RECIPE_IDS.includes(id))).toBe(true);
    expect(context.capabilities.recipes?.every((r) => r.semantics)).toBe(true);
    expect(context.capabilities.photo).toBe(false);
    const request = directorRequest(context);
    expect(request.system).toContain(JSON.stringify(DIRECTOR_PATTERN_PROMISES));
    expect(JSON.parse(request.prompt).capabilities.patterns).toEqual(context.capabilities.patterns);
  });
});
