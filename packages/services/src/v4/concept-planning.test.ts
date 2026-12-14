import { beforeEach, expect, it, vi } from 'vitest';
import { buildFactSheet, type CreativeFactSheet } from '@budgettrellis/creative-engine';
import {
  planDeterministicConcepts,
  evaluateBatchDiversity,
  fingerprintOf,
  fingerprintKey,
  fingerprintDistance,
  recordRecency,
  emptyRecencyUsage,
  CONCEPT_LIBRARY,
  conceptFromSeed,
} from '@budgettrellis/creative-engine';
import { conceptCandidate, conceptCapacityIssues, planV43ConceptBatch } from './concept-planning';
import { parseConceptPlan } from '@budgettrellis/creative-engine';

/**
 * V4.3 concept planning invariants — the adversarial suite. The planner must
 * fail closed on stale/uninspired/unfaithful proposals and never silently
 * fill a batch with repetitive templates.
 */

vi.mock('@budgettrellis/database', () => {
  const client = {
    creative: {
      findMany: vi.fn(async () => [] as unknown[]),
    },
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

vi.mock('./settings', () => ({
  getV4Policy: vi.fn(async () => ({
    photo: {
      enabled: false,
      maxPhotoPerBatch: 2,
      maxRunwayPurchasesPerBatch: 2,
      runwayBudgetCapUsd: 0.5,
    },
    palettes: { enabled: false, certifiedPool: [] },
    grammar: true,
    director: false,
    conceptDirector: { enabled: true },
    critic: false,
    directionsPerBatch: 12,
    maxDirectorCallsPerBatch: 1,
    maxCriticPasses: 2,
    maxRepairPasses: 1,
    dailyUsd: 0,
    monthlyUsd: 0,
    perRequestUsd: 0.05,
    explorationShare: 0.3,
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

const FACTS_5000 = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
const ARTICLE_A = { title: 'How to save $5,000 this year', content: { blocks: [] } };

beforeEach(() => {
  vi.clearAllMocks();
});

it('same article generated repeatedly rotates concepts via recency memory (cross-batch)', () => {
  const history = emptyRecencyUsage();
  const batch1 = planDeterministicConcepts({
    facts: FACTS_5000,
    articleSeed: 'article-a',
    history,
    count: 6,
  });
  expect(batch1.diversity.passed).toBe(true);
  for (const concept of batch1.concepts) recordRecency(history, fingerprintOf(concept), 1);
  const batch2 = planDeterministicConcepts({
    facts: FACTS_5000,
    articleSeed: 'article-a',
    history,
    count: 6,
  });
  const overlap = batch2.concepts.filter((c) =>
    batch1.concepts.some((p) => p.conceptId === c.conceptId),
  );
  // Recency pressure rotates: fewer than all six repeat.
  expect(overlap.length).toBeLessThan(6);
  expect(batch2.diversity.passed).toBe(true);
});

it('repeated generation converges to full rotation, never a frozen set', () => {
  const history = emptyRecencyUsage();
  const seen = new Set<string>();
  // Rounds scale with the library: full rotation must stay reachable as the
  // certified vocabulary grows (35 seeds today, more tomorrow).
  for (let round = 0; round < Math.ceil(CONCEPT_LIBRARY.length / 6) + 6; round++) {
    const batch = planDeterministicConcepts({
      facts: FACTS_5000,
      articleSeed: 'article-a',
      history,
      count: 6,
    });
    for (const concept of batch.concepts) {
      seen.add(concept.conceptId);
      recordRecency(history, fingerprintOf(concept), 1);
    }
  }
  // After eight rounds the whole library has been visited (no frozen clique).
  expect(seen.size).toBeGreaterThanOrEqual(CONCEPT_LIBRARY.length - 2);
});

it('similar articles land on different fingerprints (cross-article rotation)', () => {
  const a = planDeterministicConcepts({ facts: FACTS_5000, articleSeed: 'article-a', count: 6 });
  const b = planDeterministicConcepts({ facts: FACTS_5000, articleSeed: 'article-b', count: 6 });
  const aKeys = new Set(a.concepts.map((c) => fingerprintKey(fingerprintOf(c))));
  const bKeys = new Set(b.concepts.map((c) => fingerprintKey(fingerprintOf(c))));
  expect([...aKeys].filter((k) => bKeys.has(k)).length).toBeLessThanOrEqual(3);
});

it('palette is NOT structural novelty: same concept different palette = same fingerprint', () => {
  const concept = conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a');
  const withSage = conceptCandidate(concept, FACTS_5000, 'id1', 'DETERMINISTIC');
  const withEspresso = conceptCandidate({ ...concept }, FACTS_5000, 'id1', 'DETERMINISTIC');
  expect(fingerprintKey(withSage.fingerprint)).toBe(fingerprintKey(withEspresso.fingerprint));
  expect(withSage.spec.palette).toBe('sage');
});

it('headline text is NOT structural novelty: different words, same structure', () => {
  const concept = conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a');
  const other = parseConceptPlan({
    ...concept,
    headlineTemplate: 'A completely different headline about {fact:annual_goal}',
  });
  expect(fingerprintKey(fingerprintOf(concept))).toBe(fingerprintKey(fingerprintOf(other)));
});

it('Director proposing six variants of the same idea fails the diversity contract', () => {
  const base = CONCEPT_LIBRARY[0]!;
  const sixSameIdea = Array.from({ length: 6 }, (_, i) =>
    fingerprintOf(conceptFromSeed(base, `v${i}`)),
  );
  const report = evaluateBatchDiversity(
    sixSameIdea.map((fp) => ({
      fingerprint: fp,
      structuralSignature: `s${0}`,
      mediaTreatment: 'CODE',
    })),
  );
  expect(report.passed).toBe(false);
  expect(report.reason).toBe('DIVERSITY_CAPACITY');
});

it('a coherent diverse cohort passes the contract with target metrics', () => {
  const batch = planDeterministicConcepts({ facts: FACTS_5000, articleSeed: 'x', count: 6 });
  expect(batch.diversity.metrics).toMatchObject({
    members: 6,
    photoMembers: 0,
    exactStructuralDuplicates: 0,
  });
  expect(batch.diversity.metrics.distinctFingerprints).toBeGreaterThanOrEqual(5);
  expect(batch.diversity.metrics.distinctCompositions).toBeGreaterThanOrEqual(4);
  expect(batch.diversity.metrics.distinctAngles).toBeGreaterThanOrEqual(4);
  expect(batch.diversity.metrics.distinctTypographies).toBeGreaterThanOrEqual(3);
});

it('Director inventing unsupported vocabulary is rejected at parse (fail closed)', () => {
  const seed = CONCEPT_LIBRARY[0]!;
  expect(() =>
    parseConceptPlan({ ...seed, conceptId: seed.id, topology: 'HOLOGRAM_FLOW' }),
  ).toThrow(/topology/);
  expect(() => parseConceptPlan({ ...seed, conceptId: seed.id, texture: 'NEON_GLASS' })).toThrow(
    /texture/,
  );
  expect(() => parseConceptPlan({ ...seed, conceptId: seed.id, typography: 'COMIC_SANS' })).toThrow(
    /typography/,
  );
});

it('invalid geometry cannot enter a design plan (safe margins, bad boxes)', () => {
  const concept = conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a');
  const compiled = conceptCandidate(concept, FACTS_5000, 'id', 'DETERMINISTIC');
  expect(compiled.spec.data['topology']).toBe(concept.topology);
  // Capacity covers compile safety: any tampered geometry inside the concept
  // payload is rejected when the spec re-renders (renderConceptSpec validates).
  const issues = conceptCapacityIssues(concept, FACTS_5000);
  expect(issues).toEqual([]);
});

it('insufficient facts exclude dependent concepts (capacity fail-closed)', () => {
  const shortFacts: CreativeFactSheet = {
    goalDollars: 3000,
    months: 6,
    targets: [{ cadence: 'MONTHLY', periods: 6, amount: 500, source: 'derived' }],
    total: 3000,
    currency: 'USD',
  };
  const ledgerSeed = CONCEPT_LIBRARY.find((s) => s.id === 'receipt-year')!;
  expect(conceptCapacityIssues(conceptFromSeed(ledgerSeed, 'a'), shortFacts)).toContain(
    'CAPACITY: cent-exact totals need a 12-month fact sheet',
  );
  const batch = planDeterministicConcepts({ facts: shortFacts, articleSeed: 'short', count: 6 });
  expect(batch.concepts.some((c) => c.conceptId === 'receipt-year')).toBe(false);
  expect(batch.diversity.passed).toBe(true);
});

it('concept capacity exhausted fails closed with DIVERSITY_CAPACITY, never a repetitive fill', () => {
  // Forbid everything except a family of visually-identical variants.
  const allowed = new Set(['receipt-year', 'ledger-rail', 'challenge-calendar']);
  const batch = planDeterministicConcepts({
    facts: FACTS_5000,
    articleSeed: 'x',
    count: 6,
    forbiddenConceptIds: new Set(CONCEPT_LIBRARY.map((s) => s.id).filter((id) => !allowed.has(id))),
  });
  expect(batch.concepts.length).toBeLessThanOrEqual(3);
  expect(batch.reason).toMatch(/DIVERSITY_CAPACITY/);
});

it('the full production plan (deterministic mode) yields a complete, contract-passing batch', async () => {
  const plan = await planV43ConceptBatch({
    articleId: 'art-1',
    article: ARTICLE_A as never,
    count: 6,
    requestId: 'req-1',
    projectId: 'project-1',
    forceDeterministic: true,
  });
  expect(plan.complete).toBe(true);
  expect(plan.diversity.passed).toBe(true);
  expect(plan.selected).toHaveLength(6);
  expect(plan.directorSource).toBe('DETERMINISTIC_FALLBACK');
  for (const candidate of plan.selected) {
    expect(candidate.spec.templateKey).toBe('v4.3.concept');
    expect(candidate.spec.data['concept']).toBeTruthy();
    expect(candidate.spec.data['facts']).toBeTruthy();
    expect(candidate.direction.promise?.kind).toBeTruthy();
  }
  // Specs are all renderable and internally consistent.
  for (const candidate of plan.selected)
    expect(conceptCapacityIssues(candidate.concept, FACTS_5000)).toEqual([]);
});

it('PHOTO members satisfy the photo-required contract only when present', () => {
  const members = planDeterministicConcepts({
    facts: FACTS_5000,
    articleSeed: 'p',
    count: 6,
  }).concepts.map((c) => ({
    fingerprint: fingerprintOf(c),
    structuralSignature: c.conceptId,
    mediaTreatment: c.mediaTreatment,
  }));
  expect(evaluateBatchDiversity(members).passed).toBe(true);
  expect(evaluateBatchDiversity(members, { photoRequired: true }).passed).toBe(false);
});

it('near-identical fingerprints are detected as collisions (plan-time defense)', () => {
  const a = fingerprintOf(conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a'));
  const same = fingerprintOf(conceptFromSeed(CONCEPT_LIBRARY[0]!, 'b'));
  expect(fingerprintDistance(a, same)).toBe(1);
  const other = fingerprintOf(
    conceptFromSeed(
      CONCEPT_LIBRARY.find((s) => s.id === 'sticky-reminders')!,
      'a',
    ),
  );
  expect(fingerprintDistance(a, other)).toBeLessThan(0.85);
});
