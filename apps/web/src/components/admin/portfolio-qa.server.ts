import { creativeHash, type CreativeSpec } from '@budgettrellis/creative-engine';

/** Server-only display eligibility uses the same immutable hash as render and
 * approval. Keep hashing outside client metadata helpers: the engine depends
 * on filesystem/rendering APIs. Current source and approval gates still run. */
export function qaCleanCandidate(
  row: { status: string; mediaAssetId?: string | null; generationMeta: unknown },
  spec: CreativeSpec,
): boolean {
  if (!['RENDERED', 'APPROVED', 'NOT_SELECTED'].includes(row.status) || !row.mediaAssetId)
    return false;
  const meta = row.generationMeta as {
    qaSpecHash?: unknown;
    mathGuard?: { status?: unknown };
    renderQa?: { passed?: unknown; specHash?: unknown; mediaAssetId?: unknown };
  } | null;
  try {
    const hash = creativeHash(spec);
    return (
      meta?.mathGuard?.status === 'PASS' &&
      meta.renderQa?.passed === true &&
      meta.qaSpecHash === hash &&
      meta.renderQa.specHash === hash &&
      meta.renderQa.mediaAssetId === row.mediaAssetId
    );
  } catch {
    return false;
  }
}

/** Preview eligibility never grants approval. Only human article approval may
 * be pending; current source, math, rendering and all other gates still pass. */
export function previewReadiness(readiness: {
  ready: boolean;
  checks?: { name: string; passed: boolean; detail?: string }[];
}) {
  if (readiness.ready) return { visible: true, awaitingArticleApproval: false };
  const failed = readiness.checks?.filter((c) => !c.passed) ?? [];
  const waiting =
    failed.length === 1 &&
    failed[0]!.name === 'article-published-or-approved' &&
    failed[0]!.detail === 'QA';
  return { visible: waiting, awaitingArticleApproval: waiting };
}
