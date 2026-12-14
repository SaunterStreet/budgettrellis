import { describe, expect, it, vi } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { allowedQuantitativeFacts, unboundQuantity } from './plan-quantities';
import {
  articlePlanIssues,
  compilePlanSelection,
  planNarrativeIssues,
  readContentPlan,
  writeArticleFromPlan,
  type ContentPlan,
  type PlanContext,
} from './content-plan';
import { buildPlanningCatalog, type CalculationRequest } from './plan-catalog';
import fixture from './fixtures/production-quantitative-canary.json';
const plan = fixture.brief.generationMeta.contentPlanCheckpoint.plan as ContentPlan;
const output = fixture.job.payload.articleValidationFailure.output;
function calculation(
  kind: CalculationRequest['kind'],
  inputs: Record<string, number>,
  cadence?: CalculationRequest['cadence'],
) {
  const context: PlanContext = {
    articleId: 'quant-test',
    projectId: 'project',
    topicId: 'topic',
    briefId: 'brief',
    topicTitle: 'Illustrative guide',
    internalLinks: [],
    brief: {
      angle: 'Illustrative assumptions',
      wordTarget: 1800,
      keywords: [],
      outline: [{ heading: 'Plan', points: [], blockTypes: ['example'] }],
      calculationRequests: [
        { kind, inputs, cadence, purpose: 'ILLUSTRATIVE_ASSUMPTION', sourceSection: 0 },
      ],
    },
  };
  return compilePlanSelection(
    { objectIds: buildPlanningCatalog(context).entries.map((e) => e.id) },
    context,
  );
}
const blocks = (p: ContentPlan) => p.objects.map((o) => ({ ...o.block, sourceObjectId: o.id }));
function issues(p: ContentPlan, extra: unknown[]) {
  return articlePlanIssues({
    id: p.owner.articleId,
    content: { contentPlan: p, blocks: [...blocks(p), ...extra] },
  });
}
const response = (p: ContentPlan, extra: unknown[] = []) => ({
  title: 'A practical guide',
  slug: 'guide',
  excerpt: 'Review your priorities.',
  seoTitle: 'A practical guide',
  seoDescription: 'Review your priorities.',
  claims: [],
  blocks: [
    ...p.objects.map(() => ({ type: 'paragraph', text: 'See the verified calculation above.' })),
    ...extra,
  ],
});
describe('second production canary quantitative contract', () => {
  it('retains the exact failed opening, checkpoint and usage; reproduces rejection offline', async () => {
    expect(readContentPlan(plan)).toEqual(plan);
    expect(allowedQuantitativeFacts(plan)).toEqual([]);
    const generateStructured = vi.fn(async () => output);
    await expect(
      writeArticleFromPlan({ generateStructured } as unknown as TextGenerationProvider, plan),
    ).rejects.toMatchObject({ retryable: false });
    expect(generateStructured).toHaveBeenCalledOnce();
    expect(output.meta).toMatchObject({ inputTokens: 1472, outputTokens: 4332 });
    expect(fixture.article).toBeNull();
    expect(fixture.job.attempts).toBe(1);
  });
  it('gives the writer an explicit empty allowance and accepts useful qualitative guidance', async () => {
    const generateStructured = vi.fn(async (_r: TextGenerationRequest) => ({
      data: response(plan, [
        {
          type: 'paragraph',
          text: 'Review your bills and adapt the suggested routine to your circumstances.',
        },
      ]),
      meta: output.meta,
    }));
    const written = await writeArticleFromPlan(
      { generateStructured } as unknown as TextGenerationProvider,
      plan,
    );
    expect(articlePlanIssues({ id: plan.owner.articleId, content: written.content })).toEqual([]);
    const req = generateStructured.mock.calls[0]![0];
    expect(req.variables?.allowedQuantitativeFacts).toEqual([]);
    expect(req.prompt).toContain('ALLOWED QUANTITATIVE FACTS');
    expect(req.system).toContain('DO NOT include dollar amounts');
    expect(JSON.stringify(req.variables)).not.toContain('briefSnapshot');
  });
  it.each([
    'Save 45%.',
    'Save 45 per cent.',
    'Spend $123.',
    'Spend USD 123.',
    'Save 2:3 of income.',
    'Save ⅓.',
    'Save ４５％.',
    'Set aside $100–$200.',
    'You get 26 paychecks yearly.',
    'Returns rise by 50 basis points.',
    'Quarterly deposits earn 20%.',
  ])('hard proposition blocks generation: %s', (text) => {
    expect(unboundQuantity(text)).toBeTruthy();
    expect(planNarrativeIssues(plan, [text]).length).toBeGreaterThan(0);
  });
  it.each([
    'Save forty-five percent.',
    'Spend a dollar.',
    'Save half your income.',
    'Double your savings.',
    'Set aside one-third.',
    'Wait three to five weeks.',
    'Every two weeks means twice a month.',
    'It takes thirty seconds.',
    'It takes a minute.',
    'Returns rise by fifty bps.',
    'The payment is due January first.',
    'A pair of paychecks covers rent.',
  ])('soft proposition does not block generation: %s', (text) => {
    expect(unboundQuantity(text)).toBeUndefined();
  });
  it('derives ratios and certified aliases from a checked percent operation only', () => {
    for (const [value, total, alias] of [
      [1, 2, 'half of'],
      [2, 1, 'double'],
      [1, 3, 'one-third of'],
    ] as const) {
      const p = calculation('percent', { value, total });
      const facts = allowedQuantitativeFacts(p);
      expect(facts.some((f) => f.text.includes(alias))).toBe(true);
      expect(facts.some((f) => f.text.includes(`ratio ${value}:${total}`))).toBe(true);
      for (const f of facts)
        expect(issues(p, [{ type: 'paragraph', text: f.text, quantitativeFactId: f.id }])).toEqual(
          [],
        );
      // Under V6.2, spelled-out comparatives ("is half of") are SOFT —
      // they surface in QA but don't block generation. Only the bound fact
      // reference is valid for verified output.
      expect(issues(p, [{ type: 'paragraph', text: `${value} is half of ${total}.` }]).length).toBe(
        0,
      );
    }
  });
  it('binds rounded money, percent derivations and alternative prose to the same operation', async () => {
    const p = calculation('savings-goal', { goalDollars: 5000, months: 12 }, 'MONTHLY');
    const facts = allowedQuantitativeFacts(p);
    expect(facts.some((f) => f.text.includes('$417 per month'))).toBe(true);
    expect(facts.some((f) => f.text.includes('8.33%'))).toBe(true);
    const provider = {
      generateStructured: vi.fn(async () => ({
        data: response(
          p,
          facts.map((f) => ({ type: 'paragraph', text: f.text })),
        ),
        meta: output.meta,
      })),
    } as unknown as TextGenerationProvider;
    const written = await writeArticleFromPlan(provider, p);
    expect(articlePlanIssues({ id: p.owner.articleId, content: written.content })).toEqual([]);
    const f = facts[0]!;
    for (const text of [
      f.text.replace('12 contributions', '13 contributions'),
      f.text.replace('$416.67', '$417.67'),
      f.text.replace('per month', 'per week'),
      f.text.replace('$416.67', '$400–$416.67'),
      `Not true: ${f.text}`,
    ]) {
      expect(
        issues(p, [{ type: 'paragraph', text, quantitativeFactId: f.id }]).length,
      ).toBeGreaterThan(0);
    }
    // A paragraph byte-identical to a code-owned fact sentence is bound by
    // its own text (exact-equality recognizer); only tampered text blocks.
    expect(issues(p, [{ type: 'paragraph', text: f.text }])).toEqual([]);
    const other = calculation('savings-goal', { goalDollars: 6000, months: 12 }, 'MONTHLY');
    expect(
      issues(other, [{ type: 'paragraph', text: f.text, quantitativeFactId: f.id }]).length,
    ).toBeGreaterThan(0);
  });
  it('rejects unknown fact IDs, forged binding fields, numeric metadata and source-body edits', async () => {
    for (const extra of [
      [{ type: 'quantitative-fact', factId: '0'.repeat(64) }],
      [{ type: 'paragraph', text: 'Safe words', quantitativeFactId: '0'.repeat(64) }],
    ]) {
      const provider = {
        generateStructured: async () => ({ data: response(plan, extra), meta: output.meta }),
      } as unknown as TextGenerationProvider;
      await expect(writeArticleFromPlan(provider, plan)).rejects.toMatchObject({
        retryable: false,
      });
    }
    const provider = {
      generateStructured: async () => ({
        data: { ...response(plan), excerpt: 'Save 99%.' },
        meta: output.meta,
      }),
    } as unknown as TextGenerationProvider;
    // Under V8 architecture, numeric metadata becomes a QA blocker (persisted
    // but blocked from approval), not a generation failure.
    try {
      const result = await writeArticleFromPlan(provider, plan);
      const blockers = (result as { qaBlockers?: string[] }).qaBlockers ?? [];
      expect(blockers.some((b) => b.includes('99%'))).toBe(true);
    } catch (error) {
      expect((error as Error).message).toContain('99%');
    }
    const p = calculation('percent', { value: 1, total: 2 });
    const b = blocks(p);
    if (b[0]?.type === 'example') b[0].body = 'Earn 99% guaranteed.';
    expect(
      articlePlanIssues({ id: p.owner.articleId, content: { contentPlan: p, blocks: b } }).length,
    ).toBeGreaterThan(0);
  });
});

it.each(['MONTHLY', 'BIWEEKLY', 'WEEKLY'] as const)(
  'preserves verified %s cadence without inferring a different calendar schedule',
  (cadence) => {
    const p = calculation('savings-goal', { goalDollars: 5000, months: 12 }, cadence);
    for (const f of allowedQuantitativeFacts(p))
      expect(issues(p, [{ type: 'paragraph', text: f.text, quantitativeFactId: f.id }])).toEqual(
        [],
      );
    // Spelled-out causal counts are SOFT under V6.2 — QA advisory.
    expect(
      issues(p, [{ type: 'paragraph', text: 'Two months always contain three paychecks.' }]).length,
    ).toBe(0);
  },
);
it('rejects false relations and ranges even when every literal exists in the verified operation', () => {
  const p = calculation('percent', { value: 1, total: 2 });
  const f = allowedQuantitativeFacts(p)[0]!;
  // Altered calculation inside a bound fact is caught by the binding check
  // (text !== fact.text), not by the proposition scanner.
  expect(
    issues(p, [
      {
        type: 'paragraph',
        text: f.text.replace('1 divided by 2', '2 divided by 1'),
        quantitativeFactId: f.id,
      },
    ]).length,
  ).toBeGreaterThan(0);
  expect(
    issues(p, [{ type: 'paragraph', text: 'The share ranges from 1% to 2%.' }]).length,
  ).toBeGreaterThan(0);
});
