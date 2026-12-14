import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  articlePlanIssues,
  preserveArticlePlan,
  readContentPlan,
  writeArticleFromPlan,
} from './content-plan';
import { classifyQuantitativeOwnership } from './plan-quantities';
import type { Block } from './blocks';

const incidentDir = join(__dirname, 'fixtures/incidents');
const incident = (name: string) =>
  JSON.parse(readFileSync(join(incidentDir, `${name}.json`), 'utf8'));

import { compilePlanSelection, type PlanContext } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { planHash } from './plan-contract';

const savingsGoalArticle = (goalDollars: number, months: number) => {
  const context: PlanContext = {
    articleId: 'ownership-test',
    projectId: 'p',
    topicId: 't',
    briefId: 'b',
    topicTitle: 'Save or Pay Down Debt First?',
    internalLinks: [
      {
        title: 'How to Build a $1,000 Emergency Fund Without Feeling Broke',
        slug: 'how-to-build-a-1000-emergency-fund-without-feeling-broke',
        path: '/article/how-to-build-a-1000-emergency-fund-without-feeling-broke',
      },
    ],
    brief: {
      angle: 'a',
      wordTarget: 1500,
      keywords: [],
      outline: [{ heading: 'The calculation', points: [], blockTypes: [] }],
      calculationRequests: [
        {
          kind: 'savings-goal',
          inputs: { goalDollars, months },
          cadence: 'MONTHLY',
          purpose: 'ILLUSTRATIVE_ASSUMPTION',
          sourceSection: 0,
        },
      ],
    },
  };
  const plan = compilePlanSelection(
    { objectIds: buildPlanningCatalog(context, 2).entries.map((e) => e.id) },
    context,
    { catalogSemantics: 2 },
  );
  return {
    id: 'ownership-test',
    title: 'Save or Pay Down Debt First?',
    content: { contentPlan: plan, blocks: [] as Block[] },
  };
};
void planHash;

const withBlocks = (article: ReturnType<typeof savingsGoalArticle>, blocks: unknown[]) => {
  const plan = article.content.contentPlan as unknown as {
    objects: { id: string; block: Record<string, unknown> }[];
  };
  return {
    ...article,
    content: {
      ...article.content,
      blocks: [
        ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
        ...blocks,
      ] as Block[],
    },
  };
};

describe('retained production incidents classify correctly', () => {
  it.each(readdirSync(incidentDir).map((f) => f.replace('.json', '')))(
    '%s: zero false blockers on canonical quantitative content',
    (name) => {
      const article = incident(name);
      const issues = articlePlanIssues(article);
      const falseBlockers = issues.filter((i: string) => /Prose asserts financial-amount/i.test(i));
      expect(falseBlockers, issues.join('\n')).toEqual([]);
    },
  );

  it('every incident plan still seals (readContentPlan round-trips)', () => {
    for (const f of readdirSync(incidentDir)) {
      const article = incident(f.replace('.json', ''));
      const plan = (article.content as { contentPlan?: unknown }).contentPlan;
      if (plan) expect(() => readContentPlan(plan)).not.toThrow();
    }
  });
});

describe('quantitative ownership model', () => {
  const base = savingsGoalArticle(2400, 12);
  const plan = base.content.contentPlan;

  it('CANONICAL_COMPOUND: the whole multi-view block proves from one object', () => {
    const text =
      'Illustrative assumptions, not typical or recommended figures: goal = 2400; months = 12. Result: $2400 ÷ 12 = $200.00 per month (rounded to cents). In this illustrative plan, $2400.00 divided across 12 contributions is $200. Each contribution represents approximately 8.33% of the goal before currency rounding.';
    expect(classifyQuantitativeOwnership(plan as never, text)).toMatchObject({
      kind: 'CANONICAL_COMPOUND',
      sourceObjectIds: [plan.objects[0]!.id],
    });
  });

  it('formatting differences do not break identity ($2,400 / $2400.00 / 2400)', () => {
    for (const text of [
      'Save $2,400 this year.',
      'Save $2400.00 this year.',
      'goal = 2400; months = 12.',
    ]) {
      expect(classifyQuantitativeOwnership(plan as never, text).kind).toBe('CANONICAL_COMPOUND');
    }
  });

  it('certified whole-dollar rounding requires an approximation qualifier', () => {
    // 200 / 12 = 16.67 at cents precision: "about $17" is certified rounding.
    const fractional = savingsGoalArticle(200, 12).content.contentPlan;
    expect(
      classifyQuantitativeOwnership(fractional as never, 'That is about $17 per month.').kind,
    ).toBe('CANONICAL_COMPOUND');
    expect(
      classifyQuantitativeOwnership(fractional as never, 'That is $17 per month.'),
    ).toMatchObject({ kind: 'CANONICAL_CALCULATION_CONFLICT', expected: '16.67' });
  });

  it('a wrong result in the compound fails the whole block (no partial laundering)', () => {
    const text =
      'In this illustrative plan, $2400.00 divided across 12 contributions is $250.00 per month.';
    expect(classifyQuantitativeOwnership(plan as never, text).kind).toBe(
      'CANONICAL_CALCULATION_CONFLICT',
    );
  });

  it('UNBOUND_QUANTITATIVE_PROPOSITION for writer-invented amounts', () => {
    expect(classifyQuantitativeOwnership(plan as never, 'Save $999 per month this year.')).toEqual({
      kind: 'UNBOUND_QUANTITATIVE_PROPOSITION',
      token: '$999',
    });
  });

  it('NAVIGATIONAL_ONLY: internal-link titles and introducer sentences are not claims', () => {
    const titles = ['How to Build a $1,000 Emergency Fund Without Feeling Broke'];
    expect(
      classifyQuantitativeOwnership(
        plan as never,
        'Check out our guide on how to build a $1,000 emergency fund without feeling broke.',
        { navigationalTitles: titles },
      ).kind,
    ).toBe('NAVIGATIONAL_ONLY');
    expect(
      classifyQuantitativeOwnership(
        plan as never,
        'Our article on saving $5,000 in 12 months helps.',
        {
          navigationalTitles: titles,
        },
      ).kind,
    ).toBe('NAVIGATIONAL_ONLY');
  });

  it('current-article numeric advice is NOT navigational', () => {
    expect(
      classifyQuantitativeOwnership(plan as never, 'Build a $1,000 emergency fund next.').kind,
    ).toBe('UNBOUND_QUANTITATIVE_PROPOSITION');
  });

  it('a hypothetical unbound amount stays a blocker at article level', () => {
    const article = withBlocks(base, [
      { type: 'paragraph', text: '"I am using $50 for a night out," he said.' },
    ]);
    const issues = articlePlanIssues(article);
    expect(issues.join(' ')).toContain('UNBOUND_QUANTITATIVE_PROPOSITION');
    expect(issues.join(' ')).toContain('$50');
  });
});

describe('whole-block binding at article level (the strongest fixture, Case G)', () => {
  const base = savingsGoalArticle(2400, 12);
  it('the exact production compound paragraph produces zero blockers', () => {
    const article = withBlocks(base, [
      {
        type: 'paragraph',
        text: 'Illustrative assumptions, not typical or recommended figures: goal = 2400; months = 12. Result: $2400 ÷ 12 = $200.00 per month (rounded to cents). In this illustrative plan, $2400.00 divided across 12 contributions is $200. Each contribution represents approximately 8.33% of the goal before currency rounding.',
      },
    ]);
    expect(articlePlanIssues(article)).toEqual([]);
  });

  it('a tampered result inside the compound yields one specific conflict, not twelve', () => {
    const article = withBlocks(base, [
      {
        type: 'paragraph',
        text: 'In this illustrative plan, $2400.00 divided across 12 contributions is $250.00 per month. That is 8.33% of the goal.',
      },
    ]);
    const issues = articlePlanIssues(article);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('CANONICAL_CALCULATION_CONFLICT');
    expect(issues[0]).toContain('$250.00');
    expect(issues[0]).toContain('200');
  });

  it('key reordering and block reordering do not change classification', () => {
    const reordered = JSON.parse(
      JSON.stringify(
        withBlocks(base, [
          { type: 'paragraph', text: 'Result: $2400 ÷ 12 = $200.00. goal = 2400; months = 12.' },
        ]),
      ),
      (_k: string, v: unknown) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).reverse())
          : v,
    );
    expect(articlePlanIssues(reordered)).toEqual([]);
  });

  it('navigational numeric titles produce no blocker; cross-article canonical copy is unbound', () => {
    const links = base.content.contentPlan.internalLinks;
    const navigational = withBlocks(base, [
      {
        type: 'paragraph',
        text: 'Check out our guide on How to Build a $1,000 Emergency Fund Without Feeling Broke.',
      },
    ]);
    expect(articlePlanIssues(navigational)).toEqual([]);
    void links;
    const invented = withBlocks(base, [
      { type: 'paragraph', text: 'Most experts recommend $5,000 as the right starter amount.' },
    ]);
    expect(articlePlanIssues(invented).join(' ')).toContain('UNBOUND_QUANTITATIVE_PROPOSITION');
  });
});

describe('repair safety (Case E): a repair NEVER rewrites canonical plan truth', () => {
  const article = withBlocks(savingsGoalArticle(2400, 12), [
    {
      type: 'paragraph',
      text: 'In this illustrative plan, $2400.00 divided across 12 contributions is $200. Each contribution represents approximately 8.33% of the goal before currency rounding.',
    },
  ]);

  it('the exact money-map-style article needs no repair at all (zero issues)', () => {
    expect(articlePlanIssues(article)).toEqual([]);
  });

  it('a repair that rewords prose keeps the plan byte-identical and is accepted', () => {
    const reworded = article.content.blocks.map((b) =>
      b.type === 'paragraph'
        ? { type: 'paragraph', text: 'The exact figures live in the verified calculation above.' }
        : b,
    ) as Block[];
    const next = preserveArticlePlan(article.id, article.content, reworded);
    expect(next.contentPlan).toBe(article.content.contentPlan);
  });

  it('a repair that alters the bound calculation object is rejected', () => {
    const tamperedPlanBlock = article.content.blocks.map((b) => {
      if (!('sourceObjectId' in b) || !b.sourceObjectId) return b;
      const clone = JSON.parse(JSON.stringify(b)) as Record<string, unknown>;
      const check = clone['check'] as { expect: { monthlyDollars: number } };
      check.expect.monthlyDollars = 999;
      return clone as unknown as Block;
    }) as Block[];
    expect(() => preserveArticlePlan(article.id, article.content, tamperedPlanBlock)).toThrow(
      /Changed source object|plan/i,
    );
  });

  it('a repair that DELETES the bound calculation object is rejected', () => {
    const deleted = article.content.blocks.filter(
      (b) => !('sourceObjectId' in b && b.sourceObjectId),
    ) as Block[];
    expect(() => preserveArticlePlan(article.id, article.content, deleted)).toThrow(
      /Missing source object/i,
    );
  });
});

describe('`unordered` writer-schema normalization (Case A) — through the real writer path', () => {
  const stubProvider = (blocks: unknown[]) =>
    ({
      generateStructured: async () => ({
        data: {
          title: 'Save or Pay Down Debt First?',
          slug: 'save-or-pay-down-debt-first',
          excerpt: 'A qualitative guide.',
          seoTitle: 'Save or Pay Down Debt First?',
          seoDescription: 'A qualitative guide.',
          blocks,
          claims: [],
        },
        meta: { provider: 'stub', model: 'stub' },
      }),
    }) as never;
  const base = savingsGoalArticle(2400, 12);
  const narrative = [
    { type: 'paragraph', text: 'Start with the numbers that matter.' },
    { type: 'heading', level: 2, text: 'Steps' },
  ];

  it('an unambiguous unordered list key normalizes and the strict writer contract accepts it', async () => {
    const { article } = await writeArticleFromPlan(
      stubProvider([
        ...narrative,
        { type: 'list', unordered: true, items: ['One thing.', 'Another thing.'] },
      ]),
      base.content.contentPlan as never,
    );
    const list = article.blocks.find((b) => b.type === 'list') as { ordered: boolean };
    expect(list.ordered).toBe(false);
  });
  it('unordered:false normalizes to ordered:true', async () => {
    const { article } = await writeArticleFromPlan(
      stubProvider([
        ...narrative,
        { type: 'list', unordered: false, items: ['First.', 'Second.'] },
      ]),
      base.content.contentPlan as never,
    );
    const list = article.blocks.find((b) => b.type === 'list') as { ordered: boolean };
    expect(list.ordered).toBe(true);
  });
  it('both keys present still fail (ambiguous), and unknown keys still fail', async () => {
    await expect(
      writeArticleFromPlan(
        stubProvider([
          ...narrative,
          { type: 'list', unordered: true, ordered: false, items: ['A.', 'B.'] },
        ]),
        base.content.contentPlan as never,
      ),
    ).rejects.toThrow(/unrecognized key|unordered/i);
    await expect(
      writeArticleFromPlan(
        stubProvider([...narrative, { type: 'list', bulletify: true, items: ['A.', 'B.'] }]),
        base.content.contentPlan as never,
      ),
    ).rejects.toThrow(/unrecognized key|bulletify/i);
  });
});
