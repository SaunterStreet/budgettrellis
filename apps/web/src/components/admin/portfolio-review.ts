import type { CreativeSpec } from '@budgettrellis/creative-engine';
import { readArtifactReview } from './artifact-review';

/** Historical/snapshot rows may omit a revision timestamp. Never fabricate one. */
export function selectionRevision(value: unknown): string | undefined {
  if (!(value instanceof Date) && typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

/** Persisted portfolio evidence is a concise operator hint, never authority. */
export function portfolioReviewMetadata(meta: unknown, spec: CreativeSpec) {
  const record = meta as { portfolio?: Record<string, unknown> } | null;
  const portfolio = record?.portfolio?.version === 'creative-portfolio@1' ? record.portfolio : null;
  const artifact = readArtifactReview(spec.data);
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;
  return {
    portfolio: Boolean(portfolio),
    role:
      portfolio?.utilityRole === 'PRIMARY' || portfolio?.utilityRole === 'SECONDARY'
        ? portfolio.utilityRole
        : null,
    topology: text(portfolio?.topology) ?? artifact?.presentation ?? spec.layout,
    family: artifact?.kind ?? spec.family,
    utility: text(portfolio?.utilityLabel) ?? artifact?.purpose ?? null,
    recentDistinctness:
      typeof portfolio?.materiallyDistinctFromRecent === 'boolean'
        ? portfolio.materiallyDistinctFromRecent
        : null,
  };
}
