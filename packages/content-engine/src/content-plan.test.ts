import { describe, expect, it, vi } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import {
  articlePlanIssues,
  verifyContentPlan,
  writeArticleFromPlan,
  preserveArticlePlan,
  planHash,
  generateContentPlan,
  readContentPlan,
} from './content-plan';
import { MockTextProvider } from '@budgettrellis/ai';
import { registerMockBuilders } from './mock-builders';
import { planFixture, incidentSource } from './fixtures/content-plan-test-helpers';

const meta = {
  provider: 'mock',
  model: 'test',
  promptVersion: 'test',
  timestamp: 'now',
  inputTokens: 100,
  outputTokens: 200,
};

describe('authoritative content plans', () => {
  it('keeps identities through narrative rewrites, repair, key order and block movement', () => {
    const { article, plan } = planFixture(incidentSource);
    const rewritten = structuredClone(article);
    rewritten.content.blocks.reverse();
    rewritten.content.blocks.push({
      type: 'paragraph',
      text: 'A different explanation of the same plan.',
    });
    const example = rewritten.content.blocks.find((b) => b.type === 'example');
    if (example?.type === 'example')
      example.body = 'An alternative explanation; the checked calculation stays authoritative.';
    expect(articlePlanIssues(rewritten)).toEqual([]);
    expect(
      preserveArticlePlan(article.id, article.content, rewritten.content.blocks).contentPlan,
    ).toEqual(plan);
    const reorder = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(reorder)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v)
                .reverse()
                .map(([k, v]) => [k, reorder(v)]),
            )
          : v;
    expect(planHash(reorder(plan))).toBe(planHash(plan));
    expect(articlePlanIssues(reorder(article) as typeof article)).toEqual([]);
  });
  it('fails closed for missing, changed, duplicated and cross-article bindings', () => {
    const { article } = planFixture(incidentSource);
    for (const mutation of [
      (a: typeof article) => {
        a.id = 'another';
      },
      (a: typeof article) => {
        a.content.blocks.pop();
      },
      (a: typeof article) => {
        a.content.blocks.push(a.content.blocks[0]!);
      },
      (a: typeof article) => {
        a.content.blocks[0]!.sourceObjectId = 'unknown';
      },
      (a: typeof article) => {
        const b = a.content.blocks.find((b) => b.type === 'example');
        if (b?.type === 'example') b.check!.inputs.goalDollars = 9999;
      },
      (a: typeof article) => {
        const b = a.content.blocks.find((b) => b.type === 'example');
        if (b?.type === 'example') b.result = 'Wrong result';
      },
    ]) {
      const a = structuredClone(article);
      mutation(a);
      expect(articlePlanIssues(a).length).toBeGreaterThan(0);
    }
  });
  it('rejects wrong math, unknown source evidence, unsupported claims and invented links', () => {
    const { context, proposal } = planFixture(incidentSource);
    const p = structuredClone(proposal);
    const b = p.objects.find((o) => o.block.type === 'example')!.block;
    if (b.type === 'example') b.check!.expect.monthlyDollars = 999;
    expect(() => verifyContentPlan(p, context)).toThrow('calculation');
    expect(() =>
      verifyContentPlan(
        {
          ...proposal,
          claims: [{ claimType: 'SOURCE_REQUIRED_FACT', claim: 'Guaranteed market returns' }],
        },
        context,
      ),
    ).toThrow('evidence');
    expect(() =>
      verifyContentPlan(
        { ...proposal, claims: [{ claimType: 'CALCULATED_FACT', claim: 'A fake verified claim' }] },
        context,
      ),
    ).toThrow('evidence');
    expect(() =>
      verifyContentPlan(
        {
          objects: [
            {
              name: 'Fake',
              sourceSections: [0],
              block: { type: 'paragraph', text: 'Invented empirical information' },
            },
          ],
          claims: [],
        },
        context,
      ),
    ).toThrow('absent');
    expect(() =>
      verifyContentPlan(
        {
          ...proposal,
          objects: [
            {
              name: 'Link',
              sourceSections: [0],
              block: { type: 'paragraph', text: '[made up](/article/missing)' },
            },
          ],
        },
        context,
      ),
    ).toThrow();
  });
  it('writes once using references; unknown money and changed cadence fail terminally', async () => {
    const { plan } = planFixture(incidentSource);
    const output = {
      title: plan.topicTitle,
      slug: 'plan',
      excerpt: 'An example savings plan',
      seoTitle: 'Savings plan',
      seoDescription: 'An example savings plan',
      blocks: [...([] as unknown[]), { type: 'paragraph', text: 'Put the plan into practice.' }],
      claims: [],
    };
    const generateStructured = vi.fn(async () => ({ data: output, meta }));
    const provider = { generateStructured } as unknown as TextGenerationProvider;
    const result = await writeArticleFromPlan(provider, plan);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
    expect(generateStructured).toHaveBeenCalledTimes(1);
    output.blocks.push({ type: 'paragraph', text: 'Save $999 per month.' });
    await expect(writeArticleFromPlan(provider, plan)).rejects.toMatchObject({ retryable: false });
    output.blocks.pop();
    output.blocks.push({ type: 'paragraph', text: 'Save $192.31 per month.' });
    await expect(writeArticleFromPlan(provider, plan)).rejects.toMatchObject({ retryable: false });
  });
  it('supports an empty plan without inventing artifact opportunities', () => {
    const { context } = planFixture(incidentSource);
    const plan = verifyContentPlan({ objects: [], claims: [] }, context);
    expect(
      articlePlanIssues({
        id: context.articleId,
        content: {
          contentPlan: plan,
          blocks: [{ type: 'paragraph', text: 'Reflect on your priorities.' }],
        },
      }),
    ).toEqual([]);
  });
  it('calculation identity ignores explanatory labels but still seals the exact source revision', () => {
    const { context, proposal, plan } = planFixture(incidentSource);
    const next = structuredClone(proposal);
    const i = next.objects.findIndex((o) => o.block.type === 'example');
    const b = next.objects[i]!.block;
    next.objects[i]!.name = 'An unproven claim in a model label';
    if (b.type === 'example') {
      b.title = 'Same calculation, new explanation';
      b.body = 'Explain the same verified operation differently.';
    }
    const changed = verifyContentPlan(next, context);
    expect(changed.objects[i]!.id).toBe(plan.objects[i]!.id);
    expect(changed.id).not.toBe(plan.id);
    expect(changed.claims).toEqual(plan.claims);
    expect(JSON.stringify(changed.claims)).not.toContain('unproven claim');
    expect(readContentPlan(changed)).toEqual(changed);
    if (b.type === 'example') b.body += ' Invented $999.';
    expect(() => verifyContentPlan(next, context)).toThrow('unsourced');
  });
  it('uses the existing percentage rounding contract and rejects changed evidence', () => {
    const { context, proposal, plan } = planFixture({
      id: 'percent',
      title: 'Example percentage',
      content: {
        blocks: [
          {
            type: 'example',
            title: 'Percentage',
            body: '1 out of 3',
            result: '33.33%',
            check: { kind: 'percent', inputs: { value: 1, total: 3 }, expect: { percent: 33.33 } },
          },
        ],
      },
    });
    expect(readContentPlan(plan)).toEqual(plan);
    const issues = articlePlanIssues({
      id: plan.owner.articleId,
      content: {
        contentPlan: plan,
        blocks: [
          // Include plan objects (source-object completeness) + the test paragraph
          ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
          { type: 'paragraph', text: 'Invented currency unit: $1.' },
        ],
      },
    });
    // Flatten any nesting from the error chain and verify the money issue
    const flat = JSON.stringify(issues);
    expect(flat).toContain('unplanned money');
    const b = proposal.objects[0]!.block;
    if (b.type === 'example') b.check!.expect.percent = 35;
    expect(() => verifyContentPlan(proposal, context)).toThrow('calculation');
  });
  it('retains canonical links, strips nonexistent writer links, and never marks writer calculations verified', async () => {
    const { context } = planFixture(incidentSource);
    context.internalLinks = [
      {
        title: 'Emergency fund guide',
        slug: 'emergency-fund-guide',
        path: '/article/emergency-fund-guide',
      },
    ];
    const plan = verifyContentPlan({ objects: [], claims: [] }, context);
    const provider = {
      generateStructured: async () => ({
        data: {
          title: 'Savings guide',
          slug: 'savings-guide',
          excerpt: 'Savings guide',
          seoTitle: 'Savings guide',
          seoDescription: 'Savings guide',
          blocks: [
            {
              type: 'paragraph',
              text: 'Read [Emergency fund guide](/article/emergency-fund-guide) and [unknown](/article/missing).',
            },
          ],
          claims: [{ claimType: 'CALCULATED_FACT', claim: 'An unproven model claim' }],
        },
        meta,
      }),
    } as unknown as TextGenerationProvider;
    const output = await writeArticleFromPlan(provider, plan);
    expect(JSON.stringify(output.article.blocks)).toContain('/article/emergency-fund-guide');
    expect(JSON.stringify(output.article.blocks)).not.toContain('/article/missing');
    expect(output.article.claims[0]!.claimType).toBe('SOURCE_REQUIRED_FACT');
  });
  it('supports deterministic mock stages without provider credentials or invented calculations', async () => {
    const provider = new MockTextProvider();
    registerMockBuilders(provider);
    const { context } = planFixture(incidentSource);
    context.brief.outline = [
      {
        heading: 'A practical next step',
        points: ['Review your priorities.'],
        blockTypes: ['paragraph'],
      },
    ];
    const { plan } = await generateContentPlan(provider, context);
    const output = await writeArticleFromPlan(provider, plan);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: output.content })).toEqual([]);
    expect(plan.objects[0]!.verification).toBe('SOURCE_AUTHORED');
  });
});
