/**
 * V4.3 CONCEPT PLANNING — the production path between the article fact sheet
 * and the deterministic design renderer.
 *
 * Flow: ARTICLE FACTS → CREATIVE ANGLES/VISUAL CONCEPTS (Director as art
 * director when enabled; otherwise the deterministic concept planner) →
 * DIVERSITY PLANNER (fingerprint contract + recency memory + cross-article
 * rotation) → STRUCTURED DESIGN PLAN (compiler) → DETERMINISTIC RENDERER →
 * HARD QA (render/math/semantic/similarity, unchanged) → BATCH DIVERSITY QA
 * → HUMAN REVIEW.
 *
 * The Director never emits HTML and never invents money: its output is a
 * validated ConceptPlan whose every number resolves from the fact sheet.
 */
import { createHash } from 'node:crypto';
import { getDb, type Prisma } from '@budgettrellis/database';
import { fingerprint as hashObject, factDictionary } from './contracts';
import {
  compileConceptToPlan,
  selectRelationshipScene,
  factView,
  parseConceptPlan,
  conceptTerritoryCoherent,
  planDeterministicConcepts,
  TOPOLOGY_PROMISES,
  fingerprintOf,
  fingerprintKey,
  evaluateBatchDiversity,
  fingerprintDistance,
  recencyPenalty,
  emptyRecencyUsage,
  recordRecency,
  type ConceptPlan,
  type RecencyUsage,
  type DiversityReport,
  CONCEPT_LIBRARY,
  conceptFromSeed,
  SEED_PROMISE_CADENCE,
  evaluateVisualQuality,
} from '@budgettrellis/creative-engine';
import {
  structuralSignature,
  structuralSimilarity,
  creativeHash,
  evaluateCurrentBatch,
  validateCreativeSemanticReadiness,
  assessSimilarity,
  type CreativeSpec,
  type CreativeFactSheet,
} from '@budgettrellis/creative-engine';
import { creativeAiRequest } from './requests';
import { getV4Policy } from './settings';
import { HISTORY_STATUSES } from '../creative-state';
import { factSheetFor } from '../creative-state';

// ---------------------------------------------------------------------------
// Recency memory — project-wide, published pins weighted stronger
// ---------------------------------------------------------------------------

/**
 * V4.4 destination honesty: the CTA type must match what the article
 * actually contains — the curiosity gap may never promise what the
 * destination lacks. Deterministic, from the article's own blocks.
 */
export function validateCtaDestination(
  ctaType: string | undefined,
  facts: CreativeFactSheet | null,
  articleBlocks: readonly { type: string }[],
): string[] {
  if (!ctaType) return [];
  const issues: string[] = [];
  const hasCalculator = articleBlocks.some((b) => b.type === 'calculator' || b.type === 'example');
  const hasMonthsBreakdown = facts !== null && facts.months > 0;
  switch (ctaType) {
    case 'USE_CALCULATOR':
      if (!hasCalculator)
        issues.push('DESTINATION: article exposes no calculator for a Use-the-calculator CTA');
      break;
    case 'YEAR_MAP':
    case 'MONTHLY_PLAN':
    case 'FULL_BREAKDOWN':
      if (!hasMonthsBreakdown)
        issues.push('DESTINATION: article has no month-by-month breakdown to show');
      break;
    default:
      break;
  }
  return issues;
}

export async function conceptRecencyHistory(
  projectId: string,
  db: Prisma.TransactionClient = getDb(),
): Promise<RecencyUsage> {
  const usage = emptyRecencyUsage();
  try {
    const rows = await db.creative.findMany({
      where: {
        projectId,
        // Live creatives awaiting review still own their direction on the
        // feed — the authoritative approval gate compares against every
        // non-historical status, so recency memory must see the same set.
        status: { in: ['APPROVED', 'SUPERSEDED', 'RENDERED'] },
        updatedAt: { gte: new Date(Date.now() - 60 * 86_400_000) },
      },
      select: { generationMeta: true, updatedAt: true, pins: { select: { id: true } } },
      take: 300,
      orderBy: { updatedAt: 'desc' },
    });
    for (const row of rows) {
      const concept = (
        row.generationMeta as { concept?: { fingerprint?: Record<string, string> } | null } | null
      )?.concept?.fingerprint;
      if (!concept) continue;
      const ageDays = (Date.now() - row.updatedAt.getTime()) / 86_400_000;
      const decay = Math.pow(0.5, ageDays / 14); // two-week half-life
      // The immediately preceding batch (last 48h) is what the feed just
      // saw — its concepts get an extra boost so the NEXT article rotates.
      const recentBatch = ageDays <= 2 ? 3 : 1;
      const weight = (row.pins.length > 0 ? 2 : 1) * recentBatch * decay;
      recordRecency(usage, concept as never, weight);
    }
  } catch {
    /* recency memory is best-effort; planning never crashes on it */
  }
  return usage;
}

/** Concept ids recently published as pins — hard-avoided for a while. */
export async function recentlyPublishedConceptIds(
  projectId: string,
  db: Prisma.TransactionClient = getDb(),
): Promise<Set<string>> {
  try {
    const rows = await db.creative.findMany({
      where: {
        projectId,
        pins: { some: {} },
        updatedAt: { gte: new Date(Date.now() - 21 * 86_400_000) },
      },
      select: { generationMeta: true },
      take: 100,
    });
    return new Set(
      rows
        .map(
          (r) =>
            (r.generationMeta as { concept?: { conceptId?: string } | null } | null)?.concept
              ?.conceptId,
        )
        .filter((id): id is string => Boolean(id)),
    );
  } catch {
    return new Set();
  }
}

export interface LiveConceptOccupancy {
  /** Concept ids (spec.layout) owned by live creatives — hard-occupied. */
  conceptIds: Set<string>;
  /** Live headlines — used for pre-render semantic-similarity exclusion. */
  peers: {
    id: string;
    headline: string;
    family: string;
    hookType?: string;
    templateKey?: string;
  }[];
}

/**
 * The authoritative current-similarity gate compares a candidate against
 * EVERY live project creative (status not in history). Planning must treat
 * that territory as occupied BEFORE rendering, not discover it at approval.
 * Batch 8 (2026-09-25) rendered five exact concept/headline repeats of live
 * batches because recency memory only counted APPROVED rows and the only
 * hard exclusion covered pinned concepts.
 */
export async function liveConceptOccupancy(
  projectId: string,
  db: Prisma.TransactionClient = getDb(),
): Promise<LiveConceptOccupancy> {
  try {
    const rows = await db.creative.findMany({
      where: { projectId, status: { notIn: [...HISTORY_STATUSES] } },
      select: {
        id: true,
        layout: true,
        headline: true,
        family: true,
        hookType: true,
        templateKey: true,
      },
      take: 300,
      orderBy: { updatedAt: 'desc' },
    });
    const conceptIds = new Set(rows.map((r) => r.layout).filter((id): id is string => Boolean(id)));
    return {
      conceptIds,
      peers: rows
        .filter((r) => typeof r.headline === 'string' && r.headline.trim().length > 0)
        .map((r) => ({
          id: r.id,
          headline: r.headline,
          family: r.family || 'UNSPECIFIED',
          hookType: r.hookType ?? undefined,
          templateKey: r.templateKey ?? undefined,
        })),
    };
  } catch {
    return { conceptIds: new Set(), peers: [] };
  }
}

// ---------------------------------------------------------------------------
// Concept → spec + direction (downstream pipeline compatibility)
// ---------------------------------------------------------------------------

const TOPOLOGY_FAMILY: Record<string, CreativeSpec['family']> = {
  PROCESS: 'STEP_BY_STEP',
  LEDGER: 'TABLE',
  COMPARISON: 'COMPARISON',
  DECISION: 'COMPARISON',
  EQUATION: 'CALCULATOR',
  PROGRESS: 'INFOGRAPHIC',
  CALENDAR: 'SAVINGS_CHALLENGE',
  STATS: 'NUMBER_HOOK',
  QUOTE: 'MINIMAL_TYPOGRAPHY',
  WORKSHEET: 'CHECKLIST',
  CHECKLIST: 'CHECKLIST',
  TIMELINE: 'TABLE',
};
const ANGLE_HOOK: Record<string, CreativeDirectionLike['hookType']> = {
  SURPRISING_NUMBER: 'NUMBER',
  MISTAKE_TO_AVOID: 'WARNING',
  SIMPLE_PROCESS: 'HOW_TO',
  COMPARISON: 'COMPARISON',
  CHALLENGE: 'CHALLENGE',
  CHECKLIST: 'LIST',
  DECISION: 'COMPARISON',
  TIMELINE: 'HOW_TO',
  OUTCOME: 'BENEFIT',
  MYTH_FACT: 'CURIOSITY',
  QUICK_REFERENCE: 'LIST',
  QUESTION: 'QUESTION',
  TRANSFORMATION: 'PROBLEM',
  MINI_WORKSHEET: 'HOW_TO',
  RULE_OF_THUMB: 'BENEFIT',
  CALENDAR_PLAN: 'HOW_TO',
  MILESTONE_PLAN: 'BENEFIT',
  BEFORE_AFTER: 'COMPARISON',
  WHAT_IF: 'QUESTION',
  VISUAL_CALCULATOR: 'NUMBER',
};

interface CreativeDirectionLike {
  id: string;
  hookType: string;
  promise?: { kind: string; cadence: string; factIds: string[]; progress?: string };
  creativeIntent: string;
  headlineTemplate: string;
  supportingFactIds: string[];
  informationPattern: string;
  density: string;
  backgroundMode: 'CODE' | 'PHOTO';
  cta: string;
}

export interface ConceptCandidate {
  id: string;
  spec: CreativeSpec;
  direction: CreativeDirectionLike;
  concept: ConceptPlan;
  fingerprint: ReturnType<typeof fingerprintOf>;
  structuralSignature: string;
  source: 'AI_DIRECTOR' | 'DETERMINISTIC';
  compilerReason?: string;
  compilerRejection?: { reason: string; specHash: string; structuralSignature: string };
}

/** Compile a validated concept into a pipeline-compatible candidate. */
export function conceptCandidate(
  concept: ConceptPlan,
  facts: CreativeFactSheet,
  articleIdentity: string,
  source: 'AI_DIRECTOR' | 'DETERMINISTIC',
  options: { compiler?: 'legacy' } = {},
): ConceptCandidate {
  const compiled = compileConceptToPlan(concept, facts, articleIdentity);
  const promise = TOPOLOGY_PROMISES[concept.topology] ?? TOPOLOGY_PROMISES['PROCESS']!;
  const spec: CreativeSpec = {
    family: TOPOLOGY_FAMILY[concept.topology] ?? 'INFOGRAPHIC',
    hookType: (ANGLE_HOOK[concept.angle] ?? 'NUMBER') as CreativeSpec['hookType'],
    templateKey: 'v4.3.concept',
    layout: concept.conceptId,
    headline: compiled.copy.headline,
    subtitle: compiled.copy.note ?? concept.visualMetaphor.slice(0, 140),
    // Salt-varied CTA synonym: the same concept returning for a different
    // article changes its call to action, not just its numbers.
    cta: varyCta(concept.ctaTemplate, articleIdentity),
    palette: 'sage',
    data: {
      recipeId: 'v4.3.concept',
      grammarVersion: 'concept-grammar@v4.3',
      visualMode: 'CODE',
      visualStrategy: `CONCEPT_${concept.topology}`,
      density: concept.densityClass,
      topology: concept.topology,
      composition: concept.composition,
      conceptSalt: articleIdentity.slice(0, 24),
      concept,
      facts,
    },
  };
  const relationship =
    options.compiler === 'legacy'
      ? { reason: 'EXPLICIT_LEGACY' }
      : selectRelationshipScene(concept, facts);
  if ('selection' in relationship && relationship.selection)
    spec.data.relationshipScene = relationship.selection;
  const signature = structuralSignature(spec);
  return {
    id: concept.conceptId,
    spec,
    direction: {
      id: concept.conceptId.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'concept',
      hookType: ANGLE_HOOK[concept.angle] ?? 'NUMBER',
      promise: {
        kind: promise.kind,
        cadence:
          (SEED_PROMISE_CADENCE[concept.conceptId] as typeof promise.cadence) ?? promise.cadence,
        factIds: promise.factIds.filter((id) => id in factDictionary(facts)),
        ...('progress' in promise ? { progress: promise.progress as 'ILLUSTRATIVE' } : {}),
      },
      creativeIntent: concept.visualMetaphor.slice(0, 100),
      headlineTemplate: concept.headlineTemplate,
      supportingFactIds: conceptBoundFactIds(concept, facts),
      informationPattern: 'editorial',
      density: concept.densityClass,
      backgroundMode: 'CODE',
      cta: concept.ctaTemplate,
    },
    concept,
    fingerprint: {
      ...fingerprintOf(concept, { structuralSignature: signature.signatureHash }),
      ...(spec.data.relationshipScene
        ? { compositionArchetype: signature.compositionArchetype }
        : {}),
    },
    structuralSignature: signature.signatureHash,
    source,
    compilerReason: relationship.reason,
  };
}

/** A fallback is a fresh variant, never a changed spec carrying old render evidence. */
function legacyCandidate(candidate: ConceptCandidate, rejectionReason?: string): ConceptCandidate {
  const data = { ...candidate.spec.data };
  delete data.relationshipScene;
  const spec = { ...candidate.spec, data };
  const signature = structuralSignature(spec);
  return {
    ...candidate,
    spec,
    structuralSignature: signature.signatureHash,
    fingerprint: fingerprintOf(candidate.concept, { structuralSignature: signature.signatureHash }),
    compilerReason: 'RELATIONSHIP_REJECTED_LEGACY_RETRY',
    ...(rejectionReason
      ? {
          compilerRejection: {
            reason: rejectionReason,
            specHash: creativeHash(candidate.spec),
            structuralSignature: candidate.structuralSignature,
          },
        }
      : {}),
  };
}

/** Both render identities are bounded by the existing candidate pool. Palette
 * is read from the final assigned spec, including each legacy fallback. */
export function conceptCandidateHashes(candidates: readonly ConceptCandidate[]): string[] {
  return [
    ...new Set(
      candidates.flatMap((candidate) => {
        const hashes = [creativeHash(candidate.spec)];
        if (candidate.spec.data.relationshipScene) {
          const data = { ...candidate.spec.data };
          delete data.relationshipScene;
          hashes.push(creativeHash({ ...candidate.spec, data }));
        }
        return hashes;
      }),
    ),
  ];
}

const CTA_SYNONYMS: Record<string, string[]> = {
  'See the full breakdown': [
    'Read the full breakdown',
    'See every line of the year',
    'Open the full breakdown',
  ],
  'Open the simple system': [
    'See the simple system',
    'Start the simple system',
    'Get the simple system',
  ],
  'See the dashboard math': [
    'See the full dashboard',
    'Check the dashboard math',
    'Open the dashboard',
  ],
  'Copy the five notes': ['Steal the five notes', 'See the five notes', 'Start with note one'],
  'Get the worksheet': ['See the worksheet', 'Fill in the worksheet', 'Print the worksheet'],
  'Read the editorial plan': ['See the editorial plan', 'Read the full plan', 'Open the plan'],
  'Read the feature': ['See the feature', 'Read the full feature', 'Open the feature'],
  'Compare both rhythms': [
    'See both rhythms side by side',
    'Compare the rhythms',
    'Pick your rhythm',
  ],
  'See why it works': ['Read why it works', 'See the reasoning', 'Learn why it works'],
  'See the calculation': ['See the full calculation', 'Check the math', 'Read the calculation'],
  'Track the checkpoints': ['See the checkpoints', 'Set your checkpoints', 'Track the milestones'],
  'Walk the timeline': ['See the full timeline', 'Walk the whole path', 'View the timeline'],
  'See the calendar plan': [
    'See the full calendar',
    'Open the calendar plan',
    'See all twelve months',
  ],
  'Take the challenge': ['See the challenge rules', 'Start the challenge', 'Join the challenge'],
  'See the three moves': ['See all three moves', 'Start with move one', 'Read the three moves'],
  'Read the routine': ['See the full routine', 'Steal the routine', 'Start the routine'],
  'Compare the two': ['See them side by side', 'Compare both options', 'Weigh the two'],
  'Print the checklist': ['See the checklist', 'Copy the checklist', 'Start checking'],
  'See the real math': ['Read the real math', 'See the actual math', 'See the truth'],
  'Fix the order': ['See the fix', 'Read the correction', 'Change the order'],
  'See the after': ['See the full after', 'Read the transformation', 'See what changes'],
  'See the answer': ['Read the answer', 'See the full answer', 'Get the answer'],
  'Adopt the rule': ['See the rule', 'Read the rule', 'Apply the rule'],
  'Save the reference': ['See the full reference', 'Keep the reference', 'Screenshot the plan'],
  'See the full plan': ['Read the full plan', 'Open the full plan', 'See the whole plan'],
  'Read the notes': ['See the field notes', 'Read every note', 'Open the notes'],
  'Build your version': ['See how to build it', 'Start your version', 'Build your own'],
  'Set your milestones': ['See the milestones', 'Set four milestones', 'Plan the milestones'],
};
function varyCta(cta: string, salt: string): string {
  const variants = CTA_SYNONYMS[cta];
  if (!variants?.length) return cta;
  const index = createHash('sha256').update(`cta:${salt}`).digest()[0]! % (variants.length + 1);
  return index === 0 ? cta : variants[index - 1]!;
}

function conceptBoundFactIds(concept: ConceptPlan, facts: CreativeFactSheet): string[] {
  const view = factView(facts);
  return [...new Set(concept.factBindings.map((b) => b.ref))].filter(
    (ref) =>
      view.display[ref] !== undefined &&
      [
        'annual_goal',
        'monthly_target',
        'biweekly_target',
        'weekly_target',
        'daily_target',
      ].includes(ref),
  );
}

// ---------------------------------------------------------------------------
// Concept capacity — what this article's facts can support
// ---------------------------------------------------------------------------

export function conceptCapacityIssues(concept: ConceptPlan, facts: CreativeFactSheet): string[] {
  const issues = [...conceptTerritoryCoherent(concept)];
  if (['LEDGER', 'CALENDAR', 'EQUATION'].includes(concept.topology) && facts.months !== 12)
    issues.push('CAPACITY: cent-exact totals need a 12-month fact sheet');
  const view = factView(facts);
  for (const binding of concept.factBindings)
    if (view.display[binding.ref] === undefined)
      issues.push(`CAPACITY: fact ${binding.ref} unavailable for this article`);
  for (const template of [
    concept.headlineTemplate,
    concept.ctaTemplate,
    ...(concept.noteTemplate ? [concept.noteTemplate] : []),
  ])
    for (const match of template.matchAll(/\{fact:([a-z_]+)\}/g))
      if (view.display[match[1] as never] === undefined)
        issues.push(`CAPACITY: template fact ${match[1]} unavailable`);
  try {
    compileConceptToPlan(concept, facts, 'capacity-check');
  } catch (error) {
    issues.push(`CAPACITY: ${(error as Error).message}`);
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Batch planning (deterministic core + optional Director enrichment)
// ---------------------------------------------------------------------------

export interface ConceptBatchPlan {
  selected: ConceptCandidate[];
  complete: boolean;
  reasons: string[];
  candidateHashes: string[];
  alternates: ConceptCandidate[];
  /** The FULL plannable concept pool for the render-time replanner. */
  pool: ConceptCandidate[];
  diversity: DiversityReport;
  directorSource: 'AI_DIRECTOR' | 'DETERMINISTIC_FALLBACK' | 'MERGED';
  directorReason?: string;
}

export async function planV43ConceptBatch(input: {
  articleId: string;
  article: { title: string; content: unknown };
  count: number;
  requestId: string;
  projectId: string;
  db?: Prisma.TransactionClient;
  forceDeterministic?: boolean;
}): Promise<ConceptBatchPlan> {
  const db = input.db ?? getDb();
  const facts = factSheetFor(input.article as never);
  if (!facts)
    return {
      selected: [],
      complete: false,
      reasons: ['NO_FACT_SHEET'],
      candidateHashes: [],
      alternates: [],
      pool: [],
      diversity: evaluateBatchDiversity([]),
      directorSource: 'DETERMINISTIC_FALLBACK',
      directorReason: 'article has no deterministic fact sheet',
    };
  const articleIdentity = hashObject({
    id: input.articleId,
    title: input.article.title,
    content: input.article.content,
  });
  const history = await conceptRecencyHistory(input.projectId, db);
  const forbidden = await recentlyPublishedConceptIds(input.projectId, db);
  // Historical novelty is a FIRST-CLASS planning constraint: live creatives
  // (rendered or approved) occupy their concept direction on the feed, and
  // the authoritative approval gate blocks exact repeats. Excluding them
  // here means the render search never wastes attempts on known duplicates.
  const occupancy = await liveConceptOccupancy(input.projectId, db);
  const occupied = new Set([...forbidden, ...occupancy.conceptIds]);

  const fallback = planDeterministicConcepts({
    facts,
    articleSeed: articleIdentity,
    history,
    count: input.count,
    forbiddenConceptIds: occupied,
    rotationSeed: input.requestId,
  });

  let directorConcepts: ConceptPlan[] = [];
  let directorSource: ConceptBatchPlan['directorSource'] = 'DETERMINISTIC_FALLBACK';
  let directorReason: string | undefined = fallback.reason;
  if (!input.forceDeterministic) {
    const policy = await getV4Policy();
    if (policy.conceptDirector.enabled) {
      const directed = await directConcepts(input, facts, history, forbidden);
      if (directed.ok) {
        directorConcepts = directed.concepts;
        directorSource = 'AI_DIRECTOR';
        directorReason = undefined;
      } else {
        directorReason = directed.reason;
      }
    }
  }

  const toCandidate = (concept: ConceptPlan, source: 'AI_DIRECTOR' | 'DETERMINISTIC') =>
    conceptCandidate(concept, facts, articleIdentity, source);
  // Director concepts first; deterministic candidates fill gaps and enforce
  // the contract (the Director PROPOSES, the diversity planner DISPOSES).
  // The pool then extends to EVERY plannable library concept so the bounded
  // render search (and its rejection-memory replanner) can actually reach
  // different territories when earlier candidates fail — the 2026-09-24
  // 3/6 incident starved exactly here (pool == the fallback's own six).
  const pool: ConceptCandidate[] = [];
  const seen = new Set<string>();
  // Gate-aligned pre-render similarity: a renamed concept whose resolved
  // headline is still a block-level duplicate of a live creative is occupied
  // territory too. Block-level candidates remain excluded even when capacity
  // is exhausted; warning-level candidates still face the normal later gates.
  const noveltyExcluded: { candidate: ConceptCandidate; score: number }[] = [];
  const noveltyCheck = (candidate: ConceptCandidate): boolean => {
    if (!occupancy.peers.length) return true;
    const verdict = assessSimilarity(
      {
        id: candidate.id,
        headline: candidate.spec.headline,
        family: candidate.spec.family,
        hookType: candidate.spec.hookType,
        templateKey: candidate.spec.templateKey,
      },
      occupancy.peers,
    );
    if (verdict.state === 'DUPLICATE_BLOCKED') {
      noveltyExcluded.push({ candidate, score: verdict.score });
      return false;
    }
    return true;
  };
  for (const concept of directorConcepts) {
    if (seen.has(fingerprintKey(fingerprintOf(concept)))) continue;
    seen.add(fingerprintKey(fingerprintOf(concept)));
    const candidate = toCandidate(concept, 'AI_DIRECTOR');
    if (noveltyCheck(candidate)) pool.push(candidate);
  }
  for (const concept of fallback.concepts) {
    if (seen.has(fingerprintKey(fingerprintOf(concept)))) continue;
    seen.add(fingerprintKey(fingerprintOf(concept)));
    const candidate = toCandidate(concept, 'DETERMINISTIC');
    if (noveltyCheck(candidate)) pool.push(candidate);
  }
  if (directorConcepts.length && fallback.concepts.length) directorSource = 'MERGED';
  const directorPoolSize = pool.length;
  const articleBlocksList = ((input.article as { content?: { blocks?: { type: string }[] } })
    .content?.blocks ?? []) as { type: string }[];
  for (const seed of CONCEPT_LIBRARY) {
    if (seen.has(seed.id)) continue;
    if (occupied.has(seed.id)) continue;
    const concept = conceptFromSeed(seed, articleIdentity);
    if (['LEDGER', 'CALENDAR', 'EQUATION'].includes(concept.topology) && facts.months !== 12)
      continue;
    if (conceptCapacityIssues(concept, facts).length) continue;
    if (validateCtaDestination(concept.ctaType, facts, articleBlocksList).length) continue;
    if (seen.has(fingerprintKey(fingerprintOf(concept)))) continue;
    seen.add(fingerprintKey(fingerprintOf(concept)));
    const candidate = toCandidate(concept, 'DETERMINISTIC');
    if (noveltyCheck(candidate)) pool.push(candidate);
  }
  void directorPoolSize;
  // Block-level historical duplicates never become capacity fodder.
  // A short cohort is safer than rendering an already occupied direction.

  const members = (list: ConceptCandidate[]) =>
    list.map((c) => ({
      fingerprint: c.fingerprint,
      structuralSignature: c.structuralSignature,
      mediaTreatment: 'CODE',
    }));
  // Spec-axis caps (family/hook/strategy, max 2 — the batch-QA contract).
  // The greedy must not build a queue that batch QA can never accept, or
  // every later render is wasted and the cohort inherits a false wall.
  const atCap = (chosen: ConceptCandidate[], candidate: ConceptCandidate): boolean => {
    const countShared = (get: (s: ConceptCandidate['spec']) => string | undefined) => {
      const v = get(candidate.spec);
      return v ? chosen.filter((c) => get(c.spec) === v).length : 0;
    };
    return (
      countShared((s) => s.family) >= 2 ||
      countShared((s) => s.hookType) >= 2 ||
      countShared((s) => (s.data as unknown as { visualStrategy: string }).visualStrategy) >= 2
    );
  };
  // Search presentation variants before rendering: relational is preferred,
  // but a canonical legacy variant can preserve genuinely different geometry.
  // One direction still contributes at most one member. All pair/axis gates
  // apply equally to both variants; legacy is not a duplicate escape hatch.
  const variants = pool.map((candidate) => [
    candidate,
    ...(candidate.spec.data.relationshipScene
      ? [{ ...legacyCandidate(candidate), compilerReason: 'RELATIONSHIP_CAPACITY_LEGACY' }]
      : []),
  ]);
  let selected: ConceptCandidate[] = [];
  let visited = 0;
  const maxSearchStates = 20_000;
  const search = (index: number, chosen: ConceptCandidate[]): ConceptCandidate[] | null => {
    if (++visited > maxSearchStates) return null;
    const diversity = evaluateBatchDiversity(members(chosen));
    if (diversity.passed && chosen.length > selected.length) selected = chosen;
    if (chosen.length === input.count) return diversity.passed ? chosen : null;
    for (let i = index; i < variants.length; i++) {
      for (const candidate of variants[i]!) {
        if (chosen.some((c) => c.id === candidate.id)) continue;
        if (
          chosen.some(
            (c) =>
              c.structuralSignature === candidate.structuralSignature ||
              structuralSimilarity(
                structuralSignature(c.spec),
                structuralSignature(candidate.spec),
              ) >= 0.85,
          )
        )
          continue;
        if (
          chosen.some(
            (c) =>
              c.fingerprint.compositionArchetype === candidate.fingerprint.compositionArchetype,
          )
        )
          continue;
        if (atCap(chosen, candidate)) continue;
        // Minimum spread is not prefix-monotone: a later member can repair it.
        // Evaluate the whole cohort rather than pruning a recoverable prefix.
        const complete = search(i + 1, [...chosen, candidate]);
        if (complete) return complete;
        if (visited >= maxSearchStates) return null;
      }
    }
    return null;
  };
  const searched = search(0, []);
  if (searched) selected = searched;
  // Keep the chosen presentation in the render pool and identity accounting.
  for (let i = 0; i < pool.length; i++) {
    const chosen = selected.find((candidate) => candidate.id === pool[i]!.id);
    if (chosen) pool[i] = chosen;
  }
  const diversity = evaluateBatchDiversity(members(selected));
  const reasons: string[] = [];
  if (!searched) {
    const spread = (axis: 'family' | 'hookType') =>
      Object.fromEntries(
        [...new Set(pool.map((c) => c.spec[axis]))].map((value) => [
          value ?? 'UNKNOWN',
          pool.filter((c) => c.spec[axis] === value).length,
        ]),
      );
    reasons.push(
      `${visited >= maxSearchStates ? 'PLANNER_SEARCH_BOUNDED' : 'PLANNER_POOL_EXHAUSTED'}: ${pool.length} novel directions after ${occupied.size} live-occupied directions; best fully contract-valid cohort ${selected.length}/${input.count}; hooks ${JSON.stringify(spread('hookType'))}; families ${JSON.stringify(spread('family'))}; presentation geometry, pair similarity and diversity remain enforced`,
    );
  }
  if (pool.length < input.count)
    reasons.push(
      `HISTORICAL_NOVELTY_CAPACITY: ${noveltyExcluded.length} semantic duplicates excluded; ${pool.length}/${input.count} novel directions remain`,
    );

  return {
    selected,
    complete: selected.length === input.count && diversity.passed,
    reasons: [
      ...reasons,
      ...(!diversity.passed
        ? ['DIVERSITY_CAPACITY: ' + diversity.violations.join('; ')]
        : selected.length === input.count
          ? []
          : [
              `DIVERSITY_CAPACITY: only ${selected.length}/${input.count} contract-satisfying concepts`,
            ]),
    ],
    candidateHashes: conceptCandidateHashes(pool),
    alternates: pool.filter((c) => !selected.some((s) => s.id === c.id)).slice(0, 12),
    pool,
    diversity,
    directorSource,
    directorReason,
  };
}

// ---------------------------------------------------------------------------
// Rejection-memory render search (the bounded replanner)
// ---------------------------------------------------------------------------

export interface ConceptRejection {
  conceptId: string;
  fingerprint: ReturnType<typeof fingerprintOf>;
  /** Full nested cause, e.g. "BATCH_QA: FAMILY_CAP: 3 creatives in family CHECKLIST (max 2) [a,b,c]". */
  reason: string;
  /** What the candidate collided with (batch member id, content hash, perceptual). */
  collisionTarget?: string;
  /** Cap rejections: which spec axis was over budget — replans rotate THIS axis. */
  capAxis?: 'family' | 'hookType' | 'visualStrategy' | 'compositionArchetype';
  capValue?: string;
  neighborhood: {
    territory: string;
    composition: string;
    topology: string;
    typography: string;
    dominantObject: string;
  };
}

export interface CohortRenderOutcome {
  diversity: DiversityReport;
  accepted: (ConceptCandidate & { png: Buffer; generationMeta: { renderQa: unknown } })[];
  rejections: ConceptRejection[];
  attempts: { id: string; outcome: string; reason: string }[];
  rounds: number;
  complete: boolean;
  capacityReason?: string;
  /** V4.4 critic dimensions per attempted concept (analytics + operator). */
  visualQuality: Map<string, unknown>;
}

type CohortRender = (spec: CreativeSpec) => Promise<{
  png: Buffer;
  qa: {
    passed: boolean;
    issues: { kind: string }[];
    perceptual?: unknown;
    metrics?: {
      headlineFontPx?: number | null;
      bodyFontPx?: number | null;
      minFontPx?: number;
      ctaFontPx?: number | null;
      heroFontPx?: number | null;
      contentCoveragePct?: number;
      focalAreaShare?: number;
      boxiness?: number;
      whitespaceBalance?: number;
      ctaIntegration?: number | null;
      silhouetteBands?: [number, number, number];
      usefulUnits?: number;
      feedProofUnits?: number;
    };
  };
  quality?: {
    borderCount: number;
    labelCount: number;
    tableRowCount: number;
    materialityFidelity: boolean;
  };
}>;

/**
 * Reason-weighted neighborhood penalty: a rejected concept's AXIS
 * (territory/composition/topology/typography/dominant object) demotes every
 * untried concept sharing it, so each replan deliberately searches a
 * different part of concept space instead of retrying near-neighbors.
 * Cap rejections (FAMILY_CAP etc.) demote candidates sharing the exact
 * over-budget spec-axis VALUE — the replan rotates the axis that is
 * actually exhausted, and leaves unrelated axes alone.
 */
function rejectionNeighborhoodPenalty(
  candidate: ConceptCandidate,
  rejections: ConceptRejection[],
): number {
  let penalty = 0;
  for (const rejection of rejections) {
    let overlap = 0;
    if (candidate.concept.territory === rejection.neighborhood.territory) overlap += 0.4;
    if (candidate.concept.composition === rejection.neighborhood.composition) overlap += 0.35;
    if (candidate.concept.topology === rejection.neighborhood.topology) overlap += 0.3;
    if (candidate.concept.typography === rejection.neighborhood.typography) overlap += 0.25;
    if (candidate.concept.dominantObject === rejection.neighborhood.dominantObject) overlap += 0.2;
    penalty += overlap * 4;
    if (rejection.capAxis && rejection.capValue) {
      const value =
        rejection.capAxis === 'family'
          ? candidate.spec.family
          : rejection.capAxis === 'hookType'
            ? candidate.spec.hookType
            : rejection.capAxis === 'visualStrategy'
              ? (candidate.spec.data as unknown as { visualStrategy: string }).visualStrategy
              : structuralSignature(candidate.spec).compositionArchetype;
      if (value === rejection.capValue) penalty += 3;
    }
  }
  return penalty;
}

function classifyRejection(reasons: string[]): string {
  const joined = reasons.join(' ');
  if (/CAPACITY/.test(joined)) return 'CAPACITY';
  if (/SEMANTIC|INTENT_|CLAIM_|MISSING_/.test(joined)) return 'SEMANTIC';
  if (/MATH|EQUATION/.test(joined)) return 'MATH';
  if (/contentHash/.test(joined)) return 'EXACT_DUPLICATE';
  if (/perceptual/i.test(joined)) return 'PERCEPTUAL';
  if (/template|family|hook|strategy|archetype|distinct/i.test(joined)) return 'BATCH_QA';
  if (/tiny-text|past-safe-edge|collision|clipped|out-of-canvas|zero-size|broken/.test(joined))
    return 'RENDER_QA';
  return 'RENDER';
}

/**
 * The bounded concept render search with per-batch rejection memory:
 *  - render candidates; on failure, record the rejection (reason class +
 *    collision target + axis neighborhood);
 *  - each replan round scores the REMAINING pool by recency penalty +
 *    rejection-neighborhood penalty, maximizes fingerprint distance from
 *    both accepted members and rejected neighborhoods, and still enforces
 *    the full diversity contract;
 *  - hard failure classes (capacity/semantic/exact-duplicate) exclude their
 *    concept permanently for this batch; render/QA failures merely demote;
 *  - bounded rounds (3); if capacity genuinely does not exist, returns the
 *    precise DIVERSITY_CAPACITY report with the rejection table.
 */
export async function renderV43ConceptCohort(
  pool: ConceptCandidate[],
  initial: ConceptCandidate[],
  count: number,
  render: CohortRender,
  options: {
    forbiddenContentHashes?: ReadonlySet<string>;
    history?: RecencyUsage;
    maxRounds?: number;
    facts?: CreativeFactSheet | null;
  } = {},
): Promise<CohortRenderOutcome> {
  const rejections: ConceptRejection[] = [];
  const attempts: { id: string; outcome: string; reason: string }[] = [];
  const accepted: (ConceptCandidate & { png: Buffer; generationMeta: { renderQa: unknown } })[] =
    [];
  const rejectedIds = new Set<string>();
  const tried = new Set<string>();
  const maxRounds = options.maxRounds ?? 3;

  let renderQuality: {
    borderCount: number;
    labelCount: number;
    tableRowCount: number;
    materialityFidelity: boolean;
  } | null = null;
  const visualQualityByConcept = new Map<string, unknown>();
  const tryCandidate = async (candidate: ConceptCandidate): Promise<boolean> => {
    tried.add(candidate.id);
    visualQualityByConcept.delete(candidate.id);
    const hash = creativeHash(candidate.spec);
    if (options.forbiddenContentHashes?.has(hash)) {
      rejections.push(
        rejectionOf(
          candidate,
          'EXACT_DUPLICATE',
          'exact content duplicate vs project history',
          'contentHash',
        ),
      );
      attempts.push({ id: candidate.id, outcome: 'REJECTED', reason: 'exact-content duplicate' });
      rejectedIds.add(candidate.id);
      return false;
    }
    // Semantic preflight is a HARD gate (same as the golden finalist path).
    if (options.facts) {
      const semantic = validateCreativeSemanticReadiness(
        candidate.spec,
        options.facts,
        candidate.direction,
      );
      if (semantic.status === 'BLOCKED') {
        rejections.push(
          rejectionOf(candidate, 'SEMANTIC', semantic.issues.map((i) => i.code).join(','), 'facts'),
        );
        attempts.push({
          id: candidate.id,
          outcome: 'REJECTED',
          reason: 'semantic ' + semantic.issues.map((i) => i.code).join(','),
        });
        rejectedIds.add(candidate.id);
        return false;
      }
    }
    const candidateDiversity = evaluateBatchDiversity(
      [...accepted, candidate].map((c) => ({
        fingerprint: c.fingerprint,
        structuralSignature: c.structuralSignature,
        mediaTreatment: 'CODE',
      })),
    );
    if (accepted.length >= 3 && !candidateDiversity.passed) {
      rejections.push(
        rejectionOf(
          candidate,
          'BATCH_QA',
          'DIVERSITY_CAPACITY: ' + candidateDiversity.violations.join('; '),
          'actual-accepted-cohort',
        ),
      );
      attempts.push({
        id: candidate.id,
        outcome: 'REJECTED',
        reason: 'actual cohort diversity: ' + candidateDiversity.violations.join('; '),
      });
      return false;
    }
    const member = { ...candidate, generationMeta: { renderQa: null } } as never as Parameters<
      typeof evaluateCurrentBatch
    >[0][number];
    const preflight = evaluateCurrentBatch([
      ...accepted.map((a) => ({ id: a.id, spec: a.spec, generationMeta: {} as never })),
      member,
    ]);
    if (!preflight.passed) {
      // Persist the PRECISE nested cause — "BATCH_QA" alone is not an
      // actionable rejection reason. Cap violations carry the member ids
      // that exhausted the axis, so the next replan rotates that axis.
      const first = preflight.violations[0] ?? 'batch diversity';
      const cap =
        /^(FAMILY_CAP|HOOK_CAP|TEMPLATE_CAP|STRATEGY_CAP|ARCHETYPE_CAP): .*?(family|hook|template|strategy|archetype) (\S+) /.exec(
          first,
        );
      const capAxis = cap
        ? cap[1] === 'FAMILY_CAP'
          ? 'family'
          : cap[1] === 'HOOK_CAP'
            ? 'hookType'
            : cap[1] === 'STRATEGY_CAP'
              ? 'visualStrategy'
              : cap[1] === 'ARCHETYPE_CAP'
                ? 'compositionArchetype'
                : undefined
        : undefined;
      const collision =
        /\[([^\]]+)\]/.exec(first)?.[1] ??
        /DUPLICATE ([^ ]+) vs ([^ ]+)/.exec(first)?.slice(1, 3).join(' vs ') ??
        'batch';
      const rejection = rejectionOf(candidate, 'BATCH_QA', first, collision);
      if (capAxis && cap?.[3]) {
        rejection.capAxis = capAxis;
        rejection.capValue = cap[3].replace(/\s+\(max.*/, '');
      }
      rejections.push(rejection);
      attempts.push({ id: candidate.id, outcome: 'REJECTED', reason: first });
      return false;
    }
    try {
      const out = await render(candidate.spec);
      renderQuality = out.quality ?? null;
      if (out.qa.issues.some((issue) => /MATH|SEMANTIC|FACT/i.test(issue.kind))) {
        rejections.push(
          rejectionOf(
            candidate,
            'MATH',
            out.qa.issues.map((issue) => issue.kind).join(' | '),
            'hard-correctness',
          ),
        );
        attempts.push({
          id: candidate.id,
          outcome: 'REJECTED',
          reason: 'hard correctness failure',
        });
        return false;
      }
      // V4.4 deterministic visual-quality critic — HARD on feed readability,
      // hierarchy, fidelity, dead-space anchor, CTA readability. Requires the
      // render probe's measured metrics; metric-less renders skip it.
      const m = out.qa.metrics ?? null;
      if (m) {
        const visual = evaluateVisualQuality({
          headlineFontPx: m!.headlineFontPx ?? null,
          bodyFontPx: m!.bodyFontPx ?? null,
          minFontPx: m!.minFontPx ?? 30,
          ctaFontPx: m!.ctaFontPx ?? null,
          heroFontPx: m!.heroFontPx ?? null,
          contentCoveragePct: m!.contentCoveragePct ?? 30,
          borderCount: renderQuality?.borderCount ?? 0,
          labelCount: renderQuality?.labelCount ?? 0,
          tableRowCount: renderQuality?.tableRowCount ?? 0,
          materialityFidelity: renderQuality?.materialityFidelity ?? true,
          focalAreaShare: m.focalAreaShare,
          boxiness: m.boxiness,
          whitespaceBalance: m.whitespaceBalance,
          ctaIntegration: m.ctaIntegration,
          silhouetteBands: m.silhouetteBands,
          usefulUnits: m.usefulUnits,
          feedProofUnits: m.feedProofUnits,
          concept: candidate.concept,
        });
        visualQualityByConcept.set(candidate.id, visual);
        if (!visual.hardPassed) {
          const failed = visual.hard.filter((h) => !h.passed);
          rejections.push(
            rejectionOf(
              candidate,
              'VISUAL_QUALITY',
              failed.map((h) => `${h.gate} (${h.detail})`).join(' ; '),
              'feed-size critic',
            ),
          );
          attempts.push({
            id: candidate.id,
            outcome: 'REJECTED',
            reason: 'visual quality: ' + failed.map((f) => f.gate).join(','),
          });
          return false;
        }
      }
      const withRender = {
        ...candidate,
        png: out.png,
        generationMeta: { renderQa: out.qa },
      } as never as Parameters<typeof evaluateCurrentBatch>[0][number];
      const qa = evaluateCurrentBatch([
        ...accepted.map((a) => ({
          id: a.id,
          spec: a.spec,
          generationMeta: { renderQa: a.generationMeta.renderQa } as never,
        })),
        withRender,
      ]);
      if (!out.qa.passed || !out.qa.perceptual || !qa.passed) {
        const reasons = [...out.qa.issues.map((i) => i.kind), ...qa.violations];
        const klass = !out.qa.passed || !out.qa.perceptual ? 'RENDER_QA' : 'PERCEPTUAL';
        rejections.push(
          rejectionOf(
            candidate,
            klass,
            reasons.slice(0, 3).join(' | ') || 'render QA',
            out.qa.passed ? 'batch-perceptual' : 'render',
          ),
        );
        attempts.push({
          id: candidate.id,
          outcome: 'REJECTED',
          reason: reasons.slice(0, 2).join(' | '),
        });
        return false;
      }
      accepted.push({ ...candidate, png: out.png, generationMeta: { renderQa: out.qa } });
      attempts.push({
        id: candidate.id,
        outcome: 'ACCEPTED',
        reason:
          candidate.compilerReason === 'RELATIONSHIP_REJECTED_LEGACY_RETRY'
            ? 'bounded legacy fallback'
            : '-',
      });
      return true;
    } catch (error) {
      rejections.push(
        rejectionOf(
          candidate,
          'RENDER',
          String(error instanceof Error ? error.message : error).slice(0, 120),
          'render-throw',
        ),
      );
      attempts.push({ id: candidate.id, outcome: 'REJECTED', reason: 'render throw' });
      return false;
    }
  };

  function rejectionOf(
    candidate: ConceptCandidate,
    klass: string,
    reason: string,
    collisionTarget: string,
  ): ConceptRejection {
    return {
      conceptId: candidate.id,
      fingerprint: candidate.fingerprint,
      reason: `${klass}: ${reason}`,
      collisionTarget,
      neighborhood: {
        territory: candidate.concept.territory,
        composition: candidate.concept.composition,
        topology: candidate.concept.topology,
        typography: candidate.concept.typography,
        dominantObject: candidate.concept.dominantObject,
      },
    };
  }
  void classifyRejection;

  let round = 0;
  let queue = [...initial];
  while (accepted.length < count && round < maxRounds) {
    round++;
    for (const candidate of queue) {
      if (accepted.length >= count) break;
      if (tried.has(candidate.id) || rejectedIds.has(candidate.id)) continue;
      if (
        rejections.some(
          (r) =>
            r.reason.startsWith('CAPACITY') ||
            r.reason.startsWith('EXACT_DUPLICATE') ||
            r.reason.startsWith('SEMANTIC'),
        ) &&
        rejectedIds.has(candidate.id)
      )
        continue;
      let ok = await tryCandidate(candidate);
      const rejection = rejections[rejections.length - 1];
      if (
        !ok &&
        candidate.spec.data.relationshipScene &&
        rejection &&
        /^(RENDER_QA|VISUAL_QUALITY|PERCEPTUAL|RENDER):/.test(rejection.reason) &&
        !/MATH|SEMANTIC|FACT/i.test(rejection.reason)
      ) {
        // Exactly one legacy attempt per concept. Re-enter all gates with a
        // new signature, hash and render; never reuse rejected PNG/QA state.
        rejection.reason += '; bounded legacy retry';
        ok = await tryCandidate(legacyCandidate(candidate, rejection.reason));
      }
      if (!ok) {
        const last = rejections[rejections.length - 1]!;
        // Hard failure classes exclude the concept for this batch entirely.
        if (/^(CAPACITY|EXACT_DUPLICATE|SEMANTIC|MATH):/.test(last.reason))
          rejectedIds.add(candidate.id);
      }
    }
    if (accepted.length >= count) break;
    // Replan: score the remaining pool by recency + rejection-neighborhood
    // avoidance, maximizing distance from accepted AND rejected space.
    const remaining = pool.filter((c) => !tried.has(c.id) && !rejectedIds.has(c.id));
    if (!remaining.length) break;
    const contractOk = (list: ConceptCandidate[], extra: ConceptCandidate) =>
      evaluateBatchDiversity(
        [...list, extra].map((c) => ({
          fingerprint: c.fingerprint,
          structuralSignature: c.structuralSignature,
          mediaTreatment: 'CODE',
        })),
      ).passed;
    const next: ConceptCandidate[] = [];
    for (const candidate of remaining.sort((a, b) => {
      const score = (c: ConceptCandidate) =>
        recencyPenalty(c.fingerprint, options.history ?? emptyRecencyUsage()) +
        rejectionNeighborhoodPenalty(c, rejections) +
        accepted.reduce(
          (sum, acc) => sum + (1 - fingerprintDistance(c.fingerprint, acc.fingerprint)),
          0,
        );
      return score(a) - score(b);
    })) {
      if (next.length >= count - accepted.length + 2) {
        break;
      }
      if (
        next.some(
          (n) =>
            n.structuralSignature === candidate.structuralSignature ||
            structuralSimilarity(
              structuralSignature(n.spec),
              structuralSignature(candidate.spec),
            ) >= 0.85,
        )
      ) {
        continue;
      }
      if (
        [...accepted, ...next].some(
          (a) => a.fingerprint.compositionArchetype === candidate.fingerprint.compositionArchetype,
        )
      ) {
        continue;
      }
      // Spec-axis caps (family/hook/strategy max 2) count accepted AND the
      // queue being built — a replan that queues a capped candidate just
      // burns another render on a guaranteed BATCH_QA rejection.
      {
        const joined = [...accepted.map((a) => a as ConceptCandidate), ...next];
        const shared = (get: (s: ConceptCandidate['spec']) => string | undefined) => {
          const v = get(candidate.spec);
          return v ? joined.filter((c) => get(c.spec) === v).length : 0;
        };
        if (
          shared((s) => s.family) >= 2 ||
          shared((s) => s.hookType) >= 2 ||
          shared((s) => (s.data as unknown as { visualStrategy: string }).visualStrategy) >= 2
        )
          continue;
      }
      if (
        accepted.length + next.length > 0 &&
        !contractOk([...accepted.map((a) => a as ConceptCandidate), ...next], candidate)
      ) {
        continue;
      }
      next.push(candidate);
    }
    if (!next.length) break;
    queue = next;
  }

  const diversity = evaluateBatchDiversity(
    accepted.map((c) => ({
      fingerprint: c.fingerprint,
      structuralSignature: c.structuralSignature,
      mediaTreatment: 'CODE',
    })),
  );
  const complete = accepted.length === count && diversity.passed;
  const capacityReason = complete
    ? undefined
    : `DIVERSITY_CAPACITY: ${accepted.length}/${count} concept creatives after ${round} bounded replan rounds — ` +
      (rejections.length
        ? // Nested causes, not bare classes: "receipt-year(BATCH_QA: FAMILY_CAP: 3 creatives in family CHECKLIST…)"
          `rejections: ${rejections.map((r) => `${r.conceptId}(${r.reason.split(';')[0]!.slice(0, 60)})`).join(', ')}; untried plannable: ${pool.length - tried.size}`
        : `plannable pool exhausted (${pool.length})`);
  return {
    accepted,
    rejections,
    attempts,
    rounds: round,
    complete,
    capacityReason,
    diversity,
    visualQuality: visualQualityByConcept,
  };
}

// ---------------------------------------------------------------------------
// Director as art director
// ---------------------------------------------------------------------------

async function directConcepts(
  input: {
    articleId: string;
    article: { title: string; content: unknown };
    count: number;
    requestId: string;
    projectId: string;
  },
  facts: CreativeFactSheet,
  history: RecencyUsage,
  forbidden: Set<string>,
): Promise<{ ok: true; concepts: ConceptPlan[] } | { ok: false; reason: string }> {
  const recentConcepts = [...history.conceptKey.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([key, uses]) => ({ key, uses: Math.round(uses * 10) / 10 }));
  const request = conceptDirectorPrompt({
    title: input.article.title,
    facts: factDictionary(facts),
    count: input.count,
    recentConcepts,
    forbidden: [...forbidden],
  });
  const result = await creativeAiRequest<ConceptPlan[]>({
    projectId: input.projectId,
    scope: `concept-director:${input.articleId}:${input.requestId}`,
    task: 'CREATIVE_DIRECTION',
    context: {
      articleIdentity: hashObject({
        id: input.articleId,
        title: input.article.title,
        content: input.article.content,
      }),
    },
    request,
    policy: await getV4Policy(),
    validate: (value) => validateDirectorConcepts(value, facts, input.count),
  });
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, concepts: result.data };
}

function validateDirectorConcepts(
  value: unknown,
  facts: CreativeFactSheet,
  count: number,
): ConceptPlan[] {
  const raw = (value ?? {}) as { concepts?: unknown[] };
  if (!Array.isArray(raw.concepts) || !raw.concepts.length)
    throw new Error('CONCEPT_DIRECTOR_INVALID: response must carry a non-empty concepts array');
  const concepts: ConceptPlan[] = [];
  const seen = new Set<string>();
  for (const entry of raw.concepts.slice(0, count * 2)) {
    const concept = parseConceptPlan(entry); // strict: unknown enums/refs rejected
    const capacity = conceptCapacityIssues(concept, facts);
    if (capacity.length) continue;
    const key = fingerprintKey(fingerprintOf(concept));
    if (seen.has(key)) continue;
    seen.add(key);
    concepts.push(concept);
    if (concepts.length >= count + 2) break;
  }
  if (concepts.length < Math.ceil(count / 2))
    throw new Error(
      'CONCEPT_DIRECTOR_INVALID: fewer than half the requested concepts survived validation',
    );
  return concepts;
}

export function conceptDirectorPrompt(input: {
  title: string;
  facts: Record<string, { display: string; meaning: string }>;
  count: number;
  recentConcepts: { key: string; uses: number }[];
  forbidden: string[];
}): {
  task: string;
  prompt: string;
  promptVersion: string;
  temperature: number;
  maxOutputTokens: number;
} {
  const factLines = Object.entries(input.facts)
    .map(([id, f]) => `- ${id}: ${f.display} (${f.meaning})`)
    .join('\n');
  const recent =
    input.recentConcepts.map((c) => `- ${c.key} (used ${c.uses}× recently)`).join('\n') ||
    '- none yet';
  const forbiddenList = input.forbidden.length ? input.forbidden.join(', ') : 'none';
  const prompt = `You are the art director for BudgetTrellis, a calm personal-finance brand on Pinterest.

You are NOT selecting templates. You are proposing distinct advertising/editorial VISUAL CONCEPTS for the same article. A concept is a genuinely different creative idea: a different angle, a different visual metaphor, a different canvas division, a different typographic behavior, a different material.

ARTICLE: ${input.title}

DETERMINISTIC FACTS (the ONLY numbers you may use; reference them as {fact:id} tokens, never write digits):
${factLines}

RECENT PROJECT CONCEPTS (avoid repeating these — the feed must not look like one template recolored):
${recent}

CONCEPTS PUBLISHED AS PINS RECENTLY (do not propose again):
${forbiddenList}

DESIGN VOCABULARY (pick varied, coherent combinations):
- territories: EDITORIAL_PRINT, PAPER_ANALOG, FINANCIAL_OBJECT, DATA_INFOGRAPHIC, DIGITAL_UI, COLLAGE_COMPOSITION, SPARSE_PREMIUM
- angles: surprising number, mistake to avoid, simple process, comparison, challenge, checklist, decision, timeline, outcome, myth/fact, quick reference, question, transformation, mini worksheet, rule of thumb, calendar plan, milestone plan, before/after, "what if", visual calculator — invent new safe angles if genuinely different
- compositions: TOP_HEAVY, BOTTOM_HEAVY, CENTERED_POSTER, ASYMMETRIC_SPLIT, LEFT_RAIL, RIGHT_RAIL, MODULAR_GRID, EDITORIAL_COLUMN, STACKED_CARDS, DIAGONAL_PROGRESSION, RADIAL_EMPHASIS, OVERSIZED_NUMBER, WHITESPACE_LED
- topologies (information structure): PROCESS, LEDGER, COMPARISON, CHECKLIST, TIMELINE, DECISION, EQUATION, PROGRESS, CALENDAR, STATS, QUOTE, WORKSHEET
- typography archetypes: EDITORIAL_SERIF, NUMERIC_DOMINANT, CONDENSED_LABEL, OVERSIZED_QUESTION, MINIMAL_HEADLINE, MAGAZINE_HIERARCHY, WORKSHEET_HIERARCHY, RECEIPT_MONO, DASHBOARD_SANS
- textures (must match territory): FLAT/PRINT_POSTER/MINIMAL_PAPER (editorial), PAPER_RULED/STICKY_NOTES/COLLAGE_TAPED (paper), RECEIPT_JAGGED/SPREADSHEET_GRID (financial/digital), DOT_MATRIX (data)
- brand: MASTHEAD_TOP, MASTHEAD_CENTER, SIDE_RAIL, FOOTER_ONLY, CORNER_STAMP, CHIP_ON_PANEL
- cta: PILL_BOTTOM, TEXT_LINE, BUTTON_IN_PANEL, ARROW_LED, CORNER_TAB

HARD RULES:
- Every number in copy arrives ONLY via {fact:id} tokens. Literal digits are rejected.
- Facts are never invented, rounded, or extrapolated.
- Within this batch: different angles, different compositions, different typography archetypes, different dominant objects. Do not propose six variants of one idea.
- Brand DNA stays: restrained editorial finance tone, quality, clarity. Brand placement and CTA treatment SHOULD vary.
- Self-critique BEFORE answering: which two of your concepts are most visually similar (replace one if similar)? which is safest, which is most experimental? would the batch look varied at thumbnail size? Then return the corrected set.

Return ${input.count + 2} concepts as JSON ONLY:
{"concepts":[{"conceptId":"kebab-case-id","territory":"...","angle":"UPPER_SNAKE","composition":"...","topology":"...","typography":"...","densityClass":"LOW|MEDIUM|HIGH","dominantObject":"2-4 words","visualMetaphor":"one sentence","brandTreatment":"...","ctaTreatment":"...","texture":"...","scrollStopMechanism":"why a scroller stops","avoidPatterns":["..."],"headlineTemplate":"... {fact:ref} ...","ctaTemplate":"...","noteTemplate":"optional support line","factBindings":[{"ref":"annual_goal|monthly_target|biweekly_target|weekly_target|daily_target|months_count|monthly_periods|biweekly_periods","role":"HEADLINE|DOMINANT|SUPPORT|TOTAL"}],"mediaTreatment":"CODE"}]}`;
  return {
    task: 'creative.conceptDirector',
    prompt,
    promptVersion: 'concept-director@1',
    temperature: 0.8,
    maxOutputTokens: 3600,
  };
}
