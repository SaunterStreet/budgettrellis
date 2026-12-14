import { describe, expect, it, vi } from 'vitest';
import {
  buildFactSheet,
  CERTIFIED_RECIPE_IDS,
  recipeById,
  goldenFamily,
  GOLDEN_SEMANTIC_CONTRACTS,
  composeGoldenSpec,
  semanticSummary,
  validateCreativeSemanticReadiness,
  SEMANTIC_VERSION,
} from '@budgettrellis/creative-engine';
import fixture from '../../../creative-engine/src/fixtures/batch4-semantic.json';
import batch5 from './fixtures/batch5-director-v3.json';
import retry from './fixtures/batch5-director-v31.json';
import {
  validateCreativeDirection,
  factDictionary,
  DIRECTOR_VERSION,
  DIRECTOR_PATTERN_HOOKS,
  DIRECTOR_PATTERN_PROMISES,
  validateDirectorCandidatePool,
  DIRECTOR_VALIDATION_VERSION,
  CRITIC_VERSION,
} from './contracts';
import { goldenFallbackDirections } from './fixture-directions';
import { assignV4Recipes, validateDirectorProposal } from './planning';
import { renderV4Finalists } from './batch';
import {
  directorRequest,
  criticRequest,
  approximateTokens,
  type CreativeDirectorContext,
} from './prompts';
const article = { title: fixture.articleTitle, content: [] };
const facts = buildFactSheet({ title: article.title, blocks: [] })!;
const recipes = CERTIFIED_RECIPE_IDS.map(recipeById).map((r) => ({
  recipeId: r.id,
  archetype: r.archetype,
  hook: r.hook,
  density: r.density,
  headlineChars: r.capacity.headlineChars,
  semantics: GOLDEN_SEMANTIC_CONTRACTS[goldenFamily(r.id)!],
}));
const context = {
  facts: factDictionary(facts),
  archetypes: recipes.map((r) => r.archetype),
  photoAllowed: false,
  recipes,
};
describe('semantic planning before paid/render work', () => {
  it('preserves the failed live Batch5 pool: five is not a complete six', () => {
    const pool = validateDirectorCandidatePool(batch5, context);
    expect(pool.directions).toHaveLength(6);
    expect(pool.rejected.map((d) => d.id)).toEqual([
      'annual_goal_editorial',
      'monthly_ledger_breakdown',
      'weekly_cadence_question',
      'twice_monthly_reference',
      'daily_small_steps',
      'missed_period_recovery',
    ]);
    expect(pool.rejected.find((d) => d.id === 'daily_small_steps')?.reason).toContain(
      'INTENT_CADENCE_MISMATCH',
    );
    const plan = assignV4Recipes({ article, directions: pool.directions });
    expect(plan.complete).toBe(false);
    expect(plan.selected).toHaveLength(5);
    expect(plan.reasons.join(' ')).toContain('CLAIM_NOT_RENDERED');
    expect(() => validateDirectorProposal(batch5, context, article)).toThrow(
      'no complete diverse six-member plan',
    );
  });
  it('preserves v3.1 retry: semantic survivors cannot reuse the exact Batch4 identity', () => {
    const pool = validateDirectorCandidatePool(retry, context);
    expect(pool.directions).toHaveLength(8);
    expect(pool.rejected.map((d) => d.id)).toEqual([
      'weekly_small_wins',
      'twice_monthly_reference',
      'daily_target_breakdown',
      'missed_period_recovery',
    ]);
    expect(pool.rejected.find((d) => d.id === 'twice_monthly_reference')?.reason).toContain(
      'INTENT_CADENCE_MISMATCH',
    );
    const plan = assignV4Recipes({ article, directions: pool.directions });
    expect(plan.complete).toBe(true);
    const existingBatch4Hash = 'e6e0e275c6b3d22187e470db5e4fbe67770797cd08c2a92161053bcb62ba1ec6';
    expect(plan.candidateHashes).toContain(existingBatch4Hash);
    const fresh = assignV4Recipes({
      article,
      directions: pool.directions,
      forbiddenContentHashes: new Set([existingBatch4Hash]),
    });
    expect(fresh.complete).toBe(false);
    expect(fresh.selected).toHaveLength(5);
    expect(fresh.reasons.join(' ')).toContain('saving_actions_checklist: CLAIM_NOT_RENDERED');
    expect(fresh.reasons.join(' ')).toContain('monthly_ledger_breakdown: CLAIM_NOT_RENDERED');
    expect(fresh.selected.some((c) => c.direction.id === 'pay_cycle_decision')).toBe(false);
  });
  it('Director v3 requires a promise and rejects cadence-incompatible candidates', () => {
    const receipt = goldenFallbackDirections().find((d) =>
      d.preferredArchetypes.includes('RECEIPT_BREAKDOWN'),
    )!;
    expect(validateCreativeDirection(receipt, context)).toEqual(receipt);
    expect(() => validateCreativeDirection({ ...receipt, promise: undefined }, context)).toThrow(
      'typed semantic promise',
    );
    expect(() =>
      validateCreativeDirection(
        { ...receipt, promise: { ...receipt.promise, cadence: 'BIWEEKLY' } },
        context,
      ),
    ).toThrow('INTENT_CADENCE_MISMATCH');
    expect(() =>
      validateCreativeDirection(
        { ...receipt, promise: { ...receipt.promise, factIds: ['invented_balance'] } },
        context,
      ),
    ).toThrow('MISSING_REQUIRED_FACT');
  });
  it('pattern cannot masquerade as another semantic promise and reference is filtered before composition', () => {
    const d = goldenFallbackDirections()[0]!;
    expect(() =>
      validateCreativeDirection({ ...d, informationPattern: 'reference' }, context),
    ).toThrow('pattern contradicts promise');
    expect(() =>
      validateCreativeDirection(
        { ...d, informationPattern: 'reference', promise: { ...d.promise, kind: 'REFERENCE' } },
        context,
      ),
    ).toThrow('REFERENCE_TOO_THIN');
  });
  it('composer filters old captured mismatch without paying/rendering or silently changing copy', () => {
    const bad = fixture.creatives[1]!.direction;
    const plan = assignV4Recipes({ article, directions: [bad] as never, count: 1 });
    expect(plan.complete).toBe(false);
    expect(plan.reasons.join(' ')).toContain('INTENT_CADENCE_MISMATCH');
  });
  it('post-compose/pre-render gate prevents a bypassed assignment reaching Chromium', async () => {
    const row = fixture.creatives[1]!;
    const render = vi.fn();
    const out = await renderV4Finalists(
      [{ id: 'bad', spec: row.spec, direction: row.direction }] as never,
      render,
      CERTIFIED_RECIPE_IDS,
      undefined,
      [],
      facts,
    );
    expect(render).not.toHaveBeenCalled();
    expect(out.complete).toBe(false);
    expect(out.attempts[0]?.reasons.join(' ')).toContain('INTENT_CADENCE_MISMATCH');
  });
  it('deterministic fallback retains a complete diverse six under the new authority', () => {
    const directions = goldenFallbackDirections();
    for (const d of directions) validateCreativeDirection(d, context);
    const plan = assignV4Recipes({ article, directions });
    expect(plan.complete).toBe(true);
    expect(plan.qa.passed).toBe(true);
    for (const c of plan.selected)
      expect(validateCreativeSemanticReadiness(c.spec, facts, c.direction).status).toBe('PASS');
  });
  it('versions identities and keeps measured Director/Critic contexts compact', () => {
    expect(DIRECTOR_VERSION).toBe('creative-director@v3.2');
    expect(CRITIC_VERSION).toBe('visual-critic@v3');
    expect(DIRECTOR_VALIDATION_VERSION).toContain('semantic');
    const c: CreativeDirectorContext = {
      articleIdentity: 'article',
      validationVersion: DIRECTOR_VALIDATION_VERSION + SEMANTIC_VERSION,
      title: article.title,
      angle: 'Choose the transfer cadence that fits your pay cycle.',
      facts: context.facts,
      headings: ['Monthly', 'Biweekly', 'Weekly'],
      platform: 'Pinterest',
      batch: {
        identity: 'batch4',
        hooks: { NUMBER: 3, CHALLENGE: 3 },
        archetypes: { HERO_CARD_ROW: 2 },
      },
      history: [],
      performance: { sample: 'INSUFFICIENT_DATA', signals: [] },
      capabilities: {
        grammarVersion: 'layout-grammar@v4',
        archetypes: context.archetypes,
        patterns: ['sequence', 'reference'],
        photo: false,
        recipes,
      },
    };
    const d = directorRequest(c);
    expect(approximateTokens(d.system + d.prompt)).toBeLessThanOrEqual(3000);
    expect(d.system).toContain('Patterns: ' + Object.keys(DIRECTOR_PATTERN_HOOKS).join(', ') + '.');
    expect(d.system).toContain(JSON.stringify(DIRECTOR_PATTERN_PROMISES));
    expect(d.system).toContain('Use editorial for EDITORIAL and breakdown for BREAKDOWN');
    const example = JSON.parse(d.system!.split('Return JSON ')[1]!.split('. Allowed hooks:')[0]!);
    expect(() => validateCreativeDirection(example.directions[0], context)).not.toThrow();
    const spec = composeGoldenSpec({ family: 'STEP_SEQUENCE', facts })!;
    const sem = validateCreativeSemanticReadiness(spec, facts);
    const critic = criticRequest({
      intent: {
        creativeIntent: 'Explain the monthly transfer routine',
        hookType: 'HOW_TO',
        supportingFactIds: ['monthly_target'],
      },
      facts: context.facts,
      recipeId: spec.templateKey,
      hardQa: { math: true, render: true, distinct: true },
      semantics: semanticSummary(sem),
    });
    expect(approximateTokens(critic.system + critic.prompt)).toBeLessThanOrEqual(1500);
    expect(critic.prompt).not.toContain('base64');
    expect(critic.prompt).toContain(SEMANTIC_VERSION);
  });
});
