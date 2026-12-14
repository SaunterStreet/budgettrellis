import { describe, it, expect, vi } from 'vitest';
import fixture from '../fixtures/batch3-rework.json';
import { assignV4Recipes } from './planning';
import { deterministicDirections } from './fixture-directions';
import { renderV4Finalists } from './batch';
import {
  PlaywrightRenderer,
  renderRecipe,
  recipeById,
  RECIPE_CANDIDATES,
  evaluateCurrentBatch,
  validateCreativeMath,
  specTexts,
  buildFactSheet,
} from '@budgettrellis/creative-engine';
import { summarizeCreativePerformance } from './performance';
import { factDictionary, validateDirectionPool } from './contracts';
const registry = RECIPE_CANDIDATES.map((r) => r.id);
describe('V4 offline pipeline, actual constraints and Chromium', () => {
  it('validates the deterministic direction fixture against canonical facts', () => {
    expect(
      validateDirectionPool(
        { directions: deterministicDirections() },
        {
          facts: factDictionary(buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })),
          archetypes: [...new Set(RECIPE_CANDIDATES.map((r) => r.archetype))],
          photoAllowed: false,
        },
      ),
    ).toHaveLength(12);
  });
  it('does not claim an unfillable quota is complete', () => {
    const p = assignV4Recipes({
      article: fixture.article,
      directions: deterministicDirections(),
      recipes: registry.filter((id) => id.includes('number')),
    });
    expect(p.complete).toBe(false);
    expect(p.reasons).toContain('BATCH_INCOMPLETE');
  });
  it('renders six with real math/SEM/STRUCT/VIS and bounded alternate attempts', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      const p = assignV4Recipes({
        article: fixture.article,
        directions: deterministicDirections(),
        recipes: registry,
      });
      expect(p.complete).toBe(true);
      const facts = buildFactSheet({ title: fixture.article.title, blocks: [] });
      for (const c of p.selected)
        expect(validateCreativeMath(specTexts(c.spec), facts!).status).toBe('PASS');
      let calls = 0;
      const r = await renderV4Finalists(
        p.selected,
        async (s) => {
          calls++;
          return renderer.renderWithQA(renderRecipe(recipeById(s.templateKey), s), {
            failOnQa: false,
          });
        },
        registry,
      );
      expect(r.accepted).toHaveLength(6);
      expect(r.complete).toBe(true);
      expect(r.qa.passed).toBe(true);
      expect(calls).toBeLessThanOrEqual(24);
      expect(evaluateCurrentBatch(r.accepted).passed).toBe(true);
      const review = await renderer.reviewImage(r.accepted[0]!.png);
      expect(review.length).toBeLessThan(1_000_000);
      expect(review.subarray(0, 2).toString('hex')).toBe('ffd8');
    } finally {
      await renderer.close();
    }
  }, 30000);
  it('refuses repeated perceptual clones rather than accepting five or six bad rows', async () => {
    const p = assignV4Recipes({
      article: fixture.article,
      directions: deterministicDirections(),
      recipes: registry,
    });
    const render = vi.fn(async () => ({
      png: Buffer.from('fixture'),
      qa: {
        passed: true,
        issues: [],
        metrics: {} as never,
        perceptual: {
          dHash: 'aaaaaaaaaaaaaaaa',
          layoutFingerprint: {
            grid: '0',
            textAreaRatio: 0.2,
            imageAreaRatio: 0,
            occupancyRatio: 0.2,
          },
        },
      },
    }));
    const r = await renderV4Finalists(p.selected, render, registry);
    expect(r.complete).toBe(false);
    expect(r.accepted).toHaveLength(1);
    expect(render.mock.calls.length).toBeLessThanOrEqual(24);
  });
  it('does not learn winners from small or single-pin samples', () => {
    const row = {
      pinId: 'one',
      impressions: 99,
      saves: 80,
      outboundClicks: 50,
      hook: 'NUMBER',
      recipe: 'r',
      archetype: 'HERO_NUMBER',
      board: 'Savings',
      critic: 'STRONG',
    };
    expect(summarizeCreativePerformance([row]).sample).toBe('INSUFFICIENT_DATA');
    expect(summarizeCreativePerformance([{ ...row, impressions: 1000 }]).sample).toBe(
      'INSUFFICIENT_DATA',
    );
    expect(
      summarizeCreativePerformance([
        { ...row, impressions: 300 },
        { ...row, pinId: 'two', impressions: 300 },
      ]).sample,
    ).toBe('SUFFICIENT');
  });
});
