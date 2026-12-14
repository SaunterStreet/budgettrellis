/**
 * V4 curated-palette contrast certification (Section 2).
 *
 * Every palette in PALETTES is machine-validated against the ACTUAL role
 * combinations the V4 layouts use. A palette that cannot satisfy the
 * renderer safely must be rejected from the library, not patched around in
 * layouts. The certification identity below is a hash of the validated
 * inputs: changing any palette color invalidates the record and fails the
 * pinned tests until the record is deliberately refreshed.
 */
import { createHash } from 'node:crypto';
import { PALETTES, PALETTE_IDS, type Palette } from '../tokens';

export type PaletteId = string;

/** WCAG 2.x relative-luminance contrast ratio (1..21). */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string): number => {
    const clean = hex.replace('#', '');
    const channel = (i: number) => {
      const raw = parseInt(clean.slice(i * 2, i * 2 + 2), 16) / 255;
      return raw <= 0.04045 ? raw / 12.92 : Math.pow((raw + 0.055) / 1.055, 2.4);
    };
    const [r, g, bl] = [channel(0), channel(1), channel(2)];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  const l1 = hi ?? 0;
  const l2 = lo ?? 0;
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Role combinations actually exercised by the V4 renderers:
 * body text on canvas/surface, muted copy, CTA on accent, numeric emphasis
 * on canvas, and headline on accent panels (large-text rule).
 */
export const REQUIRED_COMBOS: {
  from: keyof Palette;
  to: keyof Palette;
  min: number;
  label: string;
}[] = [
  { from: 'ink', to: 'bg', min: 7, label: 'body text on canvas (AAA)' },
  { from: 'ink', to: 'panel', min: 7, label: 'body text on panel (AAA)' },
  { from: 'inkSoft', to: 'bg', min: 4.5, label: 'muted text on canvas (AA)' },
  { from: 'onAccent', to: 'accent', min: 4.5, label: 'CTA text on accent (AA)' },
  { from: 'onAccent', to: 'accentDeep', min: 4.5, label: 'CTA text on deep accent (AA)' },
  { from: 'accent', to: 'bg', min: 3, label: 'numeric emphasis on canvas (large-text AA)' },
  { from: 'accentDeep', to: 'bg', min: 4.5, label: 'heading emphasis on canvas (AA)' },
  { from: 'ink', to: 'bgAlt', min: 7, label: 'body text on alt canvas (AAA)' },
  { from: 'ink', to: 'accentSoft', min: 4.5, label: 'text on soft accent chip (AA)' },
];

export interface PaletteCertResult {
  id: string;
  passed: boolean;
  failures: { label: string; ratio: number; min: number }[];
}

export function certifyPalette(p: Palette): PaletteCertResult {
  const failures = REQUIRED_COMBOS.flatMap((combo) => {
    const from = p[combo.from];
    const to = p[combo.to];
    if (typeof from !== 'string' || typeof to !== 'string')
      return [{ label: `${combo.label} (missing role)`, ratio: 0, min: combo.min }];
    const ratio = contrastRatio(from, to);
    return ratio + 1e-9 < combo.min
      ? [{ label: combo.label, ratio: Number(ratio.toFixed(2)), min: combo.min }]
      : [];
  });
  return { id: p.id, passed: failures.length === 0, failures };
}

export function certifyAllPalettes(): PaletteCertResult[] {
  return PALETTE_IDS.map((id) => certifyPalette(PALETTES[id]!));
}

/** Certification identity: hash of every palette's role values + the rule set. */
export function paletteCertificationHash(): string {
  const inputs = {
    palettes: PALETTE_IDS.map((id) => {
      const { id: _drop, ...roles } = PALETTES[id]!;
      return { id, roles };
    }),
    rules: REQUIRED_COMBOS.map((c) => ({ from: c.from, to: c.to, min: c.min })),
  };
  return createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
}

/** Source-controlled certification record (2026-09-22 initial validation).
 * Editing any palette color changes paletteCertificationHash() and fails
 * the pinned tests until this record is deliberately refreshed after a
 * fresh machine validation pass.
 */
export const PALETTE_CERTIFICATION_RECORD = {
  validatedAt: '2026-09-22',
  hash: '954ead546316e4d0269756c127f29d35be69db9028d60718872208b5ee824613',
  paletteCount: 21,
  results: [
    { id: 'sage', passed: true },
    { id: 'forest', passed: true },
    { id: 'terracotta', passed: true },
    { id: 'butter', passed: true },
    { id: 'slate', passed: true },
    { id: 'rose', passed: true },
    { id: 'navy', passed: true },
    { id: 'navygold', passed: true },
    { id: 'burgundy', passed: true },
    { id: 'teal', passed: true },
    { id: 'tealrust', passed: true },
    { id: 'chocolate', passed: true },
    { id: 'slateblue', passed: true },
    { id: 'olive', passed: true },
    { id: 'charcoal', passed: true },
    { id: 'mustard', passed: true },
    { id: 'dustyblue', passed: true },
    { id: 'plum', passed: true },
    { id: 'espresso', passed: true },
    { id: 'midnight', passed: true },
    { id: 'sandstone', passed: true },
  ],
};

/**
 * Operator certification (2026-09-22 visual review of
 * audit-artifacts/v4-palettes/contact-sheet.html): ALL 21 MACHINE_VALID
 * palettes are certified for production. Removals may follow real Pinterest
 * performance analysis — palettes are NOT pre-filtered. This record is the
 * source-controlled operator-certification authority; colors are frozen to
 * the machine-certification hash above.
 */
export const PALETTE_OPERATOR_REVIEW = {
  reviewedAt: '2026-09-22',
  decision: 'CERTIFY_ALL' as const,
  certifiedPool: PALETTE_IDS,
  contactSheet: 'audit-artifacts/v4-palettes/contact-sheet.html',
};

/** The operator-certified production pool (derived, never duplicated). */
export const OPERATOR_CERTIFIED_PALETTES: PaletteId[] =
  PALETTE_OPERATOR_REVIEW.certifiedPool.filter(
    (id) =>
      certifyPalette(PALETTES[id]!).passed &&
      paletteCertificationHash() === PALETTE_CERTIFICATION_RECORD.hash,
  );

/** Deterministic batch palette planner (Section 4). */
export interface PalettePlanInput {
  batchIdentity: string;
  count: number;
  /** Certified-for-production pool; when empty/one, the legacy default. */
  pool: PaletteId[];
  /** Default (legacy) palette id used when the system is disabled. */
  fallback?: PaletteId;
  /** Recent palette usage for soft de-duplication (oldest first). */
  history?: PaletteId[];
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic palette assignment for a batch: visually distinct families
 * whenever the pool allows, ordered by a seed of the batch identity (never
 * Math.random), softly avoiding the most recently used palettes. The same
 * batch identity always reproduces the same assignment.
 */
export function planBatchPalettes(input: PalettePlanInput): PaletteId[] {
  const fallback = input.fallback ?? 'sage';
  const pool = [...new Set(input.pool.filter((id) => Boolean(PALETTES[id])))];
  if (pool.length <= 1) return Array.from({ length: input.count }, () => pool[0] ?? fallback);
  // Deterministic rotation start per batch identity.
  const start = hashSeed(`${input.batchIdentity}:palettes`) % pool.length;
  const ordered = [...pool.slice(start), ...pool.slice(0, start)];
  // Soft history avoidance: push the 3 most-recently used to the back.
  const recent = new Set((input.history ?? []).slice(-3));
  const fresh = ordered.filter((id) => !recent.has(id));
  const stale = ordered.filter((id) => recent.has(id));
  const rotation = [...fresh, ...stale];
  return Array.from({ length: input.count }, (_, i) => rotation[i % rotation.length]!);
}
