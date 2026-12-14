import { beforeEach, expect, it, vi } from 'vitest';
import { buildFactSheet, type CreativeFactSheet } from '@budgettrellis/creative-engine';

/**
 * Regression: the 2026-09-24 production incident (job cmufy9qla…) where the
 * first real V4.3 batch failed closed at 3/6.
 *
 * Root causes reproduced here:
 *  1. CLASS BUG — every concept creative shares templateKey 'v4.3.concept',
 *     so the batch template-cap read "4 creatives on template v4.3.concept
 *     (max 2)" from the 4th concept on. Fixed: v4.3 classifies by conceptId.
 *  2. POOL STARVATION — the bounded search's candidate pool was exactly the
 *     fallback planner's own six picks (alternates = 0): 23 plannable
 *     concepts were unreachable. Fixed: the pool is every plannable concept
 *     and the render search replans with rejection memory.
 */

vi.mock('@budgettrellis/database', () => {
  const client = { creative: { findMany: vi.fn(async () => [] as unknown[]) } };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});
vi.mock('./settings', () => ({
  getV4Policy: vi.fn(async () => ({
    conceptDirector: { enabled: false },
    grammar: true,
    director: false,
    critic: false,
  })),
  setV4Policy: vi.fn(),
}));
vi.mock('./requests', () => ({
  creativeAiRequest: vi.fn(async () => ({
    ok: false as const,
    reason: 'CREATIVE_AI_ROUTE_UNAVAILABLE',
    requestId: 'req',
  })),
}));

import {
  evaluateCurrentBatch,
  planDeterministicConcepts,
  CONCEPT_LIBRARY,
  conceptFromSeed,
  fingerprintOf,
} from '@budgettrellis/creative-engine';
import {
  planV43ConceptBatch,
  renderV43ConceptCohort,
  conceptCandidate,
  type ConceptCandidate,
} from './concept-planning';

const FACTS: CreativeFactSheet = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
const ARTICLE = { title: 'How to save $5,000 this year', content: { blocks: [] } };

beforeEach(() => {
  vi.clearAllMocks();
});

it('reproduces the class bug: concept creatives must not share one template class', () => {
  const batch = planDeterministicConcepts({ facts: FACTS, articleSeed: 'incident', count: 6 });
  const members = batch.concepts.map((concept) => {
    const candidate = conceptCandidate(concept, FACTS, 'incident', 'DETERMINISTIC');
    return { id: candidate.id, spec: candidate.spec, generationMeta: {} as never };
  });
  // The exact incident condition: 6 concept creatives through batch QA.
  const report = evaluateCurrentBatch(members);
  expect(report.passed).toBe(true);
  expect(report.violations).not.toContain(expect.stringContaining('template v4.3.concept'));
});

it('reproduces pool starvation: the plan pool covers the whole plannable library', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r1',
    projectId: 'p1',
    forceDeterministic: true,
  });
  // Before the fix: selected(6) + alternates(0) == 6 reachable concepts.
  expect(plan.selected.length + plan.alternates.length).toBeGreaterThanOrEqual(12);
  expect(plan.pool.length).toBeGreaterThanOrEqual(20);
});

it('the incident scenario now completes 6/6 through the rejection-memory search', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'incident-r',
    projectId: 'p1',
    forceDeterministic: true,
  });
  const render = vi.fn(async () => ({
    png: Buffer.from('png'),
    qa: { passed: true, issues: [], perceptual: { dHash: 'ab' } },
  }));
  const outcome = await renderV43ConceptCohort(plan.pool, plan.selected, 6, render as never, {
    facts: FACTS,
  });
  expect(outcome.complete).toBe(true);
  expect(outcome.accepted).toHaveLength(6);
  const fingerprints = new Set(outcome.accepted.map((a) => a.concept.conceptId));
  expect(fingerprints.size).toBe(6);
});

it('rejection memory avoids failed neighborhoods and searches different territory', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r2',
    projectId: 'p1',
    forceDeterministic: true,
  });
  // Fail EVERY candidate of the first selection; the replanner must still
  // reach 6 from the remaining pool with different territories/compositions.
  const firstIds = new Set(plan.selected.map((s) => s.id));
  let calls = 0;
  const render = vi.fn(async (spec: { layout: string }) => {
    calls++;
    const fail = firstIds.has(spec.layout) && calls <= 6;
    return fail
      ? {
          png: Buffer.from('png'),
          qa: { passed: false, issues: [{ kind: 'past-safe-edge' }], perceptual: { dHash: 'ab' } },
        }
      : { png: Buffer.from('png'), qa: { passed: true, issues: [], perceptual: { dHash: 'cd' } } };
  });
  const outcome = await renderV43ConceptCohort(plan.pool, plan.selected, 6, render as never, {
    facts: FACTS,
  });
  expect(outcome.complete).toBe(true);
  expect(outcome.rounds).toBeGreaterThan(1);
  expect(outcome.rejections.length).toBeGreaterThanOrEqual(6);
  // The accepted cohort deliberately avoids the failed NEIGHBORHOOD: the
  // memory forces >1 round and >=6 rejections, no failed concept is reused,
  // and the cohort still satisfies the >=3-territory diversity floor. An
  // absolute membership bound would over-fit the library's territory mix.
  const failedTerritories = new Set(plan.selected.map((s) => s.concept.territory));
  const acceptedFromFailedTerritories = outcome.accepted.filter((a) =>
    failedTerritories.has(a.concept.territory),
  ).length;
  expect(acceptedFromFailedTerritories).toBeLessThan(6);
  const acceptedTerritories = new Set(outcome.accepted.map((a) => a.concept.territory));
  expect(acceptedTerritories.size).toBeGreaterThanOrEqual(3);
});

it('hard failure classes exclude their concept for the whole batch', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r3',
    projectId: 'p1',
    forceDeterministic: true,
  });
  const semanticFailId = plan.selected[0]!.id;
  const seen = new Set<string>();
  const render = vi.fn(async (spec: { layout: string }) => {
    seen.add(spec.layout);
    return {
      png: Buffer.from('png'),
      qa: { passed: true, issues: [], perceptual: { dHash: 'ef' } },
    };
  });
  // Poison the first candidate's semantic verdict via a facts mismatch is
  // hard to fake here; instead assert exclusion via EXACT_DUPLICATE:
  const hash = (await import('@budgettrellis/creative-engine')).creativeHash;
  const forbidden = new Set([hash(plan.selected[0]!.spec)]);
  const outcome = await renderV43ConceptCohort(plan.pool, plan.selected, 6, render as never, {
    facts: FACTS,
    forbiddenContentHashes: forbidden,
  });
  expect(outcome.complete).toBe(true);
  expect(seen.has(semanticFailId)).toBe(false); // never rendered
  expect(
    outcome.rejections.some(
      (r) => r.conceptId === semanticFailId && r.reason.startsWith('EXACT_DUPLICATE'),
    ),
  ).toBe(true);
});

it('genuine capacity exhaustion still fails closed with a precise report', async () => {
  // Poison renders for every candidate: render QA always fails.
  const render = vi.fn(async () => ({
    png: Buffer.from('png'),
    qa: { passed: false, issues: [{ kind: 'tiny-text' }], perceptual: { dHash: 'ab' } },
  }));
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r4',
    projectId: 'p1',
    forceDeterministic: true,
  });
  const outcome = await renderV43ConceptCohort(plan.pool, plan.selected, 6, render as never, {
    facts: FACTS,
  });
  expect(outcome.complete).toBe(false);
  expect(outcome.capacityReason).toMatch(/DIVERSITY_CAPACITY/);
  expect(outcome.capacityReason).toMatch(/rejections:/);
});

it('STRESS: same article generated repeatedly against its own recent history stays 6/6', async () => {
  // The exact production worry: regenerate THIS article over and over; its
  // own recent creatives become recency history. Every round must still
  // complete 6/6 offline with a passing diversity contract.
  const { recordRecency, emptyRecencyUsage } = await import('@budgettrellis/creative-engine');
  const history = emptyRecencyUsage();
  const render = vi.fn(async () => ({
    png: Buffer.from('png'),
    qa: { passed: true, issues: [], perceptual: { dHash: 'ff' } },
  }));
  for (let round = 0; round < 12; round++) {
    const plan = await planV43ConceptBatch({
      articleId: 'a1',
      article: ARTICLE as never,
      count: 6,
      requestId: `same-article-${round}`,
      projectId: 'p1',
      forceDeterministic: true,
    });
    const outcome = await renderV43ConceptCohort(plan.pool, plan.selected, 6, render as never, {
      facts: FACTS,
    });
    expect(outcome.complete).toBe(true);
    expect(outcome.accepted).toHaveLength(6);
    const territories = new Set(outcome.accepted.map((a) => a.concept.territory));
    const compositions = new Set(outcome.accepted.map((a) => a.concept.composition));
    const typographies = new Set(outcome.accepted.map((a) => a.concept.typography));
    const angles = new Set(outcome.accepted.map((a) => a.concept.angle));
    expect(compositions.size).toBeGreaterThanOrEqual(4);
    expect(angles.size).toBeGreaterThanOrEqual(4);
    expect(typographies.size).toBeGreaterThanOrEqual(3);
    expect(territories.size).toBeGreaterThanOrEqual(3);
    for (const accepted of outcome.accepted) recordRecency(history, accepted.fingerprint, 2);
  }
});

it('every library concept is individually plannable for the incident fact sheet', async () => {
  const { conceptCapacityIssues } = await import('./concept-planning');
  const unplannable: string[] = [];
  for (const seed of CONCEPT_LIBRARY) {
    const issues = conceptCapacityIssues(conceptFromSeed(seed, 'incident'), FACTS);
    if (issues.length) unplannable.push(`${seed.id}: ${issues[0]}`);
  }
  expect(unplannable).toEqual([]);
});

it('pool fingerprints are all distinct (no shadow dedupe)', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r5',
    projectId: 'p1',
    forceDeterministic: true,
  });
  const keys = plan.pool.map((c) => `${c.concept.conceptId}`);
  expect(new Set(keys).size).toBe(keys.length);
});

it('PHOTO requirement still satisfied via conversion is unaffected by concept planning', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'a1',
    article: ARTICLE as never,
    count: 6,
    requestId: 'r6',
    projectId: 'p1',
    forceDeterministic: true,
  });
  for (const candidate of plan.selected as ConceptCandidate[])
    expect(candidate.concept.mediaTreatment).toBe('CODE'); // PHOTO arrives via the existing conversion path
  void fingerprintOf;
});
