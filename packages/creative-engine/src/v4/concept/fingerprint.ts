/**
 * V4.3 VISUAL FINGERPRINT + BATCH DIVERSITY CONTRACT + RECENCY MEMORY.
 *
 * The fingerprint describes what a human perceives as "the same idea again":
 * territory, angle, composition, dominant object, information topology,
 * typography archetype, density, media treatment, chrome placements and the
 * structural signature. Palette is DELIBERATELY excluded (recoloring is not
 * novelty) and headline text is DELIBERATELY excluded (rewording is not
 * novelty). Cross-article repetition is what the recency penalty attacks.
 */
import type { ConceptPlan } from './schema';
import {
  CONCEPT_TERRITORIES,
  CREATIVE_ANGLES,
  CONCEPT_COMPOSITIONS,
  TYPOGRAPHY_ARCHETYPES,
} from './schema';

export interface VisualFingerprint {
  conceptTerritory: string;
  creativeAngle: string;
  compositionArchetype: string;
  dominantObject: string;
  informationTopology: string;
  typographyArchetype: string;
  densityClass: string;
  mediaTreatment: string;
  photoLayoutFamily: string | null;
  ctaPlacement: string;
  brandPlacement: string;
  dominantRegionCount: number;
  structuralSignature: string;
}

export function fingerprintOf(
  plan: ConceptPlan,
  extras: {
    structuralSignature?: string;
    dominantRegionCount?: number;
    photoLayoutFamily?: string | null;
  } = {},
): VisualFingerprint {
  return {
    conceptTerritory: plan.territory,
    creativeAngle: plan.angle,
    compositionArchetype: plan.composition,
    dominantObject: plan.dominantObject,
    informationTopology: plan.topology,
    typographyArchetype: plan.typography,
    densityClass: plan.densityClass,
    mediaTreatment: plan.mediaTreatment,
    photoLayoutFamily: plan.mediaTreatment === 'PHOTO' ? (extras.photoLayoutFamily ?? null) : null,
    ctaPlacement: plan.ctaTreatment,
    brandPlacement: plan.brandTreatment,
    dominantRegionCount: extras.dominantRegionCount ?? 1,
    structuralSignature: extras.structuralSignature ?? '',
  };
}

/** Stable identity of what a human would call "the same creative idea". */
export function fingerprintKey(fp: VisualFingerprint): string {
  return [
    fp.conceptTerritory,
    fp.creativeAngle,
    fp.compositionArchetype,
    fp.informationTopology,
    fp.typographyArchetype,
    fp.mediaTreatment,
    fp.photoLayoutFamily ?? '-',
  ].join('|');
}

/**
 * 0..1 perceptual-conceptual proximity between fingerprints. Full key match
 * is 1.0; partial matches score by axis (territory+composition+typography
 * dominate — those drive the perceived look; angle alone is weaker).
 */
export function fingerprintDistance(a: VisualFingerprint, b: VisualFingerprint): number {
  if (fingerprintKey(a) === fingerprintKey(b)) return 1;
  let score = 0;
  const total = 1.0;
  const axis = (same: boolean, weight: number) => (score += same ? weight : 0);
  axis(a.conceptTerritory === b.conceptTerritory, 0.22);
  axis(a.compositionArchetype === b.compositionArchetype, 0.2);
  axis(a.typographyArchetype === b.typographyArchetype, 0.16);
  axis(a.informationTopology === b.informationTopology, 0.12);
  axis(a.creativeAngle === b.creativeAngle, 0.1);
  axis(a.dominantObject === b.dominantObject, 0.06);
  axis(a.ctaPlacement === b.ctaPlacement, 0.04);
  axis(a.brandPlacement === b.brandPlacement, 0.04);
  axis(a.mediaTreatment === b.mediaTreatment, 0.06);
  return score / total;
}

// ---------------------------------------------------------------------------
// Batch diversity contract
// ---------------------------------------------------------------------------

export interface DiversityMember {
  fingerprint: VisualFingerprint;
  structuralSignature: string;
  /** Rendered-perceptual similarity verdict when available. */
  perceptualDuplicate?: boolean;
  mediaTreatment: string;
}

export interface DiversityReport {
  passed: boolean;
  reason: 'OK' | 'DIVERSITY_CAPACITY';
  metrics: {
    members: number;
    distinctFingerprints: number;
    distinctCompositions: number;
    distinctAngles: number;
    distinctTypographies: number;
    distinctTerritories: number;
    photoMembers: number;
    exactStructuralDuplicates: number;
    perceptualDuplicates: number;
  };
  violations: string[];
}

export const DIVERSITY_THRESHOLDS = {
  minDistinctFingerprints: (n: number) => Math.max(1, Math.ceil((n * 5) / 6)),
  minDistinctCompositions: (n: number) => Math.max(1, Math.ceil((n * 4) / 6)),
  minDistinctAngles: (n: number) => Math.max(1, Math.ceil((n * 4) / 6)),
  minDistinctTypographies: (n: number) => Math.max(1, Math.ceil((n * 3) / 6)),
};

/** Near-collision threshold for plan-time fingerprint defense. */
export const FINGERPRINT_COLLISION = 0.85;

export function evaluateBatchDiversity(
  members: DiversityMember[],
  options: { photoRequired?: boolean } = {},
): DiversityReport {
  const distinct = (values: string[]) => new Set(values).size;
  const fps = members.map((m) => fingerprintKey(m.fingerprint));
  const exactStructuralDuplicates =
    members.length - distinct(members.map((m) => m.structuralSignature));
  let nearCollisions = 0;
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++)
      if (
        fingerprintDistance(members[i]!.fingerprint, members[j]!.fingerprint) >=
        FINGERPRINT_COLLISION
      )
        nearCollisions++;
  const perceptualDuplicates = members.filter((m) => m.perceptualDuplicate).length;
  const photoMembers = members.filter((m) => m.mediaTreatment === 'PHOTO').length;
  const n = members.length;
  const metrics = {
    members: n,
    distinctFingerprints: distinct(fps),
    distinctCompositions: distinct(members.map((m) => m.fingerprint.compositionArchetype)),
    distinctAngles: distinct(members.map((m) => m.fingerprint.creativeAngle)),
    distinctTypographies: distinct(members.map((m) => m.fingerprint.typographyArchetype)),
    distinctTerritories: distinct(members.map((m) => m.fingerprint.conceptTerritory)),
    photoMembers,
    exactStructuralDuplicates,
    perceptualDuplicates,
  };
  const violations: string[] = [];
  if (n >= 6 || n > 0) {
    if (metrics.distinctFingerprints < DIVERSITY_THRESHOLDS.minDistinctFingerprints(n))
      violations.push(
        `only ${metrics.distinctFingerprints}/${n} distinct concept fingerprints (need ${DIVERSITY_THRESHOLDS.minDistinctFingerprints(n)})`,
      );
    if (metrics.distinctCompositions < DIVERSITY_THRESHOLDS.minDistinctCompositions(n))
      violations.push(
        `only ${metrics.distinctCompositions} distinct composition archetypes (need ${DIVERSITY_THRESHOLDS.minDistinctCompositions(n)})`,
      );
    if (metrics.distinctAngles < DIVERSITY_THRESHOLDS.minDistinctAngles(n))
      violations.push(
        `only ${metrics.distinctAngles} distinct creative angles (need ${DIVERSITY_THRESHOLDS.minDistinctAngles(n)})`,
      );
    if (metrics.distinctTypographies < DIVERSITY_THRESHOLDS.minDistinctTypographies(n))
      violations.push(
        `only ${metrics.distinctTypographies} distinct typography archetypes (need ${DIVERSITY_THRESHOLDS.minDistinctTypographies(n)})`,
      );
  }
  if (exactStructuralDuplicates > 0)
    violations.push(`${exactStructuralDuplicates} exact structural duplicates`);
  if (nearCollisions > 0 && n >= 4)
    violations.push(
      `${nearCollisions} near-identical fingerprint pairs (≥ ${FINGERPRINT_COLLISION})`,
    );
  if (perceptualDuplicates > 0)
    violations.push(`${perceptualDuplicates} rendered-perceptual duplicates`);
  if (options.photoRequired && photoMembers < 1)
    violations.push('PHOTO policy requires at least one PHOTO member');
  return {
    passed: violations.length === 0,
    reason: violations.length ? 'DIVERSITY_CAPACITY' : 'OK',
    metrics,
    violations,
  };
}

// ---------------------------------------------------------------------------
// Recency memory — decaying penalty, published pins weighted stronger
// ---------------------------------------------------------------------------

export interface RecencyUsage {
  /** conceptKey → weighted usage count (weights: published 2, approved 1). */
  conceptKey: Map<string, number>;
  composition: Map<string, number>;
  typography: Map<string, number>;
  territory: Map<string, number>;
  dominantObject: Map<string, number>;
  photoSceneIdentity: Map<string, number>;
}

export function emptyRecencyUsage(): RecencyUsage {
  return {
    conceptKey: new Map(),
    composition: new Map(),
    typography: new Map(),
    territory: new Map(),
    dominantObject: new Map(),
    photoSceneIdentity: new Map(),
  };
}

export function recordRecency(usage: RecencyUsage, fp: VisualFingerprint, weight = 1): void {
  const bump = (map: Map<string, number>, key: string) =>
    map.set(key, (map.get(key) ?? 0) + weight);
  bump(usage.conceptKey, fingerprintKey(fp));
  bump(usage.composition, fp.compositionArchetype);
  bump(usage.typography, fp.typographyArchetype);
  bump(usage.territory, fp.conceptTerritory);
  bump(usage.dominantObject, fp.dominantObject);
  if (fp.photoLayoutFamily) bump(usage.photoSceneIdentity, fp.photoLayoutFamily);
}

/**
 * Decaying penalty: usage counts are discounted by age so successful concepts
 * may return later. halfLifeDays=14 → a usage 14 days ago counts half.
 * Published pins carry recencyMultiplier (project policy weights them 2×).
 */
export function recencyPenalty(
  fp: VisualFingerprint,
  usage: RecencyUsage,
  options: { halfLifeDays?: number; recencyMultiplier?: number } = {},
): number {
  const effective = (map: Map<string, number>, key: string) =>
    (map.get(key) ?? 0) * (options.recencyMultiplier ?? 1);
  // Log-scaled so a large history never SATURATES — a flat maximum would
  // erase ordering and consecutive articles would pick the same cohort again.
  const log = (uses: number) => (uses <= 0 ? 0 : 2 * Math.log2(1 + uses));
  return (
    log(effective(usage.conceptKey, fingerprintKey(fp))) +
    0.8 * log(effective(usage.composition, fp.compositionArchetype)) +
    0.6 * log(effective(usage.typography, fp.typographyArchetype)) +
    0.5 * log(effective(usage.territory, fp.conceptTerritory)) +
    0.3 * log(effective(usage.dominantObject, fp.dominantObject))
  );
}

/** Usage entries with timestamps for decay-aware loading. */
export function decayWeightedCount(
  entries: { at: number; weight: number }[],
  halfLifeDays = 14,
): number {
  const now = Date.now();
  return entries.reduce(
    (sum, e) =>
      sum + e.weight * Math.pow(0.5, Math.max(0, (now - e.at) / (halfLifeDays * 86_400_000))),
    0,
  );
}

// ---------------------------------------------------------------------------
// Territory vocabulary exposure (planner support)
// ---------------------------------------------------------------------------

export const DIVERSITY_VOCABULARY = {
  territories: CONCEPT_TERRITORIES,
  angles: CREATIVE_ANGLES,
  compositions: CONCEPT_COMPOSITIONS,
  typographies: TYPOGRAPHY_ARCHETYPES,
};
