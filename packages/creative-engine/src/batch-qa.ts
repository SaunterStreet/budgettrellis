import { ARTIFACT_TEMPLATE, renderArtifactSpec } from './artifact/spec';
/** Authoritative pure current-batch QA. History must be selected out by the caller. */
import { BATCH_CLASS_CAP, checkBatchDiversity } from './variation';
import {
  compareCreatives,
  perceptualFromGenerationMeta,
  V3_SIMILARITY_THRESHOLDS as limits,
} from './similarity';
import { structuralSignature } from './composition';
import type { CreativeSpec } from './types';
import { certifiedPortfolioPackage } from './artifact/portfolio';
export interface BatchMember {
  id: string;
  spec: CreativeSpec;
  generationMeta?: unknown;
}

function templateClass(spec: CreativeSpec): string {
  if (spec.templateKey.startsWith('v4.3.')) return `v4.3.${spec.layout}`;
  if (spec.templateKey === ARTIFACT_TEMPLATE) {
    try {
      // The adapter is shared transport, not a single presentation. Verify the
      // canonical source-bound geometry before classifying its actual kind.
      const rendered = renderArtifactSpec(spec);
      return `${ARTIFACT_TEMPLATE}.${rendered.artifact.kind}.${spec.data.presentation}`;
    } catch {
      /* Invalid provenance cannot gain a more permissive classification. */
    }
  }
  return spec.templateKey;
}

export function evaluateCurrentBatch(members: readonly BatchMember[]) {
  // A portfolio deliberately repeats the same complete reader utility. Its
  // variety is material information design, not new claims/headlines/CTAs.
  // Every member must recompile against one sealed source before this distinct
  // batch contract applies. Arbitrary metadata cannot suppress legacy QA.
  const portfolio = certifiedPortfolioPackage(members);
  const report = checkBatchDiversity(
    members.map((c) => ({
      id: c.id,
      ...c.spec,
      // V4.3 concept creatives share ONE templateKey by construction — the
      // per-template class cap must classify by the CONCEPT (spec.layout
      // carries the conceptId), or every concept beyond the second is wrongly
      // flagged as the same template. A repeated concept still hits the cap.
      templateKey: templateClass(c.spec),
      visualStrategy:
        (c.generationMeta as { visualStrategy?: string } | null)?.visualStrategy ??
        c.spec.data.visualStrategy,
      compositionArchetype: structuralSignature(c.spec).compositionArchetype,
    })),
    { maxPerClass: BATCH_CLASS_CAP },
  );
  if (portfolio) report.violations = [];
  const pairs: {
    a: string;
    b: string;
    semantic: number;
    structural: number;
    perceptual: number | null;
    layoutGrid: number | null;
  }[] = [];
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++) {
      const a = members[i]!,
        b = members[j]!;
      const input = (c: BatchMember) => ({
        headline: c.spec.headline,
        subtitle: c.spec.subtitle,
        spec: c.spec,
        perceptual: perceptualFromGenerationMeta(c.generationMeta),
      });
      const layers = compareCreatives(input(a), input(b));
      pairs.push({ a: a.id, b: b.id, ...layers });
      const label = `${a.id} vs ${b.id} ("${a.spec.headline.slice(0, 26)}" / "${b.spec.headline.slice(0, 26)}")`;
      if (!portfolio && layers.structural >= limits.sameBatchStructuralBlock)
        report.violations.push(
          `STRUCTURAL_NEAR_DUPLICATE ${label} (score ${layers.structural.toFixed(2)} >= ${limits.sameBatchStructuralBlock})`,
        );
      // Whole-canvas fingerprints include identical source text and chrome.
      // Certified portfolio geometry/topology is the materiality authority;
      // this scalar remains visible in pairs, never overrides source/fit QA.
      if (
        !portfolio &&
        layers.perceptual != null &&
        layers.perceptual >= limits.sameBatchPerceptualBlock
      )
        report.violations.push(
          `PERCEPTUAL_NEAR_DUPLICATE ${label} (score ${layers.perceptual.toFixed(2)} >= ${limits.sameBatchPerceptualBlock})`,
        );
      // layoutGrid stays ADVISORY: calibration on the legacy recipe corpus showed
      // genuinely distinct siblings scoring 0.90-0.99 on the coarse 6x9 occupancy
      // grid (shared chrome dominates), so a hard gate here would misfire.
    }
  const violations = [...new Set(report.violations)];
  return { passed: !violations.length, violations, pairs };
}
