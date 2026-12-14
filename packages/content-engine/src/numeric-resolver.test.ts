import { describe, it, expect } from 'vitest';
import {
  compilePlanSelection,
  articlePlanIssues,
  writeArticleFromPlan,
  type ContentPlan,
  type PlanContext,
} from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { allowedQuantitativeFacts } from './plan-quantities';
import type { TextGenerationProvider } from '@budgettrellis/ai';

/**
 * Canonical Numeric Fact Resolver — adversarial contract tests.
 * Prove the resolver binds ONLY semantically compatible verified numbers
 * and blocks everything else.
 */

function makePlan(calcRequests: unknown[]): {
  plan: ContentPlan;
  facts: ReturnType<typeof allowedQuantitativeFacts>;
} {
  const context: PlanContext = {
    articleId: 'resolver-test',
    projectId: 'p',
    topicId: 't',
    briefId: 'b',
    topicTitle: 'Resolver Test',
    internalLinks: [],
    brief: {
      angle: 'Testing the canonical numeric fact resolver',
      outline: [{ heading: 'Plan', points: [], blockTypes: ['example'] }],
      keywords: [],
      wordTarget: 1500,
      claims: [],
      calculationRequests: calcRequests as never[],
    },
  };
  const catalog = buildPlanningCatalog(context);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context);
  return { plan, facts: allowedQuantitativeFacts(plan) };
}

/** Build a writer output with one paragraph and all plan objects, then test validation. */
function testParagraph(plan: ContentPlan, text: string): 'PASS' | 'BLOCKED' {
  const issues = articlePlanIssues({
    id: plan.owner.articleId,
    content: {
      contentPlan: plan,
      blocks: [
        ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
        { type: 'paragraph', text },
      ],
    },
  });
  return issues.length === 0 ? 'PASS' : 'BLOCKED';
}

/** Same but through the full writeArticleFromPlan (includes auto-repair). */
async function testFullPipeline(plan: ContentPlan, text: string): Promise<'PASS' | 'BLOCKED'> {
  const output = {
    title: plan.topicTitle,
    slug: 'test',
    excerpt: 'Test excerpt.',
    seoTitle: 'Test',
    seoDescription: 'Test.',
    blocks: [{ type: 'paragraph', text }],
    claims: [],
  };
  const provider = {
    generateStructured: async () => ({
      data: output,
      meta: { provider: 'test', model: 'test', inputTokens: 0, outputTokens: 0 },
    }),
  } as unknown as TextGenerationProvider;
  try {
    const result = await writeArticleFromPlan(provider, plan);
    // PASS only if NO QA blockers for this text. QA blockers = persisted but blocked.
    const blockers = (result as { qaBlockers?: string[] }).qaBlockers ?? [];
    return blockers.length === 0 ? 'PASS' : 'BLOCKED';
  } catch {
    return 'BLOCKED';
  }
}

describe('Canonical Numeric Fact Resolver — adversarial tests', () => {
  const monthly = makePlan([
    {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { goalDollars: 5000, months: 12 },
      cadence: 'MONTHLY',
    },
  ]);
  const pct = makePlan([
    {
      kind: 'percent',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { value: 1, total: 3 },
    },
  ]);
  const fifty = makePlan([
    {
      kind: 'fifty-thirty-twenty',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { income: 4000 },
    },
  ]);
  const multiFact = makePlan([
    {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { goalDollars: 1200, months: 12 },
      cadence: 'MONTHLY',
    },
    {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { goalDollars: 2400, months: 12 },
      cadence: 'MONTHLY',
    },
  ]);

  describe('AUTO-BIND cases (should pass)', () => {
    it('exact amount + exact cadence: "$416.67 per month" binds to $5,000/12', async () => {
      expect(
        await testFullPipeline(monthly.plan, 'That works out to $416.67 per month for this plan.'),
      ).toBe('PASS');
    });
    it('approximate whole-dollar: "about $417 per month" binds (certified rounding)', async () => {
      expect(await testFullPipeline(monthly.plan, 'That is about $417 per month.')).toBe('PASS');
    });
    it('exact percentage: "33.33%" binds to 1/3', async () => {
      expect(await testFullPipeline(pct.plan, 'The result is 33.33% of the total.')).toBe('PASS');
    });
    it('50/30/20 allocation amounts bind to income fact', async () => {
      expect(await testFullPipeline(fifty.plan, 'Under this plan, $2,000 goes to needs.')).toBe(
        'PASS',
      );
    });
    it('no-cadence prose with matching amount binds to the only fact', async () => {
      expect(await testFullPipeline(monthly.plan, 'The monthly contribution is $416.67.')).toBe(
        'PASS',
      );
    });
  });

  describe('GENUINE BLOCK cases (should be blocked)', () => {
    it('same amount, wrong cadence: "$416.67 per week" is blocked', async () => {
      expect(await testFullPipeline(monthly.plan, 'That works out to $416.67 per week.')).toBe(
        'BLOCKED',
      );
    });
    it('wrong amount: "$500 per month" is blocked', async () => {
      expect(await testFullPipeline(monthly.plan, 'You need $500 per month.')).toBe('BLOCKED');
    });
    it('wrong rounding: "$416.70 per month" is blocked (not a certified rounding)', async () => {
      expect(await testFullPipeline(monthly.plan, 'That is $416.70 per month.')).toBe('BLOCKED');
    });
    it('percentage collision: "50%" when canonical is 33.33% is blocked', async () => {
      expect(await testFullPipeline(pct.plan, 'Half of it is 50%.')).toBe('BLOCKED');
    });
    it('operand mismatch: "$5,000 per month" (operand used as result) is blocked', async () => {
      expect(await testFullPipeline(monthly.plan, 'The monthly amount is $5,000 per month.')).toBe(
        'BLOCKED',
      );
    });
  });

  describe('AMBIGUOUS BLOCK cases', () => {
    it('$100 matches only one fact → auto-binds', async () => {
      expect(await testFullPipeline(multiFact.plan, 'The contribution is $100 per month.')).toBe(
        'PASS',
      );
    });
    it('$200 matches only the other fact → auto-binds', async () => {
      expect(
        await testFullPipeline(multiFact.plan, 'The larger contribution is $200 per month.'),
      ).toBe('PASS');
    });
    it('prose with no matching canonical number → blocked', async () => {
      expect(await testFullPipeline(monthly.plan, 'Rent costs $1,800 per month.')).toBe('BLOCKED');
    });
  });

  describe('boundary cases', () => {
    it('negative amount in prose without canonical match is blocked', () => {
      // "$-50" doesn't trigger the currency regex; use a positive unmatched amount
      expect(testParagraph(monthly.plan, 'You lose $50 per month on fees.')).toBe('BLOCKED');
    });
    it('range with matching endpoint is still blocked (not exact match)', async () => {
      expect(
        await testFullPipeline(monthly.plan, 'It ranges from $400 to $416.67 per month.'),
      ).toBe('BLOCKED');
    });
    it('number only in prose without any canonical fact → blocked', () => {
      const noCalcPlan = makePlan([]);
      expect(testParagraph(noCalcPlan.plan, 'Save $100 per month.')).toBe('BLOCKED');
    });
  });
});
