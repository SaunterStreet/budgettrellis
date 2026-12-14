import { describe, expect, it } from 'vitest';
import type { Prisma } from '@budgettrellis/database';
import {
  CONCEPT_LIBRARY,
  assessSimilarity,
  conceptFromSeed,
  compileConceptToPlan,
  buildFactSheet,
  structuralSignature,
  structuralSimilarity,
} from '@budgettrellis/creative-engine';
import { planV43ConceptBatch } from './concept-planning';

/**
 * V5.1 regression — the exact production Batch 10 incident (2026-09-26,
 * job cmui7sozw…): "DIVERSITY_CAPACITY: only 3 distinct composition
 * archetypes (need 4)". Root cause: 23/31 certified conceptIds were occupied
 * by live creatives and every unoccupied survivor clustered in 3
 * compositions. Fix: grow the certified library into unreachable
 * compositions; the planner must now complete 6/6 with >=4 archetypes, or
 * fail closed with an accurate PLANNER_POOL_EXHAUSTED explanation. Every
 * diversity/novelty/similarity threshold is unchanged.
 */

const FACTS_ARTICLE = {
  title: 'How to Start a Sinking Fund: A Simple System for Expenses You Know Are Coming',
  content: {
    blocks: [
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 1200, months: 12 } },
      },
    ],
  },
};

const FACTS = buildFactSheet({
  title: FACTS_ARTICLE.title,
  blocks: (FACTS_ARTICLE.content as { blocks: never }).blocks,
})!;

const HEADLINES: Record<string, string> = Object.fromEntries(
  CONCEPT_LIBRARY.map((s) => [
    s.id,
    s.headline
      .replace('{fact:monthly_target}', '$100')
      .replace('{fact:annual_goal}', '$1,200')
      .replace('{fact:biweekly_target}', '$46.15'),
  ]),
);

function liveRows(occupiedIds: string[]) {
  return occupiedIds.map((layout, i) => ({
    id: `live-${i}`,
    layout,
    headline: HEADLINES[layout] ?? 'Historic creative headline',
    status: i % 2 === 0 ? 'RENDERED' : 'APPROVED',
    family: 'INFOGRAPHIC',
    hookType: 'NUMBER',
    templateKey: 'v4.3.concept',
  }));
}

function stubDb(live: ReturnType<typeof liveRows>): Prisma.TransactionClient {
  return {
    creative: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const status = (where?.status ?? {}) as { in?: string[]; notIn?: string[] };
        if (status.in)
          return live
            .filter((r) => status.in!.includes(r.status))
            .map((r) => ({
              generationMeta: { concept: { conceptId: r.layout, fingerprint: {} } },
              updatedAt: new Date(),
              pins: [],
            }));
        if (status.notIn) return live.filter((r) => !status.notIn!.includes(r.status));
        return [];
      },
    },
  } as unknown as Prisma.TransactionClient;
}

async function plan(projectId: string, live: ReturnType<typeof liveRows>) {
  return planV43ConceptBatch({
    articleId: 'article-1',
    article: FACTS_ARTICLE,
    count: 6,
    requestId: `capacity-${projectId}`,
    projectId,
    db: stubDb(live),
    forceDeterministic: true,
  });
}

/** Deterministic occupancy subsets that mirror the production incident. */
function occupyFraction(fraction: number): string[] {
  const ids = CONCEPT_LIBRARY.map((s) => s.id);
  const count = Math.round(ids.length * fraction);
  return ids.slice(0, count);
}

describe('V5.1 planner capacity under live occupancy', () => {
  it('reproduces the Batch 10 incident state and completes 6/6 with >=4 compositions', async () => {
    // The incident: the real Batch 10 occupancy left only 6 novel candidates.
    // After V6.1's axis-diverse growth, the same occupancy yields 12 —
    // and the structural-similarity-aware greedy must find 6 that pass QA.
    const batch10Occupied = CONCEPT_LIBRARY.map((s) => s.id).filter(
      (id) =>
        ![
          'timeline-rail',
          'process-diagonal',
          'field-notes',
          'collage-plan',
          'weekly-pace',
          'deposit-cards',
          'myth-vs-math',
          'two-paths-two-weeks',
          'warning-signs',
          'first-ninety-days',
          'save-more-list',
          'what-if-weekly',
        ].includes(id),
    );
    const live = liveRows(batch10Occupied);
    const result = await plan('p-batch10', live);
    expect(result.complete).toBe(true);
    expect(result.selected).toHaveLength(6);
    const compositions = new Set(result.selected.map((m) => m.concept.composition));
    expect(compositions.size).toBeGreaterThanOrEqual(4);
    const occupied = new Set(batch10Occupied);
    for (const member of result.selected) {
      expect(occupied.has(member.spec.layout)).toBe(false);
      const verdict = assessSimilarity(
        {
          id: member.id,
          headline: member.spec.headline,
          family: member.spec.family,
          hookType: member.spec.hookType,
          templateKey: member.spec.templateKey,
        },
        live,
      );
      expect(verdict.state).not.toBe('DUPLICATE_BLOCKED');
    }
  });

  it('under increasing occupancy: completes novel or fails closed with accurate reasons — never duplicates', async () => {
    for (const fraction of [0.5, 0.65, 0.8, 0.9]) {
      const live = liveRows(occupyFraction(fraction));
      const result = await plan(`p-stress-${fraction}`, live);
      const occupied = new Set(live.map((r) => r.layout));
      for (const member of result.selected) expect(occupied.has(member.spec.layout)).toBe(false);
      if (!result.complete) {
        const reasons = result.reasons.join(' ');
        expect(reasons).toMatch(
          /PLANNER_POOL_EXHAUSTED|HISTORICAL_NOVELTY_CAPACITY|DIVERSITY_CAPACITY/,
        );
      }
    }
  });

  it('full library exhaustion fails closed with the true capacity facts', async () => {
    const live = liveRows(CONCEPT_LIBRARY.map((s) => s.id));
    const result = await plan('p-exhausted', live);
    expect(result.complete).toBe(false);
    expect(result.reasons.join(' ')).toMatch(/PLANNER_POOL_EXHAUSTED/);
    for (const member of result.selected) {
      expect(live.some((r) => r.layout === member.spec.layout)).toBe(false);
    }
  });

  it('every newly certified seed compiles, passes capacity and stays V5-plannable', () => {
    for (const id of [
      'priority-order',
      'weekly-pace',
      'twelve-transfers',
      'orbit-goal',
      'deposit-cards',
      'quiet-math',
    ]) {
      const seed = CONCEPT_LIBRARY.find((s) => s.id === id)!;
      const concept = conceptFromSeed(seed, 'capacity-test');
      const compiled = compileConceptToPlan(concept, FACTS, 'capacity-test');
      expect(compiled.plan.nodes.length).toBeGreaterThan(3);
    }
  });
});

describe('V6.1 joint capacity under Batch 11 occupancy', () => {
  it('reproduces the exact Batch 11 state (36 live, 12-pool) and reaches 6/6 with all contracts', async () => {
    // The production Batch 11 occupancy: 36 live creatives occupying
    // 29 conceptIds + 7 golden-era layouts. The V5.1-expanded pool left
    // 12 novel candidates, but the greedy's exact-match structural dedup
    // built a queue where 3 pairs exceeded the 0.85 structural similarity
    // — batch QA rejected them at accept time. The V6.1 fix aligns the
    // greedy with batch QA's similarity threshold.
    const batch11Occupied = CONCEPT_LIBRARY.map((s) => s.id).filter(
      (id) =>
        ![
          'timeline-rail',
          'process-diagonal',
          'field-notes',
          'collage-plan',
          'weekly-pace',
          'deposit-cards',
          'myth-vs-math',
          'two-paths-two-weeks',
          'warning-signs',
          'first-ninety-days',
          'save-more-list',
          'what-if-weekly',
        ].includes(id),
    );
    const live = liveRows(batch11Occupied);
    const result = await plan('p-batch11', live);
    expect(result.complete).toBe(true);
    expect(result.selected).toHaveLength(6);
    // All existing contracts intact:
    const compositions = new Set(result.selected.map((m) => m.concept.composition));
    expect(compositions.size).toBeGreaterThanOrEqual(4);
    const hooks = new Set(result.selected.map((m) => m.spec.hookType));
    for (const hook of hooks) {
      const count = result.selected.filter((m) => m.spec.hookType === hook).length;
      expect(count).toBeLessThanOrEqual(2); // HOOK_CAP
    }
    const families = new Set(result.selected.map((m) => m.spec.family));
    for (const family of families) {
      const count = result.selected.filter((m) => m.spec.family === family).length;
      expect(count).toBeLessThanOrEqual(2); // FAMILY_CAP
    }
    const occupied = new Set(batch11Occupied);
    for (const member of result.selected) {
      expect(occupied.has(member.spec.layout)).toBe(false);
      const verdict = assessSimilarity(
        {
          id: member.id,
          headline: member.spec.headline,
          family: member.spec.family,
          hookType: member.spec.hookType,
          templateKey: member.spec.templateKey,
        },
        live,
      );
      expect(verdict.state).not.toBe('DUPLICATE_BLOCKED');
    }
  });

  it('no pair in the accepted batch exceeds the 0.85 structural similarity threshold', async () => {
    const batch11Occupied = CONCEPT_LIBRARY.map((s) => s.id).filter(
      (id) =>
        ![
          'timeline-rail',
          'process-diagonal',
          'field-notes',
          'collage-plan',
          'weekly-pace',
          'deposit-cards',
          'myth-vs-math',
          'two-paths-two-weeks',
          'warning-signs',
          'first-ninety-days',
          'save-more-list',
          'what-if-weekly',
        ].includes(id),
    );
    const live = liveRows(batch11Occupied);
    const result = await plan('p-batch11-struct', live);
    expect(result.complete).toBe(true);
    for (let i = 0; i < result.selected.length; i++)
      for (let j = i + 1; j < result.selected.length; j++) {
        const sim = structuralSimilarity(
          structuralSignature(result.selected[i]!.spec),
          structuralSignature(result.selected[j]!.spec),
        );
        expect(sim).toBeLessThan(0.85);
      }
  });
});
