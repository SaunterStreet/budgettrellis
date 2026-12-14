/**
 * V4.1 MIXED MEDIA photo policy (Section 5-6, 14).
 *
 * PHOTO = Runway generates ONLY the visual source asset; BudgetTrellis still
 * owns every fact, all copy, layout, and the final 1000x1500 render.
 * Bounds for a six-creative V4 batch: max 2 PHOTO / min 4 CODE; PHOTO is
 * optional and OFF by default pending operator review. Both the global AI
 * image budgets AND the per-batch Runway cap apply — the stricter wins.
 */
import { getDb } from '@budgettrellis/database';
import { v4PolicySchema } from './contracts';

export interface PhotoPolicy {
  enabled: boolean;
  maxPhotoPerBatch: number;
  maxRunwayPurchasesPerBatch: number;
  /** Per-batch estimated spend cap in USD (provider list pricing). */
  runwayBudgetCapUsd: number;
}

export const DEFAULT_PHOTO_POLICY: PhotoPolicy = {
  enabled: false,
  maxPhotoPerBatch: 2,
  maxRunwayPurchasesPerBatch: 2,
  runwayBudgetCapUsd: 0.5,
};

export function normalizePhotoPolicy(raw: unknown): PhotoPolicy {
  const p = (raw ?? {}) as Partial<PhotoPolicy>;
  const clamp = (v: unknown, min: number, max: number, dflt: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : dflt;
    return Math.min(max, Math.max(min, n));
  };
  return {
    enabled: p.enabled === true,
    maxPhotoPerBatch: clamp(p.maxPhotoPerBatch, 0, 2, DEFAULT_PHOTO_POLICY.maxPhotoPerBatch),
    maxRunwayPurchasesPerBatch: clamp(
      p.maxRunwayPurchasesPerBatch,
      0,
      2,
      DEFAULT_PHOTO_POLICY.maxRunwayPurchasesPerBatch,
    ),
    runwayBudgetCapUsd: Math.min(
      5,
      Math.max(
        0.01,
        typeof p.runwayBudgetCapUsd === 'number' && Number.isFinite(p.runwayBudgetCapUsd)
          ? p.runwayBudgetCapUsd
          : DEFAULT_PHOTO_POLICY.runwayBudgetCapUsd,
      ),
    ),
  };
}

/** Read the effective policy from AiSettings.creativeV4.photo (normalized). */
export async function photoPolicy(): Promise<PhotoPolicy> {
  const row = await getDb()
    .aiSettings.findUnique({ where: { id: 'main' } })
    .catch(() => null);
  // Single schema authority: unknown keys or invalid shapes surface as a
  // readable validation error, never a silent misread.
  return v4PolicySchema.parse(row?.creativeV4 ?? {}).photo;
}

export interface PhotoMixInput {
  policy: PhotoPolicy;
  /** Deterministically ordered eligible finalists (recipe-diverse first). */
  candidates: { id: string; photoSuitable: boolean }[];
  /** Runway provider usable right now (config + health pre-checked). */
  runwayAvailable: boolean;
  /** Estimated USD per one purchase at the configured model. */
  costPerPurchaseUsd: number;
  /**
   * Operator product rule (2026-09-23): when PHOTO is enabled and Runway is
   * healthy, a normal production batch must contain AT LEAST this many final
   * PHOTO creatives (bounded by maxPhotoPerBatch and purchase/budget caps).
   * Callers pass 1 for a standard six-member batch; 0 disables the minimum.
   */
  requiredMinimum?: number;
}

export interface PhotoMixPlan {
  photoIds: string[];
  codeCount: number;
  reason: string;
  /** True when a required PHOTO minimum cannot be met — the batch must NOT certify complete. */
  requiredUnmet?: boolean;
}

/**
 * Deterministic mix plan: at most maxPhotoPerBatch (hard ceiling 2) of the
 * eligible candidates become PHOTO; a batch never requires a purchase
 * (0/1/2 are all valid outcomes). No Runway purchases are ever made for
 * candidates that are not selected finalists.
 */
export function planPhotoMix(input: PhotoMixInput, totalFinalists: number): PhotoMixPlan {
  const cap = Math.min(input.policy.maxPhotoPerBatch, 2);
  const required = Math.max(0, Math.min(input.requiredMinimum ?? 0, cap));
  if (!input.policy.enabled || cap <= 0) {
    if (required > 0) {
      return {
        photoIds: [],
        codeCount: totalFinalists,
        reason: 'PHOTO_REQUIRED_UNSATISFIABLE: batch requires >=1 PHOTO but PHOTO is disabled',
        requiredUnmet: true,
      };
    }
    return { photoIds: [], codeCount: totalFinalists, reason: 'PHOTO disabled — CODE-only batch' };
  }
  if (!input.runwayAvailable) {
    if (required > 0) {
      return {
        photoIds: [],
        codeCount: totalFinalists,
        reason:
          'PHOTO_REQUIRED_UNMET: Runway unavailable — batch must not be certified complete without its required PHOTO member',
        requiredUnmet: true,
      };
    }
    return {
      photoIds: [],
      codeCount: totalFinalists,
      reason: 'Runway unavailable — CODE-only batch (safe fallback)',
    };
  }
  const purchases = Math.min(input.policy.maxRunwayPurchasesPerBatch, cap);
  const affordable = Math.floor(
    input.policy.runwayBudgetCapUsd / Math.max(input.costPerPurchaseUsd, 0.0001),
  );
  const budgetCap = Math.max(0, Math.min(purchases, affordable));
  if (budgetCap <= 0) {
    if (required > 0) {
      return {
        photoIds: [],
        codeCount: totalFinalists,
        reason:
          'PHOTO_REQUIRED_UNMET: Runway budget cap allows no purchase — required PHOTO member cannot be produced',
        requiredUnmet: true,
      };
    }
    return {
      photoIds: [],
      codeCount: totalFinalists,
      reason: 'Runway budget cap allows no purchase — CODE-only batch',
    };
  }
  const minCode = Math.max(0, totalFinalists - 4 <= 0 ? 0 : totalFinalists - 4); // min 4 CODE for a 6-batch
  void minCode;
  const photoCount = Math.min(
    budgetCap,
    cap,
    totalFinalists - 4 >= 0 ? Math.min(cap, totalFinalists - 4) : 0,
  );
  const photoIds = input.candidates
    .filter((c) => c.photoSuitable)
    .slice(0, Math.max(0, photoCount))
    .map((c) => c.id);
  const requiredUnmet = required > 0 && photoIds.length < required;
  return {
    photoIds,
    codeCount: totalFinalists - photoIds.length,
    requiredUnmet,
    reason: requiredUnmet
      ? `PHOTO_REQUIRED_UNMET: only ${photoIds.length}/${required} PHOTO members selectable (${input.candidates.length} eligible candidate(s))`
      : photoIds.length === 0
        ? 'No photo-suitable finalist — CODE-only batch'
        : `${photoIds.length} PHOTO + ${totalFinalists - photoIds.length} CODE`,
  };
}

/** Studio label: the operator must always see whether a click can spend money. */
export function studioMediaLabel(
  policy: PhotoPolicy,
  model: string,
  costPerPurchaseUsd: number,
): string {
  if (!policy.enabled) return 'CODE only';
  return `Mixed V4 · up to ${policy.maxPhotoPerBatch} PHOTO · max ${policy.maxRunwayPurchasesPerBatch} Runway purchases (${model}, ~$${costPerPurchaseUsd.toFixed(2)}/image) · budget cap $${policy.runwayBudgetCapUsd.toFixed(2)}/batch`;
}

// ---------------------------------------------------------------------------
// V4 curated-palette policy (Section 13): the palette library ships
// MACHINE_VALID but stays OUT of normal production planning until the
// operator certifies the pool. Disabled = every new creative keeps 'sage'
// (byte-identical legacy behavior).
// ---------------------------------------------------------------------------
export interface PalettePolicy {
  enabled: boolean;
  /** Operator-certified production pool (empty until review). */
  certifiedPool: string[];
}

export const DEFAULT_PALETTE_POLICY: PalettePolicy = { enabled: false, certifiedPool: [] };

export function normalizePalettePolicy(raw: unknown): PalettePolicy {
  const p = (raw ?? {}) as Partial<PalettePolicy>;
  const pool = Array.isArray(p.certifiedPool)
    ? p.certifiedPool.filter((x): x is string => typeof x === 'string')
    : [];
  return { enabled: p.enabled === true && pool.length > 0, certifiedPool: pool };
}

export async function palettePolicy(): Promise<PalettePolicy> {
  const { getDb } = await import('@budgettrellis/database');
  const row = await getDb()
    .aiSettings.findUnique({ where: { id: 'main' } })
    .catch(() => null);
  const v4 = (row?.creativeV4 as { palettes?: unknown } | null) ?? {};
  return normalizePalettePolicy(v4.palettes);
}

/** Shape constant for settings persistence/UI. */
export const palettePolicyShape = {
  enabled: false,
  certifiedPool: [] as string[],
} as const satisfies PalettePolicy;
