import { assertArtifactSelectionForPromisedPlan } from './v4/reader-promise-selection';
/**
 * Creative ideation V3 (Phases 6-10): AI proposes a LARGE candidate pool,
 * deterministic code filters, ranks, and selects a small review batch.
 *
 * The deadlock this replaces: deterministic concept derivation produced the
 * same six artifacts forever, so after the operator rejected them, exact-hash
 * deduplication returned "Created 0 concepts (6 exact duplicates skipped)".
 * Rejected history is now NEGATIVE CONTEXT for the AI (produce materially
 * different successors), never a block: exact rejected artifacts are dropped
 * from the pool, everything else competes on merit.
 *
 * Division of labor: AI never decides whether math is correct — every
 * candidate's figures are re-validated against the CreativeFactSheet in
 * code, and only then can the candidate survive to composition.
 */
import { randomUUID } from 'node:crypto';
import { newCreativePublicId } from './attribution';
import { z } from 'zod';
import { getDb, Prisma } from '@budgettrellis/database';
import type { Creative } from '@budgettrellis/database';
import { tokenSimilarity } from '@budgettrellis/shared';
import type { Block } from '@budgettrellis/content-engine';
import {
  archetypeForLayout,
  CADENCE_LABEL,
  checkBatchDiversity,
  validateCreativeMath,
  type CreativeFactSheet,
  type CreativeSpec,
} from '@budgettrellis/creative-engine';
import { variantForStrategy } from './visuals';
import {
  ACTIVE_STATUSES,
  articleBlocks,
  assessCreativeSimilarity,
  assignBoardRecommendation,
  factSheetFor,
  guardCreativeMath,
  HISTORY_STATUSES,
  isHistoryStatus,
  mechanismFor,
  type StoredRejection,
} from './creative-guard';
import { VISUAL_STRATEGIES } from './concepts';

// ---------------------------------------------------------------------------
// Candidate schema (AI proposal — validated before any use)
// ---------------------------------------------------------------------------

export const candidateSchema = z.object({
  angle: z.string().min(3).max(120),
  audience: z.string().min(3).max(120),
  intent: z.enum(['save', 'click', 'learn', 'try']).catch('save'),
  hookType: z.enum([
    'NUMBER',
    'QUESTION',
    'LIST',
    'CONTRAST',
    'STORY',
    'CHALLENGE',
    'MISTAKE',
    'PROCESS',
  ]),
  headline: z.string().min(8).max(70),
  subheadline: z.string().max(110).default(''),
  cta: z.string().min(3).max(40),
  // Descriptive metadata — providers write full sentences here; the RENDERED
  // spec uses the short canonical mechanismFor() label, the long AI reasoning
  // is kept in generationMeta.candidate for the operator.
  scrollStopMechanism: z.string().max(240).default(''),
  visualStrategy: z.enum(VISUAL_STRATEGIES),
  density: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  visualFocalPoint: z.string().max(120).default(''),
  informationStructure: z.string().max(120).default(''),
  runwaySceneIntent: z.string().max(160).optional(),
  checklistItems: z.array(z.string().min(8).max(90)).max(6).optional(),
  numbers: z.array(z.string().max(24)).max(6).default([]),
});
export type CreativeCandidate = z.infer<typeof candidateSchema>;

/**
 * The response envelope only asserts the array; each candidate is validated
 * INDIVIDUALLY in filterCandidatePool so one malformed proposal lands in the
 * funnel's invalidSchema bucket instead of voiding the whole pool.
 */
const candidatesResponseSchema = z.object({ candidates: z.array(z.unknown()).min(4).max(24) });

/** AI hook vocabulary -> engine HookType. */
const HOOK_MAP: Record<string, CreativeSpec['hookType']> = {
  NUMBER: 'NUMBER',
  QUESTION: 'QUESTION',
  LIST: 'LIST',
  CONTRAST: 'COMPARISON',
  STORY: 'CURIOSITY',
  CHALLENGE: 'CHALLENGE',
  MISTAKE: 'WARNING',
  PROCESS: 'HOW_TO',
};

export interface IdeationProvider {
  generateStructured<T>(req: {
    system?: string;
    prompt: string;
    task: string;
    promptVersion: string;
    temperature?: number;
  }): Promise<{ data: T; meta: { provider: string; model: string } }>;
}

// ---------------------------------------------------------------------------
// Deterministic quality filters (pure — unit tested directly)
// ---------------------------------------------------------------------------

const WEAK_PHRASES = [
  'save money',
  'budget better',
  'your checklist',
  'your savings plan',
  'savings tips',
  'money tips',
  'budget tips',
  'smart money moves',
];

/**
 * Phase 10: a headline must give a scroller a REASON to stop — a specific
 * number, a real question, or a contrast/why marker. Generic exhortations
 * and bare numbers are rejected deterministically.
 */
export function weakHeadlineReason(headline: string): string | null {
  const normalized = headline
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9$ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length < 12) return 'too short (under 12 chars)';
  if (!/[a-z]{3}/.test(normalized)) return 'no meaningful words (bare number/symbol headline)';
  if (/^[\s\d$,.×x%+\-/]+$/.test(normalized)) return 'bare number headline';
  const words = normalized.split(' ');
  if (WEAK_PHRASES.includes(normalized)) return `generic phrase "${normalized}"`;
  if (words.length <= 3 && WEAK_PHRASES.some((p) => normalized.includes(p)))
    return 'generic weak phrase';
  const hasFigure = /\$|\b\d/.test(normalized);
  const isQuestion = headline.trim().endsWith('?') && words.length >= 4;
  const hasMarker =
    /\b(vs|versus|without|stop|why|how|when|before|after|mistake|wrong|actually|really|never|always)\b/.test(
      normalized,
    );
  // Concrete utility formats earn attention without numbers (a real
  // checklist/roadmap/tracker promise) — but only with enough specificity
  // to stay clear of the banned two-word generics.
  const isUtility =
    words.length >= 5 &&
    /\b(checklist|roadmap|tracker|challenge|calendar|routine|system|plan|steps)\b/.test(normalized);
  if (!hasFigure && !isQuestion && !hasMarker && !isUtility)
    return 'no specific figure, question, contrast marker, or concrete utility format';
  return null;
}

const ACTION_VERBS = new Set([
  'choose',
  'set',
  'schedule',
  'move',
  'name',
  'track',
  'automate',
  'recalculate',
  'pick',
  'open',
  'transfer',
  'review',
  'cancel',
  'cut',
  'save',
  'write',
  'list',
  'add',
  'start',
  'stop',
  'turn',
  'check',
  'split',
  'round',
  'hide',
  'pay',
  'deposit',
  'log',
  'mark',
  'plan',
  'decide',
  'compare',
  'swap',
  'keep',
  'skip',
  'divide',
  'label',
  'automatically',
  'separate',
  'dedicate',
  'send',
  'rename',
  'reorder',
  'prioritize',
  'protect',
  'assign',
  'put',
]);

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9$ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phase 11: checklist items must be STANDALONE — a cold Pinterest viewer
 * understands every item without the article. Article headings, "Track 1…"
 * references, and questions are rejected; items must be action-led.
 */
export function validateStandaloneChecklist(
  items: string[] | undefined,
  articleHeadings: string[],
): { ok: boolean; reason?: string } {
  if (!items || items.length === 0) return { ok: true };
  if (items.length < 3 || items.length > 6)
    return { ok: false, reason: `checklist needs 3-6 items (got ${items.length})` };
  for (const item of items) {
    const t = item.trim();
    if (t.length < 12 || t.length > 90)
      return { ok: false, reason: `item length out of bounds: "${t.slice(0, 30)}"` };
    const words = t.toLowerCase().split(/\s+/);
    if (words.length < 3) return { ok: false, reason: `item too terse: "${t.slice(0, 30)}"` };
    if (t.endsWith('?'))
      return { ok: false, reason: `checklist item is a question: "${t.slice(0, 30)}"` };
    // Structural references ("Track 3: ...") mean nothing to a cold viewer,
    // even when the rest of the item is actionable.
    if (/^(track|part|section|chapter|step)\s+\d/i.test(t)) {
      return { ok: false, reason: `item references article structure: "${t.slice(0, 30)}"` };
    }
    if (/^why\b/i.test(t) && words.length <= 6)
      return {
        ok: false,
        reason: `item is an article heading, not an action: "${t.slice(0, 30)}"`,
      };
    for (const h of articleHeadings) {
      if (tokenSimilarity(normalizeText(t), normalizeText(h)) >= 0.7) {
        return { ok: false, reason: `item repeats article heading: "${t.slice(0, 30)}"` };
      }
    }
    const actionLed = words.slice(0, 3).some((w) => ACTION_VERBS.has(w.replace(/[^a-z]/g, '')));
    if (!actionLed) return { ok: false, reason: `item is not action-led: "${t.slice(0, 30)}"` };
  }
  return { ok: true };
}

/** Candidate math: every figure must validate against the fact sheet. */
export function candidateMathOk(candidate: CreativeCandidate, facts: CreativeFactSheet): boolean {
  const texts = [
    candidate.headline,
    candidate.subheadline,
    candidate.cta,
    ...(candidate.checklistItems ?? []),
    ...candidate.numbers,
  ];
  const result = validateCreativeMath(texts.filter(Boolean), facts);
  return result.status !== 'BLOCKED';
}

// ---------------------------------------------------------------------------
// History / context loaders
// ---------------------------------------------------------------------------

export interface RejectionMemoryEntry {
  creativeId: string;
  headline: string;
  family: string;
  hookType: string;
  templateKey: string;
  visualStrategy: string;
  rejection: StoredRejection;
}

/** Rejected/superseded creatives for an article — negative context, forever. */
export async function loadRejectionMemory(articleId: string): Promise<RejectionMemoryEntry[]> {
  const db = getDb();
  const rows = await db.creative.findMany({
    where: { articleId, status: { in: [...HISTORY_STATUSES] } },
    select: {
      id: true,
      headline: true,
      family: true,
      hookType: true,
      templateKey: true,
      generationMeta: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 30,
  });
  return rows.map((r) => {
    const meta =
      (r.generationMeta as { visualStrategy?: string; rejection?: StoredRejection } | null) ?? {};
    const rejection: StoredRejection = meta.rejection ?? { reason: 'LEGACY', at: '' };
    return {
      creativeId: r.id,
      headline: r.headline,
      family: r.family,
      hookType: r.hookType,
      templateKey: r.templateKey,
      visualStrategy: meta.visualStrategy ?? '',
      rejection,
    };
  });
}

interface ExistingCreativeLite {
  id: string;
  headline: string;
  family: string;
  hookType: string;
  templateKey: string;
  contentHash: string;
  status: string;
  visualStrategy: string;
}

async function loadExisting(projectId: string): Promise<ExistingCreativeLite[]> {
  const db = getDb();
  const rows = await db.creative.findMany({
    where: { projectId },
    select: {
      id: true,
      headline: true,
      family: true,
      hookType: true,
      templateKey: true,
      contentHash: true,
      status: true,
      generationMeta: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 120,
  });
  return rows.map((r) => ({
    id: r.id,
    headline: r.headline,
    family: r.family,
    hookType: r.hookType,
    templateKey: r.templateKey,
    contentHash: r.contentHash,
    status: r.status,
    visualStrategy: (r.generationMeta as { visualStrategy?: string } | null)?.visualStrategy ?? '',
  }));
}

// ---------------------------------------------------------------------------
// Filter funnel (pure)
// ---------------------------------------------------------------------------

export interface FunnelReport {
  candidates: number;
  dropped: {
    invalidSchema: number;
    weak: number;
    math: number;
    similar: number;
    rejectedHistory: number;
    exactArtifact: number;
  };
  eligible: number;
  selected: number;
  notes: string[];
}

export interface PoolFilterContext {
  facts: CreativeFactSheet | null;
  articleHeadings: string[];
  existing: ExistingCreativeLite[];
  rejectionMemory: RejectionMemoryEntry[];
}

const ENUM_FIELDS = new Set(['intent', 'hookType', 'visualStrategy', 'density']);

/**
 * Normalize one raw AI proposal before strict validation: enum-ish fields
 * uppercased, strings trimmed, scalar arrays coerced. Providers vary in
 * casing/discipline ("try" vs "TRY", numbers as digits) — candidates should
 * die on CONTENT grounds (weak hook, bad math), not on capitalization.
 */
function normalizeCandidate(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (ENUM_FIELDS.has(k) && typeof v === 'string') out[k] = v.trim().toUpperCase();
    else if (typeof v === 'string') out[k] = v.trim();
    else if (Array.isArray(v)) out[k] = v.map((x) => (typeof x === 'string' ? x.trim() : x));
    else out[k] = v;
  }
  return out;
}

export function filterCandidatePool(
  rawCandidates: unknown[],
  ctx: PoolFilterContext,
): { eligible: CreativeCandidate[]; funnel: FunnelReport } {
  const funnel: FunnelReport = {
    candidates: rawCandidates.length,
    dropped: {
      invalidSchema: 0,
      weak: 0,
      math: 0,
      similar: 0,
      rejectedHistory: 0,
      exactArtifact: 0,
    },
    eligible: 0,
    selected: 0,
    notes: [],
  };
  const active = ctx.existing.filter((e) =>
    (ACTIVE_STATUSES as readonly string[]).includes(e.status),
  );
  const history = ctx.existing.filter((e) => isHistoryStatus(e.status));
  const kept: CreativeCandidate[] = [];

  for (const raw of rawCandidates) {
    const parsed = candidateSchema.safeParse(normalizeCandidate(raw));
    if (!parsed.success) {
      funnel.dropped.invalidSchema++;
      if (funnel.notes.length < 3) {
        funnel.notes.push(
          `malformed candidate: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`,
        );
      }
      continue;
    }
    const c = parsed.data;

    const weak = weakHeadlineReason(c.headline);
    if (weak) {
      funnel.dropped.weak++;
      continue;
    }
    if (ctx.facts && !candidateMathOk(c, ctx.facts)) {
      funnel.dropped.math++;
      continue;
    }
    if (c.visualStrategy === 'CODE_CHECKLIST') {
      const checklist = validateStandaloneChecklist(c.checklistItems, ctx.articleHeadings);
      if (!checklist.ok) {
        funnel.dropped.weak++;
        funnel.notes.push(`checklist candidate dropped: ${checklist.reason}`);
        continue;
      }
    }
    // Exact artifact: the identical headline already exists (any status — a
    // rejected artifact must never be regenerated unchanged).
    if (
      ctx.existing.some((e) => e.headline.trim().toLowerCase() === c.headline.trim().toLowerCase())
    ) {
      funnel.dropped.exactArtifact++;
      continue;
    }
    // Similarity context: active/approved creatives (similarity history).
    const headNorm = normalizeText(c.headline);
    if (active.some((e) => tokenSimilarity(headNorm, normalizeText(e.headline)) >= 0.55)) {
      funnel.dropped.similar++;
      continue;
    }
    // Rejection-history distance: a rejected idea may return ONLY when
    // materially changed (low headline similarity), and never as the same
    // strategy+hook class with a near-identical headline.
    let rejectedByHistory = false;
    for (const h of ctx.rejectionMemory.length > 0
      ? ctx.rejectionMemory
      : history.map((e) => ({
          creativeId: e.id,
          headline: e.headline,
          family: e.family,
          hookType: e.hookType,
          templateKey: e.templateKey,
          visualStrategy: e.visualStrategy,
          rejection: { reason: 'LEGACY', at: '' } as StoredRejection,
        }))) {
      const sim = tokenSimilarity(headNorm, normalizeText(h.headline));
      const threshold = h.rejection.reason === 'TOO_SIMILAR' ? 0.4 : 0.55;
      if (sim >= threshold) {
        rejectedByHistory = true;
        break;
      }
      const sameClass =
        h.visualStrategy === c.visualStrategy && h.hookType === HOOK_MAP[c.hookType];
      if (sameClass && sim >= 0.35) {
        rejectedByHistory = true;
        break;
      }
    }
    if (rejectedByHistory) {
      funnel.dropped.rejectedHistory++;
      continue;
    }
    // Within-pool distinctness.
    if (kept.some((k) => tokenSimilarity(headNorm, normalizeText(k.headline)) >= 0.55)) {
      funnel.dropped.similar++;
      continue;
    }
    kept.push(c);
  }
  funnel.eligible = kept.length;
  return { eligible: kept, funnel };
}

// ---------------------------------------------------------------------------
// Selection (pure) — small diverse review batch from a large pool
// ---------------------------------------------------------------------------

export function selectFinalists(
  eligible: CreativeCandidate[],
  count: number,
  opts: { targetRunway?: number; usage?: Map<string, number> } = {},
): CreativeCandidate[] {
  const targetRunway = opts.targetRunway ?? 1;
  const usage = opts.usage ?? new Map<string, number>();
  const usagePenalty = (c: CreativeCandidate) =>
    Math.min(
      1,
      (usage.get(c.visualStrategy) ?? 0) * 0.25 +
        (usage.get(HOOK_MAP[c.hookType] ?? '') ?? 0) * 0.15,
    );
  const score = (c: CreativeCandidate) =>
    (/\$|\d/.test(c.headline) ? 2 : 0) +
    (c.headline.length >= 18 && c.headline.length <= 60 ? 1 : 0) +
    (c.subheadline ? 0.5 : 0) +
    (c.checklistItems && c.checklistItems.length >= 3 ? 1 : 0) -
    usagePenalty(c);

  const sorted = [...eligible].sort((a, b) => score(b) - score(a));
  const picked: CreativeCandidate[] = [];

  // Visual composition archetype per candidate (pre-render, deterministic):
  // semantic uniqueness alone must not satisfy batch diversity — users see
  // the image first (the batch-3 1/2/5 clone weakness).
  const archetypeOf = (c: CreativeCandidate): string => {
    if (c.visualStrategy.startsWith('RUNWAY_'))
      return c.visualStrategy === 'RUNWAY_EDITORIAL' ? 'PHOTO_EDITORIAL' : 'PHOTO_OVERLAY';
    return archetypeForLayout(variantForStrategy(c.visualStrategy, `${c.angle} ${c.headline}`));
  };

  const fits = (c: CreativeCandidate): boolean => {
    const isRunway = c.visualStrategy.startsWith('RUNWAY_');
    const runwayCount = picked.filter((p) => p.visualStrategy.startsWith('RUNWAY_')).length;
    if (isRunway && runwayCount >= Math.max(0, Math.min(2, targetRunway))) return false;
    if (picked.filter((p) => p.visualStrategy === c.visualStrategy).length >= 2) return false;
    if (picked.filter((p) => p.hookType === c.hookType).length >= 2) return false;
    if (
      picked.some(
        (p) => tokenSimilarity(normalizeText(p.headline), normalizeText(c.headline)) >= 0.55,
      )
    )
      return false;
    // Composition rules: ≤2 per archetype, never 3 near-identical structures
    // (same archetype OR ≥0.8 composition similarity with 2 already picked).
    const arch = archetypeOf(c);
    const sameArch = picked.filter((p) => archetypeOf(p) === arch).length;
    if (sameArch >= 2) return false;
    if (sameArch >= 1 && picked.filter((p) => archetypeOf(p) === arch).length + 1 >= 3)
      return false;
    return true;
  };

  // Prefer archetype spread: after the greedy pass, if the batch can hold
  // more distinct archetypes, swap lower-scored same-archetype picks for
  // strong candidates from unused archetypes.
  const distinctArchetypes = () => new Set(picked.map(archetypeOf)).size;

  for (const c of sorted) {
    if (picked.length >= count) break;
    if (fits(c)) picked.push(c);
  }

  // Archetype spread improvement (bounded): while the batch holds fewer than
  // min(4, count-1) distinct archetypes, replace the lowest-scored duplicate
  // with the strongest candidate from an unused archetype.
  const wantedDistinct = Math.min(4, Math.max(1, count - 1));
  for (
    let pass = 0;
    pass < 4 && distinctArchetypes() < wantedDistinct && picked.length >= 4;
    pass++
  ) {
    const byArchetype = new Map<string, CreativeCandidate[]>();
    for (const c of picked)
      byArchetype.set(archetypeOf(c), [...(byArchetype.get(archetypeOf(c)) ?? []), c]);
    const duplicated = [...byArchetype.entries()]
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => a[0].localeCompare(b[0]));
    if (duplicated.length === 0) break;
    const weakest = duplicated
      .flatMap(([, list]) => list.slice(1))
      .sort((a, b) => score(a) - score(b))[0];
    if (!weakest) break;
    const replacement = sorted.find(
      (c) => !picked.includes(c) && !byArchetype.has(archetypeOf(c)) && fits(c),
    );
    if (!replacement) break;
    picked.splice(picked.indexOf(weakest), 1, replacement);
  }

  // Diversity validation with a bounded repair pass: drop the lowest-scored
  // violator and refill with a candidate that satisfies every cap.
  const asBatch = (list: CreativeCandidate[]) =>
    list.map((c, i) => ({
      id: `sel-${i}`,
      headline: c.headline,
      family: c.visualStrategy,
      hookType: HOOK_MAP[c.hookType] ?? c.hookType,
      templateKey: `${c.visualStrategy}|${c.hookType}`,
      cta: c.cta,
      visualStrategy: c.visualStrategy,
      compositionArchetype: archetypeOf(c),
    }));
  for (let guard = 0; guard < 3 && picked.length >= 4; guard++) {
    const report = checkBatchDiversity(asBatch(picked));
    if (report.passed) break;
    const last = picked.pop();
    const refill = sorted.find((c) => c !== last && !picked.includes(c) && fits(c));
    if (refill) picked.push(refill);
  }
  return picked;
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

function factSheetNote(facts: CreativeFactSheet | null): string {
  if (!facts) return 'No canonical figures — do not invent any dollar amounts.';
  const lines = facts.targets.map(
    (t) =>
      `- $${t.amount.toFixed(2)} per ${CADENCE_LABEL[t.cadence].toLowerCase()} (${t.periods}× per year)`,
  );
  return [
    `Goal: $${facts.goalDollars.toFixed(2)}.`,
    'Canonical figures (the ONLY dollar amounts you may use, exactly as written):',
    ...lines,
    '- $208.33 is valid ONLY in copy that explicitly says twice a month / 24 transfers.',
    'Rounding variants like $13.69 are wrong (the day figure is $13.70).',
  ].join('\n');
}

export function buildIdeationPrompt(input: {
  articleTitle: string;
  excerpt: string;
  keyPoints: string[];
  facts: CreativeFactSheet | null;
  rejectionMemory: RejectionMemoryEntry[];
  activeHeadlines: string[];
  recentTemplates: string[];
  count: number;
}): { system: string; prompt: string } {
  const system = [
    'You are the creative director of a budgeting publication on Pinterest.',
    'You propose pin concepts that STOP A SCROLL: specific, useful, information-rich — never generic.',
    'You never invent statistics or financial figures beyond the canonical figures provided.',
    'Every headline must answer: why would someone stop? what do they get in one second? what do they get if they click?',
  ].join(' ');
  const rejected = input.rejectionMemory
    .slice(0, 12)
    .map(
      (r) =>
        `- "${r.headline}" (${r.rejection.reason}${r.rejection.note ? `: ${r.rejection.note}` : ''}) [${r.visualStrategy}/${r.hookType}]`,
    );
  const prompt = `Propose ${input.count} DISTINCT Pinterest pin candidates for this article as JSON.

Article: ${input.articleTitle}
Excerpt: ${input.excerpt}
Key content: ${input.keyPoints
    .slice(0, 6)
    .map((p) => `- ${p}`)
    .join('\n')}

${factSheetNote(input.facts)}

${rejected.length ? `REJECTED by the operator — produce MATERIALLY DIFFERENT successors (new headline angle, new mechanism, new visual job; do not paraphrase these):\n${rejected.join('\n')}` : ''}
${
  input.activeHeadlines.length
    ? `Already live/approved (must differ from these):\n${input.activeHeadlines
        .slice(0, 10)
        .map((h) => `- "${h}"`)
        .join('\n')}`
    : ''
}
${input.recentTemplates.length ? `Recently used visual strategies (vary away from these): ${[...new Set(input.recentTemplates)].slice(0, 8).join(', ')}` : ''}

A healthy batch covers DIFFERENT creative jobs, e.g. number/progress roadmap, paycheck identity, cadence comparison, challenge/tracker, pain-point/lifestyle, practical checklist — pick what fits THIS article; do not force formats.
Checklist candidates: items must be standalone actionable instructions a stranger can follow WITHOUT the article (imperative verbs, e.g. "Schedule the transfer for payday"). Never reuse article headings.
RUNWAY candidates (at most 2): describe a scene intent — a specific behavioral moment, not "desk with money".

Specificity bar — headlines like these FAIL: "Save money", "Budget better", "Your checklist", "$5,000", "Your savings plan". Headlines like these PASS: "Paid Every 2 Weeks? Save $192.31 Per Paycheck", "Could You Save $13.70 a Day?", "$0 → $5,000: A 12-Month Roadmap", "Stop Saving Whatever Is Left".

Return JSON only: { "candidates": [ { "angle", "audience", "intent" ("save"|"click"|"learn"|"try"), "hookType" ("NUMBER"|"QUESTION"|"LIST"|"CONTRAST"|"STORY"|"CHALLENGE"|"MISTAKE"|"PROCESS"), "headline" (12-70 chars), "subheadline" (<=110), "cta" (3-40), "scrollStopMechanism", "visualStrategy" (${VISUAL_STRATEGIES.join('|')}), "density" ("LOW"|"MEDIUM"|"HIGH"), "visualFocalPoint", "informationStructure", "runwaySceneIntent" (only for RUNWAY_*), "checklistItems" (only for CODE_CHECKLIST), "numbers" (canonical figures used, exact strings) } ] }`;
  return { system, prompt };
}

// ---------------------------------------------------------------------------
// Batch generation
// ---------------------------------------------------------------------------

export interface BatchCreationInfo {
  id: string;
  templateKey: string;
  family: string;
  headline: string;
  visualMode: string;
}

export interface GenerateBatchResult {
  ok: boolean;
  reason?: string;
  created?: BatchCreationInfo[];
  funnel?: FunnelReport;
  batchSeq?: number;
  provider?: string;
  model?: string;
  /** V3: which composition each slot drew from, and why slots went unfilled. */
  slotReport?: { archetype: string; source: string; reason?: string }[];
  incomplete?: string[];
}

async function keyPointsFrom(article: { excerpt: string; content: unknown }): Promise<string[]> {
  const { blocksToPlainText } = await import('@budgettrellis/content-engine');
  const plain = blocksToPlainText(articleBlocks({ content: article.content }));
  return plain
    .split(/(?<=\.)\s+/)
    .filter((s) => s.length > 30)
    .slice(0, 8);
}

export async function generateCreativeBatch(
  articleId: string,
  opts: {
    count?: number;
    provider?: IdeationProvider;
    imagePolicy?: 'paid' | 'reuse-existing';
  } = {},
): Promise<GenerateBatchResult> {
  const count = Math.min(8, Math.max(3, opts.count ?? 6));
  const db = getDb();
  const article = await db.article.findUniqueOrThrow({
    where: { id: articleId },
    include: { category: true },
  });
  assertArtifactSelectionForPromisedPlan(article);
  const facts = factSheetFor(article);
  const headings = articleBlocks(article)
    .filter((b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading' && b.level === 2)
    .map((b) => b.text);
  const existing = await loadExisting(article.projectId);
  const rejectionMemory = await loadRejectionMemory(articleId);

  const provider =
    opts.provider ??
    (await (async () => {
      const { createRoutedProvider } = await import('./ai-settings');
      return createRoutedProvider('CREATIVE_CONCEPT_GENERATION');
    })().catch((error: Error) => {
      throw new Error(
        `AI ideation unavailable (${error.message}) — configure a text provider or check budgets`,
      );
    }));

  const aiResult = await provider
    .generateStructured<unknown>({
      ...buildIdeationPrompt({
        articleTitle: article.title,
        excerpt: article.excerpt,
        keyPoints: await keyPointsFrom(article),
        facts,
        rejectionMemory,
        activeHeadlines: existing
          .filter((e) => (ACTIVE_STATUSES as readonly string[]).includes(e.status))
          .map((e) => e.headline),
        recentTemplates: existing
          .slice(0, 20)
          .map((e) => e.visualStrategy)
          .filter(Boolean),
        count: Math.max(12, count * 2),
      }),
      task: 'creative-ideation.generate',
      promptVersion: 'creative-ideation@v1',
      temperature: 0.9,
    })
    .catch((error: Error) => {
      throw new Error(`AI ideation call failed: ${error.message}`);
    });

  const validated = candidatesResponseSchema.safeParse(aiResult.data);
  if (!validated.success) {
    return {
      ok: false,
      reason: `AI returned an invalid candidate pool (${validated.error.issues[0]?.path.join('.')} ${validated.error.issues[0]?.message})`,
    };
  }

  const { eligible, funnel } = filterCandidatePool(validated.data.candidates, {
    facts,
    articleHeadings: headings,
    existing,
    rejectionMemory,
  });
  if (eligible.length === 0) {
    return {
      ok: false,
      reason: `all ${funnel.candidates} candidates were filtered out (${funnelSummary(funnel)}) — try generating again`,
      funnel,
    };
  }

  let allowRunway = false;
  try {
    const { getAiSettings } = await import('./ai-settings');
    const settings = await getAiSettings();
    allowRunway = settings.aiAssistedPercent > 0;
  } catch {
    /* default */
  }

  // --- V3 VISUAL-FIRST SELECTION (Parts 4-8) -------------------------------
  // Diversity is a GENERATION constraint: plan distinct composition slots
  // (ONE creative per archetype per batch), then generate the best concept
  // FOR EACH SLOT. Deterministic per-archetype composers guarantee fact-
  // supported slots always fill; a requested six is six or an explicit
  // BATCH_INCOMPLETE with reasons — never a silent five.
  const { planSlots, composeForArchetype, noveltyUsage, THRESHOLDS } =
    await import('./creative-v3');
  const novelty = await noveltyUsage(article.projectId).catch(() => ({
    archetypes: new Map<string, number>(),
    templates: new Map<string, number>(),
  }));
  let photoAssetForReuse: { storageKey: string; id: string } | null = null;
  if (opts.imagePolicy === 'reuse-existing') {
    const asset = await db.mediaAsset
      .findFirst({
        where: { provider: 'runway', kind: 'IMAGE', bytes: { gt: 0 } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, storageKey: true },
      })
      .catch(() => null);
    photoAssetForReuse = asset;
  } else {
    // Paid photo path needs a configured provider; otherwise photo slots
    // are silently excluded and the batch fills with CODE compositions.
    const { resolveRunwayKey } = await import('./visuals');
    photoAssetForReuse = (await resolveRunwayKey().catch(() => undefined))
      ? { storageKey: '', id: 'configured' }
      : null;
  }

  const photoPathAvailable = photoAssetForReuse != null;
  const plan = planSlots({
    article: {
      id: article.id,
      projectId: article.projectId,
      title: article.title,
      slug: article.slug,
      status: article.status,
      excerpt: article.excerpt,
      content: article.content,
    },
    facts,
    count,
    allowRunway: allowRunway && photoPathAvailable,
    recentArchetypes: novelty.archetypes,
  });
  const slotReport: { archetype: string; source: string; reason?: string }[] = [];

  const { creativeHash, structuralSignature, structuralSimilarity, archetypeForLayout } =
    await import('@budgettrellis/creative-engine');
  const { variantForStrategy } = await import('./visuals');
  const candidateArchetype = (c: CreativeCandidate): string => {
    if (c.visualStrategy === 'RUNWAY_LIFESTYLE') return 'PHOTO_COVER';
    if (c.visualStrategy === 'RUNWAY_EDITORIAL') return 'PHOTO_SPLIT';
    if (c.visualStrategy === 'RUNWAY_OBJECT_SCENE') return 'PHOTO_SCENE';
    return archetypeForLayout(variantForStrategy(c.visualStrategy, `${c.angle} ${c.headline}`));
  };

  interface Plan {
    candidate?: CreativeCandidate;
    spec: CreativeSpec;
    hash: string;
    composeMode: string;
  }
  const plans: Plan[] = [];
  const chosen: { headline: string; signature: ReturnType<typeof structuralSignature> }[] = [];
  const incompletes: string[] = [];

  const headlineOk = (h: string) =>
    chosen.every((c) => tokenSimilarity(h.toLowerCase(), c.headline.toLowerCase()) < 0.55);
  const structureOk = (spec: CreativeSpec) => {
    const sig = structuralSignature(spec);
    return chosen.every(
      (c) => structuralSimilarity(sig, c.signature) < THRESHOLDS.sameBatchStructuralBlock,
    );
  };

  const fillSlot = async (slotArchetype: string, slotOpportunity: string): Promise<Plan | null> => {
    const slot = {
      archetype: slotArchetype,
      opportunity: slotOpportunity,
      allowRunway: slotArchetype.startsWith('PHOTO_'),
    };
    // Best AI candidate whose composed archetype matches this slot.
    const matching = eligible
      .filter((c) => candidateArchetype(c) === slot.archetype)
      .sort(
        (a, b) =>
          (/\$|\d/.test(b.headline) ? 1 : 0) - (/\$|\d/.test(a.headline) ? 1 : 0) ||
          b.headline.length - a.headline.length,
      );
    let spec: CreativeSpec | null = null;
    let candidate: CreativeCandidate | undefined;
    for (const c of matching) {
      if (!headlineOk(c.headline)) {
        slotReport.push({
          archetype: slot.archetype,
          source: 'rejected',
          reason: 'HEADLINE_NEAR_DUPLICATE',
        });
        return null;
      }
      const { composeConceptCreative } = await import('./visuals');
      const composed = await composeConceptCreative({
        articleId,
        concept: {
          id: `candidate-${c.angle}`,
          headline: c.headline,
          subheadline: c.subheadline,
          angle: c.angle,
          visualStrategy: c.visualStrategy,
          hookType: HOOK_MAP[c.hookType] ?? 'NUMBER',
        },
        articleTitle: article.title,
        article: {
          title: article.title,
          slug: article.slug,
          content: article.content,
          excerpt: article.excerpt,
        },
      });
      const trial = composed.creativeSpec;
      if (c.checklistItems && c.checklistItems.length >= 3 && Array.isArray(trial.data.items)) {
        trial.data = { ...trial.data, items: c.checklistItems };
      }
      trial.data = {
        ...trial.data,
        scrollStopMechanism: mechanismFor(trial.hookType, trial.templateKey),
        density: c.density,
      };
      if (!structureOk(trial)) {
        slotReport.push({
          archetype: slot.archetype,
          source: 'rejected',
          reason: 'STRUCTURAL_NEAR_DUPLICATE',
        });
        return null;
      }
      spec = trial;
      candidate = c;
      break;
    }
    // Deterministic fallback FOR THE SLOT (free, fact-driven) — including
    // the photo slot under reuse-existing policy (no paid call).
    // Deterministic fallback FOR THE SLOT (free, fact-driven) — including
    // the photo slot under reuse-existing policy (no paid call). Two
    // headline variants are tried so stale reused defaults do not collide
    // with rejection history.
    if (!spec) {
      for (const headlineIndex of [0, 1]) {
        const attempt = composeForArchetype(
          {
            title: article.title,
            slug: article.slug,
            excerpt: article.excerpt,
            content: article.content,
          },
          facts,
          slot.archetype,
          headlineIndex,
        );
        if (!attempt) break;
        if (slot.archetype.startsWith('PHOTO_')) {
          if (opts.imagePolicy === 'reuse-existing' && photoAssetForReuse?.storageKey) {
            try {
              const { getStorage } = await import('@budgettrellis/shared');
              const bytes = await getStorage().get(photoAssetForReuse.storageKey);
              attempt.data = {
                ...attempt.data,
                backgroundImage: `data:image/jpeg;base64,${bytes.toString('base64')}`,
                visualMode: 'RUNWAY',
              };
            } catch {
              slotReport.push({
                archetype: slot.archetype,
                source: 'unfilled',
                reason: 'BATCH_SLOT_UNFILLED (reuse asset unreadable)',
              });
              incompletes.push(`${slot.archetype}: reusable photo asset could not be read`);
              return null;
            }
          } else {
            slotReport.push({
              archetype: slot.archetype,
              source: 'unfilled',
              reason: 'BATCH_SLOT_UNFILLED (photo without image path)',
            });
            incompletes.push(
              `${slot.archetype}: photo slot requires paid imagery or a reusable asset`,
            );
            return null;
          }
        }
        const historyOk = !existing.some(
          (e) => tokenSimilarity(attempt.headline.toLowerCase(), e.headline.toLowerCase()) >= 0.55,
        );
        if (!historyOk) {
          slotReport.push({
            archetype: slot.archetype,
            source: 'rejected',
            reason: 'REJECTED_HISTORY_HEADLINE',
          });
          continue;
        }
        if (headlineOk(attempt.headline) && structureOk(attempt)) {
          spec = attempt;
          break;
        }
      }
    }
    if (!spec) {
      slotReport.push({
        archetype: slot.archetype,
        source: 'unfilled',
        reason: 'BATCH_SLOT_UNFILLED',
      });
      incompletes.push(`${slot.archetype}: no valid candidate or deterministic composition`);
      return null;
    }
    const hash = creativeHash(spec);
    if (existing.some((e) => e.contentHash === hash)) {
      slotReport.push({
        archetype: slot.archetype,
        source: 'unfilled',
        reason: 'DUPLICATE_ARTIFACT',
      });
      incompletes.push(`${slot.archetype}: exact artifact already exists`);
      return null;
    }
    slotReport.push({ archetype: slot.archetype, source: candidate ? 'ai' : 'deterministic' });
    chosen.push({ headline: spec.headline, signature: structuralSignature(spec) });
    return {
      candidate: candidate ?? undefined,
      spec,
      hash,
      composeMode: candidate ? 'ai-candidate' : 'deterministic-slot',
    };
  };

  for (const slot of plan.slots) {
    const filled = await fillSlot(slot.archetype, slot.opportunity);
    if (filled) plans.push(filled);
  }
  // Bounded refill (Part 8): a slot whose archetype blocks structurally (or
  // has no composer) is retried with UNUSED fillable archetypes — max two
  // substitutes per gap — before declaring BATCH_INCOMPLETE.
  if (plans.length < count) {
    const used = new Set([
      ...plan.slots.map((sl) => sl.archetype),
      ...plans.map((pl) => structuralSignature(pl.spec).compositionArchetype),
    ]);
    const { fillableArchetypes } = await import('./creative-v3');
    const substitutes = fillableArchetypes(
      { title: article.title, excerpt: article.excerpt, content: article.content },
      facts,
      { includePhoto: false },
    )
      .filter((a) => !used.has(a))
      .sort((a, b) => (novelty.archetypes.get(a) ?? 0) - (novelty.archetypes.get(b) ?? 0));
    for (const substitute of substitutes.slice(0, (count - plans.length) * 3)) {
      if (plans.length >= count) break;
      const filled = await fillSlot(substitute, 'refill: substituted composition');
      if (filled) {
        slotReport.push({ archetype: substitute, source: 'refill' });
        plans.push(filled);
      }
    }
  }
  const selected = plans.map((p) => p.spec);
  funnel.selected = selected.length;
  if (plans.length >= count) incompletes.length = 0; // refill completed the batch
  if (plans.length < count) {
    const missing = count - plans.length;
    incompletes.unshift(
      `${missing} slot(s) unfilled — planned ${plan.slots.length} of ${count} (fillable compositions: article facts/archetype support)`,
    );
  }

  // Only identity allocation and inserts are serialized; AI/rendering stay
  // outside the transaction. Concurrent requests cannot share a batch number.
  const created: BatchCreationInfo[] = [];
  const batchSeq = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${articleId}`}))`;
    const batchRows = await tx.creative.findMany({
      where: { articleId },
      select: { generationMeta: true },
    });
    const seq =
      1 +
      batchRows.reduce(
        (max, r) =>
          Math.max(max, Number((r.generationMeta as { batchSeq?: number } | null)?.batchSeq ?? 0)),
        0,
      );
    const batchId = randomUUID();
    for (const plan of plans) {
      const { candidate, spec, hash, composeMode } = plan;
      const id = randomUUID();
      const result = await tx.creative.createMany({
        skipDuplicates: true,
        data: [
          {
            id,
            publicId: newCreativePublicId(),
            projectId: article.projectId,
            articleId,
            templateKey: spec.templateKey,
            family: spec.family,
            hookType: spec.hookType,
            layout: spec.layout,
            headline: spec.headline,
            subtitle: spec.subtitle,
            cta: spec.cta,
            data: JSON.parse(JSON.stringify(spec.data)) as Prisma.InputJsonValue,
            contentHash: hash,
            status: 'CONCEPT',
            generationMeta: {
              source: 'ai-ideation',
              palette: spec.palette,
              provider: aiResult.meta.provider,
              model: aiResult.meta.model,
              batchSeq: seq,
              batchId,
              visualStrategy: candidate?.visualStrategy,
              visualMode:
                spec.data.visualMode ??
                ((candidate?.visualStrategy ?? '').startsWith('RUNWAY_') ? 'RUNWAY' : 'CODE'),
              density: candidate?.density,
              scrollStopMechanism: spec.data.scrollStopMechanism,
              ...(candidate
                ? {
                    candidate: {
                      angle: candidate.angle,
                      audience: candidate.audience,
                      intent: candidate.intent,
                      visualFocalPoint: candidate.visualFocalPoint,
                      informationStructure: candidate.informationStructure,
                      scrollStopRationale: candidate.scrollStopMechanism,
                      ...(candidate.runwaySceneIntent
                        ? { runwaySceneIntent: candidate.runwaySceneIntent }
                        : {}),
                    },
                  }
                : { slotSource: 'deterministic' }),
              composeMode,
            } as Prisma.InputJsonValue,
          },
        ],
      });
      if (!result.count) {
        funnel.dropped.exactArtifact++;
        continue;
      }
      created.push({
        id,
        templateKey: spec.templateKey,
        family: spec.family,
        headline: spec.headline,
        visualMode: spec.data.visualMode ?? 'CODE',
      });
    }
    return seq;
  });
  for (const row of created) {
    await guardCreativeMath(row.id).catch(() => {});
    await assessCreativeSimilarity(row.id).catch(() => {});
    await assignBoardRecommendation(row.id).catch(() => {});
  }

  const { enqueue } = await import('@budgettrellis/queue');
  for (const c of created)
    await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId: c.id } });

  return {
    ok: created.length > 0,
    reason:
      created.length === 0
        ? 'every finalist collapsed to an existing composition — try generating again'
        : undefined,
    created,
    funnel,
    batchSeq,
    provider: aiResult.meta.provider,
    model: aiResult.meta.model,
    slotReport,
    incomplete: incompletes.length > 0 ? incompletes : undefined,
  };
}

export function funnelSummary(funnel: FunnelReport): string {
  const drops: string[] = [];
  if (funnel.dropped.weak) drops.push(`${funnel.dropped.weak} weak`);
  if (funnel.dropped.math) drops.push(`${funnel.dropped.math} math-incompatible`);
  if (funnel.dropped.similar) drops.push(`${funnel.dropped.similar} too similar`);
  if (funnel.dropped.rejectedHistory)
    drops.push(`${funnel.dropped.rejectedHistory} rejected-history`);
  if (funnel.dropped.exactArtifact) drops.push(`${funnel.dropped.exactArtifact} exact duplicates`);
  if (funnel.dropped.invalidSchema) drops.push(`${funnel.dropped.invalidSchema} malformed`);
  return `${funnel.candidates} candidates${drops.length ? ` → ${drops.join(' + ')}` : ''} → ${funnel.eligible} eligible → ${funnel.selected} selected`;
}

// ---------------------------------------------------------------------------
// FULL_REWORK successor (single candidate, rejection-aware)
// ---------------------------------------------------------------------------

export type SuccessorResult =
  | { ok: true; spec: CreativeSpec; variant: string; candidate: CreativeCandidate }
  | { ok: false; reason: string };

export async function generateSuccessorForRejection(old: Creative): Promise<SuccessorResult> {
  const db = getDb();
  const article = old.articleId
    ? await db.article.findUnique({ where: { id: old.articleId }, include: { category: true } })
    : null;
  if (!article) return { ok: false, reason: 'no linked article' };
  const facts = factSheetFor(article);
  const headings = articleBlocks(article)
    .filter((b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading' && b.level === 2)
    .map((b) => b.text);
  const existing = await loadExisting(old.projectId);
  const rejectionMemory = await loadRejectionMemory(article.id);

  let provider: IdeationProvider;
  try {
    const { createRoutedProvider } = await import('./ai-settings');
    provider = await createRoutedProvider('CREATIVE_CONCEPT_GENERATION');
  } catch (error) {
    return {
      ok: false,
      reason: `AI ideation unavailable (${error instanceof Error ? error.message : 'unknown'})`,
    };
  }
  const aiResult = await provider
    .generateStructured<unknown>({
      ...buildIdeationPrompt({
        articleTitle: article.title,
        excerpt: article.excerpt,
        keyPoints: await keyPointsFrom(article),
        facts,
        rejectionMemory: [
          {
            creativeId: old.id,
            headline: old.headline,
            family: old.family,
            hookType: old.hookType,
            templateKey: old.templateKey,
            visualStrategy:
              (old.generationMeta as { visualStrategy?: string } | null)?.visualStrategy ?? '',
            rejection: (old.generationMeta as { rejection?: StoredRejection } | null)
              ?.rejection ?? { reason: 'NOT_USEFUL', at: '' },
          },
          ...rejectionMemory.filter((r) => r.creativeId !== old.id),
        ],
        activeHeadlines: existing
          .filter((e) => (ACTIVE_STATUSES as readonly string[]).includes(e.status))
          .map((e) => e.headline),
        recentTemplates: existing
          .slice(0, 20)
          .map((e) => e.visualStrategy)
          .filter(Boolean),
        count: 1,
      }),
      task: 'creative-ideation.rework',
      promptVersion: 'creative-ideation@v1',
      temperature: 0.95,
    })
    .catch((error: Error) => ({
      data: null as unknown,
      meta: { provider: 'none', model: 'none' },
      error,
    }));

  const single = z
    .object({ candidates: z.array(z.unknown()).min(1).max(3) })
    .safeParse(aiResult.data);
  if (!single.success) return { ok: false, reason: 'AI returned no valid successor candidate' };
  const { eligible } = filterCandidatePool(single.data.candidates, {
    facts,
    articleHeadings: headings,
    existing,
    rejectionMemory,
  });
  if (eligible.length === 0)
    return { ok: false, reason: 'successor candidates were all filtered out' };
  const candidate = eligible[0]!;

  const { composeConceptCreative } = await import('./visuals');
  const composed = await composeConceptCreative({
    articleId: article.id,
    concept: {
      id: `rework-${old.id}`,
      headline: candidate.headline,
      subheadline: candidate.subheadline,
      angle: candidate.angle,
      visualStrategy: candidate?.visualStrategy,
      hookType: HOOK_MAP[candidate.hookType] ?? 'NUMBER',
    },
    articleTitle: article.title,
    article: {
      title: article.title,
      slug: article.slug,
      content: article.content,
      excerpt: article.excerpt,
    },
  });
  const spec = composed.creativeSpec;
  if (
    candidate.checklistItems &&
    candidate.checklistItems.length >= 3 &&
    Array.isArray(spec.data.items)
  ) {
    spec.data = { ...spec.data, items: candidate.checklistItems };
  }
  spec.data = {
    ...spec.data,
    scrollStopMechanism:
      candidate.scrollStopMechanism || mechanismFor(spec.hookType, spec.templateKey),
  };
  return { ok: true, spec, variant: spec.layout, candidate };
}
