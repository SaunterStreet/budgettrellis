import { describe, it, expect, vi } from 'vitest';
import { buildPlanningCatalog, materializeCalculation, isSourceInstruction } from './plan-catalog';
import {
  generateContentPlan,
  compilePlanSelection,
  readContentPlan,
  verifyContentPlan,
  writeArticleFromPlan,
  articlePlanIssues,
  type PlanContext,
} from './content-plan';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/production-plan-canary.json';
import { extractVisualArtifacts } from '../../creative-engine/src/artifact/model';
export const incidentContext: PlanContext = {
  articleId: 'offline-canary',
  projectId: incident.topic.projectId,
  topicId: incident.topic.id,
  briefId: incident.brief.id,
  topicTitle: incident.topic.title,
  brief: {
    angle: incident.brief.angle,
    outline: incident.brief.outline,
    keywords: incident.brief.keywords,
    wordTarget: incident.brief.wordTarget,
    claims: incident.brief.generationMeta.claims as PlanContext['brief']['claims'],
  },
  internalLinks: [],
};
const meta = {
  provider: 'mock',
  model: 'offline',
  promptVersion: 'test',
  timestamp: 'now',
  inputTokens: 10,
  outputTokens: 20,
};
function provider() {
  return {
    generateStructured: vi.fn(async (req: TextGenerationRequest) => {
      if (req.task === 'content.plan')
        return {
          data: { objectIds: (req.variables!.catalog as { id: string }[]).map((e) => e.id) },
          meta,
        };
      const plan = req.variables!.plan as { topicTitle: string; objects: { id: string }[] };
      return {
        data: {
          title: plan.topicTitle,
          slug: 'offline',
          excerpt: 'A practical guide to reviewing your options and building a manageable routine.',
          seoTitle: plan.topicTitle,
          seoDescription:
            'A practical guide to reviewing your options and building a manageable routine.',
          blocks: [
            ...([] as unknown[]),
            {
              type: 'paragraph',
              text: 'Review the suggested steps and adapt your routine to your circumstances.',
            },
          ],
          claims: [],
        },
        meta,
      };
    }),
  } as unknown as TextGenerationProvider & { generateStructured: ReturnType<typeof vi.fn> };
}
describe('production content-plan canary', () => {
  it('reproduces the exact preflight rejection without fabricating a failed plan response', () => {
    expect(incident.job.attempts).toBe(1);
    expect(incident.article).toBeNull();
    expect(incident.job.payload).not.toHaveProperty('articleValidationFailure');
    expect(() => verifyContentPlan({ objects: [], claims: [] }, incidentContext)).toThrow(
      'Model-authored factual claims',
    );
    expect(
      incidentContext.brief.claims!.filter((c) => c.claimType === 'SOURCE_REQUIRED_FACT'),
    ).toHaveLength(2);
  });
  it('plans the exact brief from fewer certified objects, never passes its wrong math or sourcing warnings to the writer', async () => {
    const p = provider();
    const { plan } = await generateContentPlan(p, incidentContext);
    expect(plan.version).toBe('content-plan@2');
    expect(plan.objects.length).toBeGreaterThan(0);
    expect(readContentPlan(plan)).toEqual(plan);
    const output = await writeArticleFromPlan(p, plan);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: output.content })).toEqual([]);
    expect(plan.claims).toEqual([]);
    const writer = p.generateStructured.mock.calls[1]![0] as TextGenerationRequest;
    expect(JSON.stringify(writer.variables)).not.toContain('SOURCE_REQUIRED_FACT');
    expect(writer.prompt).not.toContain('$400 for needs');
    expect(writer.prompt).not.toContain('twice a year');
    expect(writer.variables!.plan).not.toHaveProperty('briefSnapshot');
    expect(plan.excludedSources).toEqual(
      expect.arrayContaining([
        { path: 'claims.12', reason: expect.any(String) },
        { path: 'claims.13', reason: expect.any(String) },
      ]),
    );
    const artifacts = extractVisualArtifacts({
      id: plan.owner.articleId,
      title: plan.topicTitle,
      content: output.content,
    });
    expect(artifacts.every((a) => a.payload.planSource)).toBe(true); // Zero recommendations is a legitimate capability outcome.
  });
  it('rejects fabricated evidence, unknown selections, new assertions, duplicate selections and forged computed results', () => {
    const c = buildPlanningCatalog(incidentContext),
      id = c.entries[0]!.id;
    for (const raw of [
      { objectIds: ['x'.repeat(64)] },
      { objectIds: [id, id] },
      { objectIds: [id], claims: [{ claimType: 'EDITORIAL_ADVICE', claim: 'Guaranteed returns' }] },
      { objectIds: [id], url: 'https://fabricated.example' },
    ])
      expect(() => compilePlanSelection(raw, incidentContext)).toThrow();
    expect(() =>
      materializeCalculation({
        kind: 'savings-goal',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { goalDollars: 5000, months: 12 },
        expect: { monthlyDollars: 999 },
      }),
    ).toThrow();
    for (const text of [
      'A 50/30/20 split on a $2,000 paycheck leaves $400 for needs.',
      'Studies prove saving works.',
      'Keep money here because returns are guaranteed.',
      'Typical rent is $900.',
      'Repeat on every payday—after two cycles, the template is mostly reusable.',
      'Use this method so your spending automatically falls.',
    ])
      expect(isSourceInstruction(text)).toBe(false);
  });
  it.each([
    [
      'savings',
      {
        kind: 'savings-goal',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { goalDollars: 5000, months: 12 },
        cadence: 'MONTHLY',
      },
      416.67,
    ],
    [
      'emergency',
      {
        kind: 'emergency-fund',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { monthlyEssentials: 2200, months: 3, monthlyContribution: 250 },
      },
      6600,
    ],
  ] as const)(
    'materializes %s arithmetic from typed assumptions, not prose numbers',
    async (_name, request, result) => {
      const context = {
        ...incidentContext,
        brief: { ...incidentContext.brief, calculationRequests: [structuredClone(request)] },
      };
      const { plan } = await generateContentPlan(provider(), context);
      const calc = plan.objects.find((o) => o.verification === 'MATH_VERIFIED')!;
      expect(calc.block.type).toBe('example');
      expect(JSON.stringify(calc.block)).toContain(String(result));
      expect(readContentPlan(plan)).toEqual(plan);
      const rekey = (v: unknown): unknown =>
        Array.isArray(v)
          ? v.map(rekey)
          : v && typeof v === 'object'
            ? Object.fromEntries(
                Object.entries(v)
                  .reverse()
                  .map(([k, x]) => [k, rekey(x)]),
              )
            : v;
      expect(readContentPlan(rekey(plan))).toEqual(plan);
      const article = {
        id: plan.owner.articleId,
        content: {
          contentPlan: plan,
          blocks: plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
        },
      };
      const b = article.content.blocks.find((b) => b.type === 'example');
      if (b?.type === 'example') b.check!.expect[Object.keys(b.check!.expect)[0]!] = 999;
      expect(articlePlanIssues(article).length).toBeGreaterThan(0);
    },
  );
  it.each(['Paycheck schedule', 'A calmer spending routine'])(
    'certifies %s editorial guidance without pretending it is a sourced fact',
    async (title) => {
      const context = {
        ...incidentContext,
        topicTitle: title,
        brief: {
          angle: 'Suggested routine',
          outline: [
            {
              heading: 'Suggested steps',
              points: [
                'Review your priorities.',
                'List your upcoming bills.',
                'On payday: move the chosen savings amount to a separate account.',
              ],
              blockTypes: ['list'],
            },
          ],
          keywords: [],
          wordTarget: 1800,
          claims: [],
        },
      };
      const { plan } = await generateContentPlan(provider(), context);
      expect(plan.objects).toHaveLength(1);
      expect(plan.claims).toEqual([]);
      expect(plan.objects[0]!.verification).toBe('SOURCE_AUTHORED');
    },
  );
  it('uses the same formula vocabulary as QA and computes all remaining supported intents', () => {
    for (const [kind, inputs, result] of [
      ['fifty-thirty-twenty', { income: 2000 }, 1000],
      ['challenge-total', { days: 30, dailyDollars: 5 }, 150],
      ['percent', { value: 1, total: 3 }, 33.33],
    ] as const) {
      const block = materializeCalculation({
        kind,
        inputs,
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
      });
      expect(JSON.stringify(block)).toContain(String(result));
    }
    expect(() =>
      materializeCalculation({
        kind: 'external-return',
        inputs: { income: 2000 },
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
      }),
    ).toThrow();
  });
  it('insufficient evidence stops before any provider call and cannot fall back to raw factual prose', async () => {
    const p = provider();
    const context = {
      ...incidentContext,
      brief: {
        ...incidentContext.brief,
        outline: [
          {
            heading: 'Unverified',
            points: ['Studies prove this account earns 30% every year.'],
            blockTypes: ['paragraph'],
          },
        ],
      },
    };
    await expect(generateContentPlan(p, context)).rejects.toMatchObject({ retryable: false });
    expect(p.generateStructured).not.toHaveBeenCalled();
  });
  it('retains a rejected model response with one call and a nonretryable classification', async () => {
    const p = {
      generateStructured: vi.fn(async () => ({
        data: { objectIds: [], claims: [{ claim: 'Unsupported' }] },
        meta,
      })),
    } as unknown as TextGenerationProvider & { generateStructured: ReturnType<typeof vi.fn> };
    await expect(generateContentPlan(p, incidentContext)).rejects.toMatchObject({
      retryable: false,
      output: { data: { claims: [{ claim: 'Unsupported' }] } },
    });
    expect(p.generateStructured).toHaveBeenCalledTimes(1);
  });
});

it('new worksheet catalogs are rectangular while old sealed catalogs rebuild unchanged', () => {
  const ctx: PlanContext = {
    ...incidentContext,
    brief: {
      ...incidentContext.brief,
      claims: [],
      calculationRequests: [],
      outline: [
        {
          heading: 'Copy the tracker',
          points: ['Create a table with columns for bill, due date, amount, paid.'],
          blockTypes: ['table'],
        },
      ],
    },
  };
  const oldCatalog = buildPlanningCatalog(ctx, 2),
    nextCatalog = buildPlanningCatalog(ctx, 4);
  const oldTable = oldCatalog.entries.find((e) => e.block.type === 'table')!,
    nextTable = nextCatalog.entries.find((e) => e.block.type === 'table')!;
  expect(oldTable).toBeDefined();
  expect(nextTable).toBeDefined();
  if (nextTable.block.type !== 'table' || oldTable.block.type !== 'table')
    throw new Error('Missing table');
  expect(nextTable.block.columns).toEqual(['Field', 'Your entry']);
  const columnCount = nextTable.block.columns.length;
  expect(nextTable.block.rows.every((r) => r.length === columnCount)).toBe(true);
  expect(nextTable.block.rows).toEqual(oldTable.block.rows);
  expect(oldTable.block.columns.length).toBeGreaterThan(2);
  for (const v of [2, 4] as const) {
    const catalog = buildPlanningCatalog(ctx, v);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, ctx, {
      catalogSemantics: v,
    });
    expect(readContentPlan(plan)).toEqual(plan);
  }
});
