import { V3_SIMILARITY_THRESHOLDS } from './similarity';
import type { PlannerConfig } from '@budgettrellis/config';
import { contentHash, tokenSimilarity } from '@budgettrellis/shared';
import { dateKeyInZone, zonedTimeToUtc } from '@budgettrellis/shared';
import type { CreativeSpec } from './types';

/**
 * Creative variation & diversity.
 *
 * The planner prevents bursts (10 pins for one article), hook fatigue, and
 * template repetition — while honoring the experimental/established share.
 */

export interface PlannableCreative {
  id: string;
  articleId: string;
  family: string;
  hookType: string;
  templateKey: string;
}

export interface PlannedSlot {
  creativeId: string;
  scheduledFor: Date;
  experimental: boolean;
}

/** Experimental families for V1 (less-proven formats get a share of slots). */
export const EXPERIMENTAL_FAMILIES = new Set([
  'ILLUSTRATION',
  'EDITORIAL',
  'COMPARISON',
  'MINIMAL_TYPOGRAPHY',
]);

/**
 * Choose which creatives publish today and when.
 *
 * Rules (from planner config):
 * - at most `maxPinsPerArticlePerDay` per article
 * - at most `maxPinsPerFamilyPerDay` per creative family
 * - at most `maxPinsPerHookPerDay` per hook type
 * - experimental share of slots reserved when candidates allow
 * - spread across scheduleStartHour..scheduleEndHour in the display timezone
 */
export function planDailyPins(
  candidates: PlannableCreative[],
  config: PlannerConfig,
  date: Date,
): PlannedSlot[] {
  candidates = [...new Map(candidates.map((c) => [c.id, c])).values()];
  const target = Math.min(config.dailyPinTarget, candidates.length);
  const chosen: PlannableCreative[] = [];
  const perArticle = new Map<string, number>();
  const perFamily = new Map<string, number>();
  const perHook = new Map<string, number>();

  const wantExperimental = Math.round(target * config.experimentalCreativeShare);

  const passes = (c: PlannableCreative): boolean =>
    (perArticle.get(c.articleId) ?? 0) < config.maxPinsPerArticlePerDay &&
    (perFamily.get(c.family) ?? 0) < config.maxPinsPerFamilyPerDay &&
    (perHook.get(c.hookType) ?? 0) < config.maxPinsPerHookPerDay;

  const take = (c: PlannableCreative): void => {
    chosen.push(c);
    perArticle.set(c.articleId, (perArticle.get(c.articleId) ?? 0) + 1);
    perFamily.set(c.family, (perFamily.get(c.family) ?? 0) + 1);
    perHook.set(c.hookType, (perHook.get(c.hookType) ?? 0) + 1);
  };

  // Interleave candidates so consecutive slots differ in family.
  const shuffled = roundRobin(candidates);
  const experimentalPool = shuffled.filter((c) => EXPERIMENTAL_FAMILIES.has(c.family));
  const establishedPool = shuffled.filter((c) => !EXPERIMENTAL_FAMILIES.has(c.family));

  for (const c of experimentalPool) {
    if (chosen.filter((x) => EXPERIMENTAL_FAMILIES.has(x.family)).length >= wantExperimental) break;
    if (passes(c)) take(c);
  }
  for (const c of establishedPool) {
    if (chosen.length >= target) break;
    if (passes(c)) take(c);
  }
  // Fill any shortfall from whatever remains.
  for (const c of shuffled) {
    if (chosen.length >= target) break;
    if (!chosen.includes(c) && passes(c)) take(c);
  }

  return roundRobin(chosen).map((c, i) => ({
    creativeId: c.id,
    scheduledFor: scheduleSlot(i, chosen.length, config, date),
    experimental: EXPERIMENTAL_FAMILIES.has(c.family),
  }));
}

/** Spread N pins evenly between start and end hour in the display timezone. */
function scheduleSlot(index: number, total: number, config: PlannerConfig, date: Date): Date {
  const dateKey = dateKeyInZone(date, config.timezone);
  const span = Math.max(1, config.scheduleEndHour - config.scheduleStartHour);
  const minutes = total <= 1 ? 0 : Math.round((index / (total - 1)) * span * 60);
  const totalMin = config.scheduleStartHour * 60 + minutes;
  return zonedTimeToUtc(dateKey, Math.floor(totalMin / 60), totalMin % 60, config.timezone);
}

/** Reorder so consecutive items come from different families when possible. */
function roundRobin(items: PlannableCreative[]): PlannableCreative[] {
  const byFamily = new Map<string, PlannableCreative[]>();
  for (const item of items) {
    const list = byFamily.get(item.family) ?? [];
    list.push(item);
    byFamily.set(item.family, list);
  }
  const queues = [...byFamily.values()];
  const out: PlannableCreative[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const q of queues) {
      const next = q.shift();
      if (next) {
        out.push(next);
        added = true;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

/** Exact-duplicate hash of a creative spec. */
export function creativeHash(spec: CreativeSpec): string {
  return contentHash({
    family: spec.family,
    layout: spec.layout,
    headline: spec.headline.trim().toLowerCase(),
    subtitle: spec.subtitle.trim().toLowerCase(),
    cta: spec.cta.trim().toLowerCase(),
    data: spec.data,
    // Palette participates in render identity — the same spec with a
    // different curated palette is a different final creative. The legacy
    // default ('sage') is omitted so every pre-palette-system creative
    // keeps its historical hash byte-for-byte (no re-certification churn).
    ...(spec.palette && spec.palette !== 'sage' ? { palette: spec.palette } : {}),
  });
}

export interface SimilarityCandidate {
  id: string;
  headline: string;
  family: string;
}

/**
 * Warn (never block) when a new headline is near-identical to an existing
 * creative's headline in the same family.
 */
export function findSimilarCreatives(
  spec: CreativeSpec,
  existing: SimilarityCandidate[],
  threshold = 0.75,
): { id: string; similarity: number }[] {
  return existing
    .filter((e) => e.family === spec.family)
    .map((e) => ({ id: e.id, similarity: tokenSimilarity(spec.headline, e.headline) }))
    .filter((e) => e.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity);
}

// ---------------------------------------------------------------------------
// Similarity Guard v2 (Phase 10)
// ---------------------------------------------------------------------------

export type SimilarityState = 'UNIQUE' | 'SIMILAR_WARNING' | 'DUPLICATE_BLOCKED';

export interface RichSimilarityCandidate {
  id: string;
  headline: string;
  subtitle?: string;
  family: string;
  hookType?: string;
  templateKey?: string;
  visualStrategy?: string;
  articleId?: string | null;
}

export interface SimilarityAssessment {
  state: SimilarityState;
  /** 0..1 composite similarity against the closest existing creative. */
  score: number;
  reason: string;
  closestId?: string;
}

const BLOCK_THRESHOLD = V3_SIMILARITY_THRESHOLDS.semanticBlock;
const WARN_THRESHOLD = V3_SIMILARITY_THRESHOLDS.semanticWarn;

/**
 * Deterministic composite similarity: headline text dominates, but layout
 * class, hook, strategy, and article compound near-repetition. Exact
 * duplicates (identical normalized headline + family) always block.
 */
export function assessSimilarity(
  candidate: RichSimilarityCandidate,
  existing: RichSimilarityCandidate[],
): SimilarityAssessment {
  let best: { id: string; score: number; parts: string[] } | null = null;
  const normHeadline = normalizeHeadline(candidate.headline);
  for (const e of existing) {
    if (e.id === candidate.id) continue;
    const parts: string[] = [];
    let score = 0;
    const headSim = tokenSimilarity(normHeadline, normalizeHeadline(e.headline));
    score += headSim * 0.6;
    if (headSim >= 0.6) parts.push(`headline ${(headSim * 100).toFixed(0)}%`);
    if (candidate.family && candidate.family === e.family) {
      score += 0.15;
      parts.push('same family');
    }
    if (candidate.hookType && candidate.hookType === e.hookType) {
      score += 0.1;
      parts.push('same hook');
    }
    if (candidate.templateKey && candidate.templateKey === e.templateKey) {
      score += 0.1;
      parts.push('same template');
    }
    if (candidate.visualStrategy && candidate.visualStrategy === e.visualStrategy) {
      score += 0.05;
      parts.push('same visual strategy');
    }
    if (score > 0 && (!best || score > best.score))
      best = { id: e.id, score: Math.min(1, score), parts };
  }
  if (!best) return { state: 'UNIQUE', score: 0, reason: 'no similar existing creative' };
  if (best.score >= BLOCK_THRESHOLD) {
    return {
      state: 'DUPLICATE_BLOCKED',
      score: Math.round(best.score * 100) / 100,
      reason: `too similar to an existing creative (${best.parts.join(', ')})`,
      closestId: best.id,
    };
  }
  if (best.score >= WARN_THRESHOLD) {
    return {
      state: 'SIMILAR_WARNING',
      score: Math.round(best.score * 100) / 100,
      reason: `resembles an existing creative (${best.parts.join(', ')})`,
      closestId: best.id,
    };
  }
  return {
    state: 'UNIQUE',
    score: Math.round(best.score * 100) / 100,
    reason: `closest match ${best.parts.join(', ')}`,
  };
}

function normalizeHeadline(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Batch diversity rules (Phase 11)
// ---------------------------------------------------------------------------

export interface BatchItem {
  id: string;
  headline: string;
  family: string;
  hookType: string;
  templateKey: string;
  cta: string;
  visualStrategy?: string;
  /** Visual composition archetype (business loop Part 1) — REQUIRED for
   * composition rules when provided; semantic fields alone do not prove
   * visual distinctness. */
  compositionArchetype?: string;
}

export interface BatchDiversityReport {
  passed: boolean;
  violations: string[];
}

/**
 * A 6-creative batch must not look like six slides of the same deck:
 * at most 2 per family, 2 per hook, 2 per exact template, 2 per visual
 * strategy; headlines pairwise distinct; at least 2 distinct CTAs.
 *
 * VISUAL composition rules (business loop Part 1): semantic uniqueness
 * alone is insufficient — users see the image first. When archetypes are
 * provided: at most 2 creatives per composition archetype, at least
 * min(4, size-1) distinct archetypes in a normal batch, and never 3 of
 * the same archetype regardless of headline differences.
 */
export const BATCH_CLASS_CAP = 2;

export function checkBatchDiversity(
  items: BatchItem[],
  opts: { maxPerClass?: number } = {},
): BatchDiversityReport {
  const maxPerClass = opts.maxPerClass ?? BATCH_CLASS_CAP;
  const violations: string[] = [];
  const count = <T extends string | undefined>(list: T[]) => {
    const m = new Map<string, number>();
    for (const v of list) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  // Caps must be live from the THIRD member: a cohort is assembled one
  // accept at a time, and a cap breach (3-of-a-kind) that first becomes
  // VISIBLE at the fourth member can then never be repaired — every later
  // candidate inherits the pre-existing violation and is wrongly rejected
  // (the 2026-09-25 BATCH_QA false-capacity incident: accepted-3 were all
  // family CHECKLIST, so all 13 remaining concepts failed as BATCH_QA).
  // `n > maxPerClass` cannot fire before 3 members, so small batches are
  // unaffected; only the incremental growth path changes.
  if (items.length >= 3) {
    const idsFor = (predicate: (i: BatchItem) => boolean) =>
      items
        .filter(predicate)
        .map((i) => i.id)
        .join(',');
    for (const [family, n] of count(items.map((i) => i.family)))
      if (n > maxPerClass)
        violations.push(
          `FAMILY_CAP: ${n} creatives in family ${family} (max ${maxPerClass}) [${idsFor((i) => i.family === family)}]`,
        );
    for (const [hook, n] of count(items.map((i) => i.hookType)))
      if (n > maxPerClass)
        violations.push(
          `HOOK_CAP: ${n} creatives with hook ${hook} (max ${maxPerClass}) [${idsFor((i) => i.hookType === hook)}]`,
        );
    for (const [tpl, n] of count(items.map((i) => i.templateKey)))
      if (n > maxPerClass)
        violations.push(
          `TEMPLATE_CAP: ${n} creatives on template ${tpl} (max ${maxPerClass}) [${idsFor((i) => i.templateKey === tpl)}]`,
        );
    for (const [strat, n] of count(items.map((i) => i.visualStrategy)))
      if (n > maxPerClass)
        violations.push(
          `STRATEGY_CAP: ${n} creatives with strategy ${strat} (max ${maxPerClass}) [${idsFor((i) => i.visualStrategy === strat)}]`,
        );
  }
  // Visual composition diversity: users see the image before the words.
  const archetypes = items
    .map((i) => i.compositionArchetype)
    .filter((a): a is string => Boolean(a));
  if (archetypes.length === items.length && items.length >= 3) {
    for (const [arch, n] of count(archetypes)) {
      if (n > maxPerClass)
        violations.push(
          `ARCHETYPE_CAP: ${n} creatives share composition archetype ${arch} (max ${maxPerClass}) [${items
            .filter((i) => i.compositionArchetype === arch)
            .map((i) => i.id)
            .join(',')}]`,
        );
    }
    const distinct = new Set(archetypes).size;
    const wanted = Math.min(4, items.length - 1);
    if (items.length >= 5 && distinct < Math.min(4, items.length - 2)) {
      violations.push(
        `only ${distinct} distinct composition archetypes in ${items.length} creatives (need ${wanted} for a normal batch)`,
      );
    }
  }
  const ctas = new Set(items.map((i) => i.cta.trim().toLowerCase()).filter(Boolean));
  if (items.length >= 4 && ctas.size < 2) violations.push('all creatives share one CTA wording');
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!,
        b = items[j]!;
      const sim = tokenSimilarity(normalizeHeadline(a.headline), normalizeHeadline(b.headline));
      if (sim >= 0.55)
        violations.push(
          `headlines too similar: "${a.headline.slice(0, 30)}" vs "${b.headline.slice(0, 30)}" (${(sim * 100).toFixed(0)}%)`,
        );
    }
  }
  return { passed: violations.length === 0, violations: [...new Set(violations)] };
}
