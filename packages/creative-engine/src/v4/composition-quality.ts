/**
 * V4.5 deterministic composition diagnostics.
 *
 * These metrics are intentionally advisory: they describe relationships in the
 * actual browser render without replacing semantic, math, render, diversity,
 * or V4.4 visual hard gates.
 */
export interface CompositionQualityInput {
  focalAreaShare?: number;
  boxiness?: number;
  whitespaceBalance?: number;
  ctaIntegration?: number | null;
  silhouetteBands?: readonly number[];
  contentCoveragePct?: number;
}

export interface CompositionQualityReport {
  focalAreaShare: number;
  boxiness: number;
  whitespaceBalance: number;
  ctaIntegration: number;
  silhouetteBalance: number;
  accidentalDeadSpace: number;
  overall: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, Math.round(n * 100) / 100));

export function evaluateCompositionQuality(
  input: CompositionQualityInput,
): CompositionQualityReport {
  const focalAreaShare = clamp01((input.focalAreaShare ?? 0) * 4);
  const boxiness = clamp01(1 - (input.boxiness ?? 0));
  const whitespaceBalance = clamp01(input.whitespaceBalance ?? 0);
  const ctaIntegration = clamp01(input.ctaIntegration ?? 0);
  const bands = input.silhouetteBands ?? [];
  const spread = bands.length ? Math.max(...bands) - Math.min(...bands) : 1;
  const silhouetteBalance = clamp01(1 - spread);
  const coverage = input.contentCoveragePct ?? 0;
  const accidentalDeadSpace = clamp01(
    coverage < 22 && focalAreaShare < 0.25 ? 0.15 : coverage < 22 ? 0.65 : 0.9,
  );
  const overall = clamp01(
    focalAreaShare * 0.28 +
      boxiness * 0.18 +
      whitespaceBalance * 0.18 +
      ctaIntegration * 0.16 +
      silhouetteBalance * 0.1 +
      accidentalDeadSpace * 0.1,
  );
  return {
    focalAreaShare,
    boxiness,
    whitespaceBalance,
    ctaIntegration,
    silhouetteBalance,
    accidentalDeadSpace,
    overall,
  };
}
