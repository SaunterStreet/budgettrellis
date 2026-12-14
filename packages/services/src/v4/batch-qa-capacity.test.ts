import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildFactSheet,
  conceptFromSeed,
  CONCEPT_LIBRARY,
  evaluateCurrentBatch,
  PlaywrightRenderer,
  renderConceptSpec,
} from '@budgettrellis/creative-engine';
import { conceptCandidate, planV43ConceptBatch, renderV43ConceptCohort } from './concept-planning';
import { factSheetFor } from '../creative-state';

/**
 * PRODUCTION INCIDENT 2026-09-25 (job cmugvwv220000pf011y8xa89l):
 * "BATCH_INCOMPLETE: DIVERSITY_CAPACITY: 3/6 concept creatives after 3
 * bounded replan rounds" — 13 materially different concepts all rejected
 * as generic BATCH_QA.
 *
 * Root cause: the deterministic initial queue accepted
 * {sticky-reminders, checklist-utility, minimal-stat} — all family
 * CHECKLIST — because spec-axis caps only activated at 4+ members. From
 * the fourth candidate on, EVERY candidate inherited the pre-existing
 * "3 creatives in family CHECKLIST" violation and was wrongly rejected.
 */

const FACTS = buildFactSheet({ title: 'Save $2,400 in a year', blocks: [] })!;
/** The exact production initial queue (old greedy output). */
const INCIDENT_QUEUE = [
  'sticky-reminders',
  'checklist-utility',
  'minimal-stat',
  'before-after',
  'process-editorial',
  'receipt-year',
];

const incidentPool = () => {
  const identity = '347d10ddf9975e1ca92dbaee46fd9c059d7d9b81b1e38e6fb3128b0ea6e9024d';
  const pool = [];
  const seen = new Set<string>();
  for (const seed of CONCEPT_LIBRARY) {
    const concept = conceptFromSeed(seed, identity);
    if (['LEDGER', 'CALENDAR', 'EQUATION'].includes(concept.topology) && FACTS.months !== 12)
      continue;
    const candidate = conceptCandidate(concept, FACTS, identity, 'DETERMINISTIC', {
      compiler: 'legacy',
    });
    if (seen.has(candidate.structuralSignature)) continue;
    seen.add(candidate.structuralSignature);
    pool.push(candidate);
  }
  return pool;
};

/** Render stub matching production's 11:35 environment: QA passes, every
 * creative has a DISTINCT perceptual hash (the sticky-pair then scores below
 * the block threshold, so checklist-utility is accepted — exactly like the
 * incident), and visual-critic metrics are feed-readable. sha256 digests are
 * proper 64-hex dHashes with pairwise similarity ≈ 0.5, far under 0.85. */
const stubRender = async (spec: { headline: string }) => ({
  png: Buffer.alloc(8),
  quality: { borderCount: 0, labelCount: 0, tableRowCount: 0, materialityFidelity: true },
  qa: {
    passed: true,
    issues: [],
    perceptual: {
      dHash: createHash('sha256').update(`stub-${spec.headline}`).digest('hex'),
      layoutFingerprint: {
        grid: `grid-${spec.headline.length}`,
        textAreaRatio: 0.3,
        imageAreaRatio: 0,
        occupancyRatio: 0.5,
      },
    },
    metrics: {
      headlineFontPx: 72,
      bodyFontPx: 36,
      minFontPx: 26,
      ctaFontPx: 34,
      heroFontPx: 110,
      contentCoveragePct: 30,
    },
  },
});

describe('V4.4 BATCH_QA false capacity exhaustion — exact incident trajectory', () => {
  it('rejects the third family-CHECKLIST concept AT ACCEPT TIME with the nested FAMILY_CAP cause', async () => {
    const pool = incidentPool();
    const queue = INCIDENT_QUEUE.map((id) => pool.find((c) => c.id === id)).filter(
      (c): c is NonNullable<typeof c> => Boolean(c),
    );
    expect(queue.map((c) => c.id)).toEqual(INCIDENT_QUEUE);
    // The incident's precondition: these three are ALL family CHECKLIST.
    expect(new Set(queue.slice(0, 3).map((c) => c.spec.family))).toEqual(new Set(['CHECKLIST']));

    const cohort = await renderV43ConceptCohort(pool, queue, 6, stubRender as never, {
      facts: FACTS,
    });

    // Post-fix outcome: the batch completes instead of false-capacity 3/6.
    expect(cohort.complete).toBe(true);
    expect(cohort.accepted).toHaveLength(6);

    // The incident moment is now caught with a precise, actionable cause.
    const minimalStat = cohort.rejections.find((r) => r.conceptId === 'minimal-stat');
    expect(minimalStat).toBeDefined();
    expect(minimalStat!.reason).toMatch(
      /^BATCH_QA: FAMILY_CAP: 3 creatives in family CHECKLIST \(max 2\)/,
    );
    expect(minimalStat!.reason).toMatch(/\[sticky-reminders,checklist-utility,minimal-stat\]/);
    expect(minimalStat!.capAxis).toBe('family');
    expect(minimalStat!.capValue).toBe('CHECKLIST');
    expect(minimalStat!.collisionTarget).toContain('sticky-reminders');

    // Every BATCH_QA rejection now carries a nested cause — never the bare class.
    for (const rejection of cohort.rejections)
      expect(rejection.reason).toMatch(
        /^(BATCH_QA: (FAMILY_CAP|HOOK_CAP|TEMPLATE_CAP|STRATEGY_CAP|ARCHETYPE_CAP|STRUCTURAL_NEAR_DUPLICATE|PERCEPTUAL_NEAR_DUPLICATE)|PERCEPTUAL:|VISUAL_QUALITY:|EXACT_DUPLICATE:|SEMANTIC:|RENDER)/,
      );

    // The final cohort satisfies V4.3 batch QA with every cap enforced.
    const families = new Map<string, number>();
    for (const a of cohort.accepted)
      families.set(a.spec.family, (families.get(a.spec.family) ?? 0) + 1);
    expect([...families.values()].every((n) => n <= 2)).toBe(true);
    expect(evaluateCurrentBatch(cohort.accepted as never).passed).toBe(true);
    // V4.4 visual quality critic ran on every accepted creative.
    for (const a of cohort.accepted)
      expect(cohort.visualQuality.get(a.id)).toMatchObject({ hardPassed: true });
  }, 120_000);
});

describe('similarity measures what users see (both directions)', () => {
  const identity = 'sim-check';
  const specOf = (seedId: string, salt: string) => {
    const seed = CONCEPT_LIBRARY.find((s) => s.id === seedId)!;
    return conceptCandidate(conceptFromSeed(seed, salt), FACTS, identity, 'DETERMINISTIC').spec;
  };

  it('the same layout with different copy STILL fails (structure, not words, decides)', () => {
    const base = specOf('minimal-stat', 'alpha');
    const reworded = {
      ...specOf('minimal-stat', 'beta'),
      headline: 'Quiet luxury has a price tag',
      subtitle: '',
    };
    const report = evaluateCurrentBatch([
      { id: 'one', spec: base, generationMeta: {} as never },
      { id: 'two', spec: reworded, generationMeta: {} as never },
    ]);
    expect(report.passed).toBe(false);
    const violations = report.violations.join(' ');
    expect(violations).toMatch(/STRUCTURAL_NEAR_DUPLICATE one vs two/);
    expect(violations).toMatch(/\(score 1\.00 >= 0\.85\)/);
  });

  it('genuinely different layouts sharing BudgetTrellis brand chrome PASS', () => {
    const report = evaluateCurrentBatch([
      { id: 'minimal', spec: specOf('minimal-stat', 'alpha'), generationMeta: {} as never },
      { id: 'timeline', spec: specOf('timeline-rail', 'alpha'), generationMeta: {} as never },
    ]);
    expect(report.passed).toBe(true);
  });
});

describe('V4.4 incident — full-fidelity offline replay (real renders)', () => {
  it('the exact failed production fixture now reaches 6/6 through the canonical path', async () => {
    const fixture = JSON.parse(
      readFileSync(join(__dirname, 'fixtures', 'v44-incident-2026-09-25.json'), 'utf8'),
    ) as {
      article: { id: string; title: string; content: unknown; projectId: string };
      creatives: {
        status: string;
        updatedAt: string;
        contentHash: string;
        hasPins: boolean;
        conceptFingerprint: unknown;
      }[];
    };
    const rows = fixture.creatives.map((c) => ({
      status: c.status,
      updatedAt: new Date(c.updatedAt),
      generationMeta: c.conceptFingerprint
        ? { concept: { fingerprint: c.conceptFingerprint } }
        : null,
      pins: c.hasPins ? [{ id: 'pin' }] : [],
    }));
    const dbStub = {
      creative: {
        findMany: async (args: {
          where?: { status?: { in?: string[] }; updatedAt?: { gte?: Date }; pins?: unknown };
          take?: number;
        }) => {
          let out = rows;
          if (args.where?.status?.in)
            out = out.filter((r) => args.where!.status!.in!.includes(r.status));
          if (args.where?.updatedAt?.gte)
            out = out.filter((r) => r.updatedAt >= args.where!.updatedAt!.gte!);
          if (args.where?.pins) out = out.filter((r) => r.pins.length > 0);
          return [...out]
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .slice(0, args.take ?? out.length);
        },
      },
    } as never;

    const plan = await planV43ConceptBatch({
      articleId: fixture.article.id,
      article: { title: fixture.article.title, content: fixture.article.content },
      count: 6,
      requestId: 'cmugvwv220000pf011y8xa89l',
      projectId: fixture.article.projectId,
      db: dbStub,
      forceDeterministic: true,
    });
    expect(plan.complete).toBe(true);

    const renderer = new PlaywrightRenderer();
    try {
      const cohort = await renderV43ConceptCohort(
        plan.pool,
        plan.selected,
        6,
        async (spec) => {
          const concept = renderConceptSpec(spec);
          const out = await renderer.renderWithQA(concept.html, { failOnQa: false });
          return { png: out.png, qa: out.qa, quality: concept.quality };
        },
        { facts: factSheetFor(fixture.article as never) },
      );
      expect(cohort.complete).toBe(true);
      expect(cohort.accepted).toHaveLength(6);
      const families = new Map<string, number>();
      for (const a of cohort.accepted)
        families.set(a.spec.family, (families.get(a.spec.family) ?? 0) + 1);
      expect([...families.values()].every((n) => n <= 2)).toBe(true);
      expect(evaluateCurrentBatch(cohort.accepted as never).passed).toBe(true);
      if (cohort.capacityReason) throw new Error(cohort.capacityReason);
    } finally {
      await renderer.close();
    }
  }, 240_000);
});
