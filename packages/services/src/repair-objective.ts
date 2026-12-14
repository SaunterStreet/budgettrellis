/** Explicit repair purpose. Pure evidence checks; never a replacement for hard QA. */
import { tokenSimilarity } from '@budgettrellis/shared';
import {
  goldenFamily,
  renderGoldenSpec,
  structuralSignature,
  structuralSimilarity,
  V3_SIMILARITY_THRESHOLDS,
  type CreativeSpec,
} from '@budgettrellis/creative-engine';
import { CRITIC_REASONS, type CriticResult } from './v4/contracts';
import type { ReworkMode } from './creative-lifecycle';
export interface RepairObjective {
  version: 'targeted-repair@1';
  mode: ReworkMode;
  reasonCodes: (typeof CRITIC_REASONS)[number][];
  semanticReasons: string[];
  requiresCritic: boolean;
}
export function repairObjective(
  mode: ReworkMode,
  metadata: unknown,
  semanticReasons: string[] = [],
): RepairObjective {
  const meta = (metadata ?? {}) as { visualCritic?: { result?: { problems?: unknown } } };
  const problems = meta.visualCritic?.result?.problems;
  const reasonCodes = Array.isArray(problems)
    ? [
        ...new Set(
          problems.filter((r): r is (typeof CRITIC_REASONS)[number] => CRITIC_REASONS.includes(r)),
        ),
      ]
    : [];
  return {
    version: 'targeted-repair@1',
    mode,
    reasonCodes,
    semanticReasons,
    requiresCritic: reasonCodes.length > 0,
  };
}
const normalized = (s: string) =>
  s
    .toLowerCase()
    .replace(/^your next step:\s*/, '')
    .replace(/\s*[—–-]\s*start here$/, '')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
/** Only count grounded visible information, not adjectives or declared recipe labels. */
export function repairInformation(spec: CreativeSpec) {
  if (!goldenFamily(spec.templateKey)) return [];
  const nodes = renderGoldenSpec(spec).semanticManifest.nodes;
  return [
    ...new Set(
      nodes.flatMap((n) =>
        n.factId
          ? ['fact:' + n.factId]
          : n.role === 'TOTAL' || n.role === 'RESULT'
            ? [`${n.role}:${n.value}`]
            : [],
      ),
    ),
  ];
}
export function validateRepairObjective(
  objective: RepairObjective,
  parent: CreativeSpec,
  candidate: CreativeSpec,
): string[] {
  const reasons: string[] = [];
  const geometry = structuralSimilarity(
    structuralSignature(parent),
    structuralSignature(candidate),
  );
  if (
    objective.mode === 'COPY' &&
    tokenSimilarity(normalized(parent.headline), normalized(candidate.headline)) >= 0.95
  )
    reasons.push('REPAIR_NO_MATERIAL_COPY_CHANGE');
  if (
    (objective.mode === 'LAYOUT' || objective.reasonCodes.includes('GENERIC_LAYOUT')) &&
    geometry >= V3_SIMILARITY_THRESHOLDS.sameBatchStructuralBlock
  )
    reasons.push('REPAIR_GEOMETRY_UNCHANGED');
  if (
    objective.reasonCodes.includes('LOW_INFORMATION_VALUE') ||
    objective.reasonCodes.includes('TOO_SPARSE')
  ) {
    const before = repairInformation(parent),
      after = repairInformation(candidate);
    if (!after.some((x) => !before.includes(x)) || after.length <= before.length)
      reasons.push('REPAIR_INFORMATION_NOT_IMPROVED');
  }
  if (
    objective.reasonCodes.includes('CTA_TOO_WEAK') &&
    tokenSimilarity(normalized(parent.cta), normalized(candidate.cta)) >= 0.8
  )
    reasons.push('REPAIR_CTA_UNCHANGED');
  if (
    objective.mode === 'VISUAL' &&
    objective.reasonCodes.some((r) =>
      ['LOW_INFORMATION_VALUE', 'COLD_CONTEXT_FAIL', 'UNCLEAR_PROMISE'].includes(r),
    )
  )
    reasons.push('REPAIR_MODE_CANNOT_SOLVE_CONTENT');
  return reasons;
}
/** For ordinary approval, subjective findings remain advisory. For targeted repair,
 * unresolved requested findings mean the operation did not achieve its own purpose. */
export function validateRepairCritic(objective: RepairObjective, result?: CriticResult): string[] {
  if (!objective.requiresCritic) return [];
  if (!result) return ['REPAIR_CRITIC_UNAVAILABLE'];
  const unresolved = objective.reasonCodes.filter((r) => result.problems.includes(r));
  const introduced = result.problems.filter((r) => !objective.reasonCodes.includes(r));
  if (introduced.length) return introduced.map((r) => 'REPAIR_INTRODUCED_PROBLEM:' + r);
  if (unresolved.length === objective.reasonCodes.length)
    return unresolved.map((r) => 'REPAIR_TARGET_UNRESOLVED:' + r);
  // A strict subset is observable improvement, not a claim that all taste issues vanished.
  return [];
}
