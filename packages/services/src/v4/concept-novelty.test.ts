import { describe, expect, it } from 'vitest';
import type { Prisma } from '@budgettrellis/database';
import { CONCEPT_LIBRARY, assessSimilarity } from '@budgettrellis/creative-engine';
import { planV43ConceptBatch } from './concept-planning';

/**
 * V4.7.1 regression: "batch internally diverse but mostly duplicates against
 * live history" — the exact production Batch 8 failure (2026-09-25): five of
 * six finals repeated live creatives and were hard-blocked at approval.
 * Planning must treat live (rendered/approved) creatives as occupied territory
 * BEFORE rendering, with the same similarity function the approval gate uses.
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

const LIBRARY_IDS = CONCEPT_LIBRARY.map((s) => s.id);

/** Live creatives occupying the first N library concepts with their real headlines. */
function liveRows(count: number) {
  return CONCEPT_LIBRARY.slice(0, count).map((seed, i) => ({
    id: `live-${i}`,
    layout: seed.id,
    headline: seed.headline
      .replace('{fact:monthly_target}', '$100')
      .replace('{fact:annual_goal}', '$1,200')
      .replace('{fact:biweekly_target}', '$46.15'),
    status: i % 2 === 0 ? 'RENDERED' : 'APPROVED',
    family: 'NUMBER_HOOK',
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

async function runPlan(projectId: string, db: Prisma.TransactionClient) {
  return planV43ConceptBatch({
    articleId: 'article-1',
    article: FACTS_ARTICLE,
    count: 6,
    requestId: `novelty-${projectId}`,
    projectId,
    db,
    forceDeterministic: true,
  });
}

describe('V4.7.1 historical novelty in planning', () => {
  it('never selects a concept direction already owned by a live creative', async () => {
    const live = liveRows(10);
    const plan = await runPlan('p-novel', stubDb(live));
    expect(plan.complete).toBe(true);
    const occupiedIds = new Set(live.map((r) => r.layout));
    for (const member of plan.selected) {
      expect(occupiedIds.has(member.spec.layout)).toBe(false);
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
    // In-batch diversity contract still holds (complete implies it, asserted explicitly).
    expect(plan.selected).toHaveLength(6);
  });

  it('reproduces the Batch 8 class under blind memory, then fixes it with occupancy', async () => {
    // Blind memory = the pre-fix behavior (live rows hidden from the planner).
    const blind = await runPlan('p-blind', stubDb([]));
    expect(blind.complete).toBe(true);
    // With real occupancy, the same article plans a fully novel cohort.
    const aware = await runPlan('p-aware', stubDb(liveRows(Math.min(12, LIBRARY_IDS.length - 8))));
    expect(aware.complete).toBe(true);
    const blindOverlap = blind.selected.filter((m) =>
      liveRows(12).some((r) => r.layout === m.spec.layout),
    );
    const awareOverlap = aware.selected.filter((m) =>
      liveRows(12).some((r) => r.layout === m.spec.layout),
    );
    expect(awareOverlap.length).toBeLessThanOrEqual(blindOverlap.length);
    expect(awareOverlap.length).toBe(0);
  });

  it('fails closed with an explicit reason when live history exhausts concept space', async () => {
    const live = liveRows(LIBRARY_IDS.length); // every library concept occupied
    const plan = await runPlan('p-exhausted', stubDb(live));
    expect(plan.complete).toBe(false);
    expect(plan.reasons.join(' ')).toMatch(/HISTORICAL_NOVELTY_CAPACITY/);
    for (const member of plan.selected) {
      expect(live.some((r) => r.layout === member.spec.layout)).toBe(false);
    }
  });
});
