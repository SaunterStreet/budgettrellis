import type { LayoutRecipe, Region } from './legacy-grammar';
export interface RegionalDiagnostic {
  code:
    | 'REGION_OVERFLOW'
    | 'WEAK_DOMINANT_REGION'
    | 'TEXT_TOO_NARROW'
    | 'CTA_DETACHED'
    | 'PROOF_DISCONNECTED'
    | 'EXCESSIVE_UNUSED_SPACE'
    | 'WEAK_READING_FLOW';
  region: string;
  severity: 'BLOCK' | 'REVIEW';
  detail: string;
}
const distance = (a: Region, b: Region) =>
  Math.hypot(
    Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
  );
/** Regional design diagnostics are evidence for review, not a beauty score. */
export function diagnoseComposition(recipe: LayoutRecipe): {
  diagnostics: RegionalDiagnostic[];
  metrics: { dominantRatio: number; occupiedRatio: number; ctaGap: number; proofGap: number };
} {
  const regions = recipe.regions;
  const dominant = regions.find((r) => r.role === 'dominant')!;
  const cta = regions.find((r) => r.role === 'cta')!;
  const proof = regions.find((r) => r.role === 'proof')!;
  const area = (r: Region) => r.width * r.height;
  const metrics = {
    dominantRatio: area(dominant) / (840 * 1200),
    occupiedRatio: regions.reduce((sum, r) => sum + area(r), 0) / (840 * 1200),
    ctaGap: Math.min(...regions.filter((r) => r !== cta).map((r) => distance(r, cta))),
    proofGap: distance(proof, dominant),
  };
  const diagnostics: RegionalDiagnostic[] = [];
  for (const r of regions) {
    if (r.x < 60 || r.y < 140 || r.x + r.width > 940 || r.y + r.height > 1380)
      diagnostics.push({
        code: 'REGION_OVERFLOW',
        region: r.role,
        severity: 'BLOCK',
        detail: 'Region exceeds composition safe bounds',
      });
    if ((r.role === 'headline' && r.width < 440) || (r.role === 'proof' && r.width < 280))
      diagnostics.push({
        code: 'TEXT_TOO_NARROW',
        region: r.role,
        severity: 'REVIEW',
        detail: 'Narrow prose column needs visual review',
      });
  }
  if (metrics.dominantRatio < 0.25)
    diagnostics.push({
      code: 'WEAK_DOMINANT_REGION',
      region: 'dominant',
      severity: 'REVIEW',
      detail: 'Focal region occupies less than one quarter of safe composition area',
    });
  if (metrics.occupiedRatio < 0.55)
    diagnostics.push({
      code: 'EXCESSIVE_UNUSED_SPACE',
      region: 'canvas',
      severity: 'REVIEW',
      detail: 'Allocated region coverage is low; inspect actual ink distribution',
    });
  if (metrics.ctaGap > 100)
    diagnostics.push({
      code: 'CTA_DETACHED',
      region: 'cta',
      severity: 'REVIEW',
      detail: 'CTA is more than 100px from content',
    });
  if (metrics.proofGap > 100)
    diagnostics.push({
      code: 'PROOF_DISCONNECTED',
      region: 'proof',
      severity: 'REVIEW',
      detail: 'Proof is more than 100px from dominant content',
    });
  return { diagnostics, metrics };
}
