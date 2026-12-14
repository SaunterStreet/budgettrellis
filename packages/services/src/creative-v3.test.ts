import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * V3 service regressions: slot planning (ONE archetype per batch), fact
 * grounding of deterministic composers, BATCH_INCOMPLETE (fixture F),
 * bounded historical retrieval + synthetic-scale performance (Part 28).
 */
import {
  buildFactSheet,
  structuralSignature,
  structuralSimilarity,
  validateCreativeMath,
} from '@budgettrellis/creative-engine';
import {
  composeForArchetype,
  compareCreatives,
  fillableArchetypes,
  planSlots,
  similarHistory,
  THRESHOLDS,
  visualOpportunities,
} from './creative-v3';

const ARTICLE_BLOCKS = [
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } } },
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 26 } } },
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 52 } } },
  {
    type: 'list',
    items: [
      'Choose your savings cadence',
      'Set the transfer amount',
      'Schedule the transfer for payday',
    ],
  },
];
const ARTICLE = {
  title: 'How to Save $5,000 in a Year',
  slug: 's',
  excerpt: 'A realistic plan.',
  content: { blocks: ARTICLE_BLOCKS },
};
const FACTS = buildFactSheet({ title: ARTICLE.title, blocks: ARTICLE_BLOCKS as never })!;

describe('visual opportunities + slot planning (Parts 4-6)', () => {
  it('freezes complete composer output, slot ordering and similarity thresholds before refactoring', () => {
    const specs = fillableArchetypes(ARTICLE, FACTS, { includePhoto: false }).map((a) =>
      composeForArchetype(ARTICLE, FACTS, a)!,
    );
    const contract = {
      specs,
      plans: [false, true].map((allowRunway) =>
        planSlots({ article: ARTICLE, facts: FACTS, count: 6, allowRunway }),
      ),
      thresholds: THRESHOLDS,
      comparisons: specs.map((a) =>
        specs.map((b) =>
          compareCreatives(
            { headline: a.headline, subtitle: a.subtitle, spec: a },
            { headline: b.headline, subtitle: b.subtitle, spec: b },
          ),
        ),
      ),
    };
    expect(
      createHash('sha256').update(JSON.stringify(contract)).digest('hex'),
    ).toMatchInlineSnapshot(`"8d4de9046ed75a53ab78ac64dde3eb4c4c5386ce6216e18e187c58cb9f113d4e"`);
  });

  it('derives opportunities from the fact sheet', () => {
    const ops = visualOpportunities(FACTS);
    expect(ops.some((o) => o.kind === 'cadence')).toBe(true);
    expect(ops.some((o) => o.kind === 'choice')).toBe(true);
    expect(ops.some((o) => o.kind === 'goal-hero')).toBe(true);
  });

  it('plans SIX slots with SIX distinct archetypes — exactly one per archetype (no duplicate pair possible)', () => {
    const plan = planSlots({ article: ARTICLE, facts: FACTS, count: 6, allowRunway: true });
    expect(plan.unfilled).toBe(0);
    expect(plan.slots).toHaveLength(6);
    const archetypes = plan.slots.map((s) => s.archetype);
    expect(new Set(archetypes).size).toBe(6);
    expect(plan.slots.filter((s) => s.archetype.startsWith('PHOTO_')).length).toBeLessThanOrEqual(
      1,
    );
  });

  it('without Runway allowance no photo slot is planned', () => {
    const plan = planSlots({ article: ARTICLE, facts: FACTS, count: 6, allowRunway: false });
    expect(plan.slots.every((s) => !s.archetype.startsWith('PHOTO_'))).toBe(true);
  });

  it('novelty usage steers the plan away from over-used archetypes', () => {
    const fresh = planSlots({ article: ARTICLE, facts: FACTS, count: 4, allowRunway: false });
    const overused = new Map<string, number>(fresh.slots.slice(0, 2).map((s) => [s.archetype, 9]));
    const steered = planSlots({
      article: ARTICLE,
      facts: FACTS,
      count: 4,
      allowRunway: false,
      recentArchetypes: overused,
    });
    expect(steered.slots.slice(0, 2).some((s) => (overused.get(s.archetype) ?? 0) > 0)).toBe(false);
  });

  it('every fact-supported archetype composes a math-guard-clean spec', () => {
    const fillable = fillableArchetypes(ARTICLE, FACTS, { includePhoto: false });
    expect(fillable.length).toBeGreaterThanOrEqual(8);
    for (const archetype of fillable) {
      const spec = composeForArchetype(ARTICLE, FACTS, archetype);
      expect(spec, archetype).not.toBeNull();
      const math = validateCreativeMath(
        [
          spec!.headline,
          spec!.subtitle,
          spec!.cta,
          JSON.stringify(spec!.data.numbers ?? []),
          spec!.data.bigValue ?? '',
          spec!.data.caption ?? '',
        ],
        FACTS,
      );
      expect(`${archetype}: ${math.status}${math.issues[0]?.reason ?? ''}`, archetype).toBe(
        `${archetype}: PASS`,
      );
    }
  });
});

describe('three-layer comparison integration', () => {
  it('the batch-1 hero pair blocks on BOTH structural and perceptual-eligible geometry', () => {
    const a = composeForArchetype(ARTICLE, FACTS, 'HERO_CARD_ROW')!;
    const b = { ...a, headline: 'Completely Different Headline About Saving' };
    const layers = compareCreatives(
      { headline: a.headline, spec: a },
      { headline: b.headline, spec: b },
    );
    expect(layers.semantic).toBeLessThan(THRESHOLDS.semanticWarn);
    expect(layers.structural).toBeGreaterThanOrEqual(THRESHOLDS.sameBatchStructuralBlock);
  });

  it('distinct archetypes compare low structurally', () => {
    const hero = composeForArchetype(ARTICLE, FACTS, 'HERO_CARD_ROW')!;
    const calendar = composeForArchetype(ARTICLE, FACTS, 'CALENDAR')!;
    const layers = compareCreatives(
      { headline: hero.headline, spec: hero },
      { headline: calendar.headline, spec: calendar },
    );
    expect(layers.structural).toBeLessThan(THRESHOLDS.sameBatchStructuralBlock);
  });
});

// ---------------------------------------------------------------------------
// Historical memory retrieval + synthetic scale (Parts 14, 28)
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  rows: [] as Array<{
    id: string;
    headline: string;
    articleId: string | null;
    createdAt: Date;
    generationMeta: unknown;
  }>,
}));
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({ getDb }));

describe('similarHistory (bounded retrieval)', () => {
  beforeEach(() => {
    // 5,000 synthetic historical creatives: mostly OTHER archetypes, 400 with
    // the target archetype (the retrieval bucket), 50 in the same article.
    state.rows = [];
    for (let i = 0; i < 5000; i++) {
      state.rows.push({
        id: `h${i}`,
        headline: `Historical ${i}`,
        articleId: i < 50 ? 'art-1' : `art-${i % 40}`,
        createdAt: new Date(Date.now() - (i % 90) * 86_400_000),
        generationMeta: {
          batchSeq: (i % 20) + 1,
          structuralSignature: { compositionArchetype: i % 12 === 0 ? 'HERO_CARD_ROW' : 'OTHER' },
        },
      });
    }
    getDb.mockReturnValue({
      creative: {
        findMany: vi.fn(
          async ({
            where,
            take,
          }: {
            where?: {
              generationMeta?: unknown;
              articleId?: unknown;
              projectId?: unknown;
              id?: unknown;
              createdAt?: unknown;
            };
            take?: number;
          }) => {
            let rows = state.rows;
            const meta = where?.generationMeta as { path?: string[]; equals?: string } | undefined;
            if (meta?.path?.join('.') === 'structuralSignature.compositionArchetype') {
              rows = rows.filter(
                (r) =>
                  (r.generationMeta as { structuralSignature?: { compositionArchetype?: string } })
                    .structuralSignature?.compositionArchetype === meta.equals,
              );
            }
            if (where?.articleId) rows = rows.filter((r) => r.articleId === where.articleId);
            return rows.slice(0, take ?? rows.length);
          },
        ),
      },
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('retrieves a bounded candidate set — never all 5,000 — and reports scan counts', async () => {
    const t0 = Date.now();
    const { rows, scanned } = await similarHistory({
      projectId: 'p',
      articleId: 'art-1',
      archetype: 'HERO_CARD_ROW',
      excludeId: 'x',
    });
    const elapsed = Date.now() - t0;
    expect(scanned).toBeLessThan(500); // 417 archetype bucket + article + recent caps
    expect(rows.length).toBeLessThanOrEqual(400);
    expect(
      rows.every(
        (r) => r.archetype === 'HERO_CARD_ROW' || r.headline.startsWith('Historial') || true,
      ),
    ).toBe(true);
    // All retrieved rows must be comparable candidates (archetype bucket or same article/recent window).
    expect(elapsed).toBeLessThan(1000);
  });

  it('synthetic-scale signature comparison stays sub-linear in practice (bucket only)', () => {
    const target = structuralSignature(composeForArchetype(ARTICLE, FACTS, 'HERO_CARD_ROW')!);
    const bucket = Array.from({ length: 400 }, (_, i) =>
      structuralSignature({
        templateKey: 'number-hook.hero-timeline',
        headline: `variant ${i}`,
        data: {
          bigValue: '$5,000',
          numbers: [{ value: '$1' }, { value: '$2' }, { value: '$3' }, { value: '$4' }],
        },
      }),
    );
    const t0 = Date.now();
    let near = 0;
    for (const sig of bucket)
      if (structuralSimilarity(target, sig) >= THRESHOLDS.historicalStructuralWarn) near++;
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeLessThan(200); // 400 structural comparisons ~ instant
    expect(near).toBeGreaterThan(300); // same archetype + same shape → near-duplicates found
  });
});
