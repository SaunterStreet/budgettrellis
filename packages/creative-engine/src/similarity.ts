import type { SimilarityAssessment } from './variation';
/** Pure V3 comparisons and calibrated thresholds. No persistence or service dependency. */
import { tokenSimilarity } from '@budgettrellis/shared';
import { structuralSignature, structuralSimilarity } from './composition';
import { layoutSimilarity, perceptualSimilarity } from './perceptual';
import { artifactUtilityCopy } from './artifact/standalone';
import type { VisualArtifact } from './artifact/model';

export interface SimilarityLayers {
  semantic: number;
  structural: number;
  perceptual: number | null; // null until both have render fingerprints
  layoutGrid: number | null;
}

export const V3_SIMILARITY_THRESHOLDS = {
  /** Same-batch structural block: batch-1 fixture pairs measure ≥0.9. */
  sameBatchStructuralBlock: 0.85,
  /** Same-batch perceptual block — calibrated on real Chromium renders of
   * the batch-1 duplicate pairs (0.91/0.94) vs distinct compositions
   * (≤0.81): 0.85 separates them with margin on both sides. */
  sameBatchPerceptualBlock: 0.85,
  /** Historical similarity is advisory (novelty), not a hard block. */
  historicalStructuralWarn: 0.85,
  sameBatchPerceptualWarn: 0.78,
  semanticBlock: 0.82,
  semanticWarn: 0.62,
};

export interface CompareInput {
  headline: string;
  subtitle?: string;
  spec: Parameters<typeof structuralSignature>[0];
  perceptual?: {
    dHash: string;
    layoutFingerprint: {
      grid: string;
      textAreaRatio: number;
      imageAreaRatio: number;
      occupancyRatio: number;
    };
  } | null;
}

/** The exact semantic layer, independently usable by gates that deliberately
 * treat old structural/perceptual history as advisory. No source rendering. */
export function compareCreativeSemantics(a: CompareInput, b: CompareInput): number {
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9$ ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const sourceArtifact = (spec: CompareInput['spec']) => {
    const data = spec.data as Record<string, unknown> | undefined;
    const artifact = data?.['artifact'] as VisualArtifact | undefined;
    const source = artifact?.payload?.planSource;
    const owner = (data?.['artifactArticle'] as { id?: string } | undefined)?.id;
    if (
      !source ||
      !owner ||
      source.articleId !== owner ||
      source.revisionIdentity !== artifact?.articleIdentity ||
      !/^[a-f0-9]{64}$/.test(source.planId) ||
      !Array.isArray(source.objectIds) ||
      !source.objectIds.length ||
      !source.objectIds.every((id) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id))
    )
      return null;
    try {
      const copy = tokenize(artifactUtilityCopy(artifact!).join(' '));
      return copy ? { owner, objectIds: source.objectIds, copy } : null;
    } catch {
      return null;
    }
  };
  const sourceA = sourceArtifact(a.spec),
    sourceB = sourceArtifact(b.spec);
  // A shared article hook is not evidence that two disjoint canonical objects
  // provide the same utility. Compare their complete source copy at the SAME
  // threshold. Shared sources, legacy rows and cross-article comparisons retain
  // the conservative headline contract; useful-value equivalence still blocks
  // repeated operations independently in the artifact workflow.
  const distinctOwnedObjects =
    sourceA &&
    sourceB &&
    sourceA.owner === sourceB.owner &&
    !sourceA.objectIds.some((id) => sourceB.objectIds.includes(id));
  return distinctOwnedObjects
    ? tokenSimilarity(sourceA.copy, sourceB.copy)
    : Math.max(
        tokenSimilarity(tokenize(a.headline), tokenize(b.headline)),
        a.subtitle && b.subtitle
          ? tokenSimilarity(
              tokenize(`${a.headline} ${a.subtitle}`),
              tokenize(`${b.headline} ${b.subtitle}`),
            )
          : 0,
      );
}

export function compareCreatives(a: CompareInput, b: CompareInput): SimilarityLayers {
  const semantic = compareCreativeSemantics(a, b);
  const sigA = structuralSignature(a.spec);
  const sigB = structuralSignature(b.spec);
  const structural = structuralSimilarity(sigA, sigB);
  const perceptual =
    a.perceptual && b.perceptual
      ? perceptualSimilarity(a.perceptual.dHash, b.perceptual.dHash)
      : null;
  const layoutGrid =
    a.perceptual && b.perceptual
      ? layoutSimilarity(a.perceptual.layoutFingerprint, b.perceptual.layoutFingerprint)
      : null;
  return { semantic, structural, perceptual, layoutGrid };
}

/** Persisted render metadata decoded once for single and batch comparisons. */
export function perceptualFromGenerationMeta(meta: unknown) {
  const p = (
    meta as {
      renderQa?: {
        perceptual?: {
          dHash?: string;
          layoutFingerprint?: {
            grid?: string;
            textAreaRatio?: number;
            imageAreaRatio?: number;
            occupancyRatio?: number;
          };
        };
      };
    } | null
  )?.renderQa?.perceptual;
  return p?.dHash && p.layoutFingerprint
    ? {
        dHash: p.dHash,
        layoutFingerprint: {
          grid: p.layoutFingerprint.grid ?? '',
          textAreaRatio: p.layoutFingerprint.textAreaRatio ?? 0,
          imageAreaRatio: p.layoutFingerprint.imageAreaRatio ?? 0,
          occupancyRatio: p.layoutFingerprint.occupancyRatio ?? 0,
        },
      }
    : null;
}

export interface SimilarityCreativeInput {
  id: string;
  headline: string;
  subtitle: string;
  templateKey: string;
  data?: unknown;
  generationMeta?: unknown;
}

export interface CreativeSimilarityVerdict extends SimilarityAssessment {
  layers: SimilarityLayers | null;
  nearestId: string | null;
}

/** Pure verdict calculation. Input population/order is explicitly owned by the caller. */
export function calculateCreativeSimilarity(
  creative: SimilarityCreativeInput,
  existing: readonly SimilarityCreativeInput[],
): CreativeSimilarityVerdict {
  const ownPerceptual = perceptualFromGenerationMeta(creative.generationMeta);
  const specOf = (row: {
    templateKey: string;
    layout?: string;
    headline: string;
    data?: unknown;
    generationMeta?: unknown;
  }) => ({
    templateKey: row.templateKey,
    headline: row.headline,
    data:
      (row.data as Record<string, unknown> | undefined) ??
      (row.generationMeta as { data?: Record<string, unknown> } | null)?.data ??
      {},
  });

  let worst: {
    id: string;
    layers: {
      semantic: number;
      structural: number;
      perceptual: number | null;
      layoutGrid: number | null;
    };
    sameBatch: boolean;
  } | null = null;
  const sameBatchSeq = Number(
    ((creative.generationMeta as { batchSeq?: number } | null) ?? {}).batchSeq ?? 0,
  );
  for (const other of existing) {
    const otherMeta = (other.generationMeta as Record<string, unknown> | null) ?? {};
    const otherPerceptual = perceptualFromGenerationMeta(other.generationMeta);
    const layers = compareCreatives(
      {
        headline: creative.headline,
        subtitle: creative.subtitle,
        spec: specOf({ ...creative, generationMeta: creative.generationMeta, data: creative.data }),
        perceptual: ownPerceptual,
      },
      {
        headline: other.headline,
        subtitle: other.subtitle,
        spec: specOf({ ...other, data: otherMeta['spec'] as Record<string, unknown> | undefined }),
        perceptual: otherPerceptual,
      },
    );
    const otherBatch = Number(otherMeta['batchSeq'] ?? 0);
    const sameBatch = sameBatchSeq > 0 && otherBatch === sameBatchSeq;
    const score = Math.max(layers.semantic, layers.structural, layers.perceptual ?? 0);
    if (
      !worst ||
      score > Math.max(worst.layers.semantic, worst.layers.structural, worst.layers.perceptual ?? 0)
    ) {
      worst = { id: other.id, layers, sameBatch };
    }
  }
  // Same-batch duplicates are hard blockers; historical proximity is advisory.
  let state: SimilarityAssessment['state'] = 'UNIQUE';
  let reason = 'no comparable creative in scope';
  if (worst) {
    const { layers, sameBatch } = worst;
    const structuralBlock = sameBatch
      ? layers.structural >= V3_SIMILARITY_THRESHOLDS.sameBatchStructuralBlock
      : false;
    const perceptualBlock =
      sameBatch &&
      layers.perceptual != null &&
      layers.perceptual >= V3_SIMILARITY_THRESHOLDS.sameBatchPerceptualBlock;
    const semanticBlock = layers.semantic >= V3_SIMILARITY_THRESHOLDS.semanticBlock;
    if (structuralBlock || perceptualBlock || semanticBlock) {
      state = 'DUPLICATE_BLOCKED';
      reason = `same-batch ${worst.id}: semantic ${layers.semantic.toFixed(2)} / structural ${layers.structural.toFixed(2)} / perceptual ${layers.perceptual?.toFixed(2) ?? '—'}`;
    } else if (
      layers.semantic >= V3_SIMILARITY_THRESHOLDS.semanticWarn ||
      layers.structural >= V3_SIMILARITY_THRESHOLDS.sameBatchStructuralBlock ||
      (layers.perceptual ?? 0) >= V3_SIMILARITY_THRESHOLDS.sameBatchPerceptualBlock
    ) {
      state = 'SIMILAR_WARNING';
      reason = `nearest ${worst.id}${sameBatch ? ' (same batch)' : ''}: semantic ${layers.semantic.toFixed(2)} / structural ${layers.structural.toFixed(2)} / perceptual ${layers.perceptual?.toFixed(2) ?? '—'}`;
    }
  }
  return {
    state,
    score: worst
      ? Math.round(Math.max(worst.layers.semantic, worst.layers.structural) * 100) / 100
      : 0,
    reason,
    layers: worst?.layers ?? null,
    nearestId: worst?.id ?? null,
  };
}
