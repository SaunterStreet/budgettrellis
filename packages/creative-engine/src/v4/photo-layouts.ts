/**
 * V4.1 PHOTO layout library (Section 10) — exactly three genuinely different
 * authored compositions. The Runway image is a visual REGION only; all copy,
 * facts, CTA, branding, margins and the semantic manifest are deterministic
 * BudgetTrellis composition. Text never depends on the image having a lucky
 * bright/dark area: every text zone sits on a solid panel/scrim.
 *
 * Status: MACHINE_VALID / AGENT_RECOMMENDED — NOT operator-certified.
 */
import { createHash } from 'node:crypto';

export const PHOTO_LAYOUT_VERSION = 'photo-layout@1';
export type PhotoLayoutId = 'PHOTO_HERO' | 'PHOTO_SPLIT' | 'PHOTO_OVERLAY';

export interface PhotoCardInput {
  layout: PhotoLayoutId;
  /** Curated palette for BudgetTrellis-owned panels/scrims/CTA (photo itself is never recolored). */
  paletteId?: string;
  /** data: URL of the composed source image (Runway or test fixture). */
  imageDataUrl: string;
  headline: string[];
  supporting: string;
  cta: string;
  /** Deterministic financial display line, e.g. "$1,000 goal · $83.33/mo". */
  factLine: string;
  brand: string;
}

export interface PhotoCardRegion {
  role: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PhotoCard {
  html: string;
  regions: PhotoCardRegion[];
  manifest: { role: string; text: string }[];
  texts: string[];
  layout: PhotoLayoutId;
  version: string;
}

const W = 1000;
const H = 1500;
import { palette } from '../tokens';

/** BudgetTrellis-owned panel/scrim/CTA treatment for one card render. */
interface PhotoTreatment {
  ink: string;
  surface: string;
  panel: string;
  accent: string;
  accentDeep: string;
  soft: string;
  onAccent: string;
  border: string;
}

function treatmentFor(paletteId?: string): PhotoTreatment {
  const p = palette(paletteId);
  return {
    ink: p.ink,
    surface: p.bg,
    panel: p.panel,
    accent: p.accent,
    accentDeep: p.accentDeep,
    soft: p.inkSoft,
    onAccent: p.onAccent,
    border: p.panelBorder,
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Deterministic contrast: full-bleed image under a graded scrim. */
function heroCard(input: PhotoCardInput): PhotoCard {
  const t = treatmentFor(input.paletteId);
  const regions: PhotoCardRegion[] = [
    { role: 'IMAGE', x: 0, y: 0, width: W, height: 980 },
    { role: 'HEADLINE_PANEL', x: 0, y: 980, width: W, height: 360 },
    { role: 'FACT', x: 70, y: 1364, width: 860, height: 56 },
    { role: 'CTA', x: 70, y: 1380, width: 300, height: 80 },
  ];
  const texts = [...input.headline, input.supporting, input.factLine, input.cta, input.brand];
  const manifest = [
    { role: 'QUESTION', text: input.headline.join(' ') },
    { role: 'CONTEXT', text: input.supporting },
    { role: 'FACT_DISPLAY', text: input.factLine },
    { role: 'ACTION', text: input.cta },
    { role: 'BRAND', text: input.brand },
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width:${W}px; height:${H}px; font-family:Georgia,'Times New Roman',serif; background:${t.surface}; overflow:hidden; }
  </style></head><body>
  <div data-qa="body-image" style="position:absolute;left:0;top:0;width:${W}px;height:980px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>
    <div style="position:absolute;left:0;bottom:0;width:100%;height:220px;background:linear-gradient(180deg,rgba(34,69,59,0) 0%,rgba(34,69,59,.55) 100%)"></div>
    <div style="display:inline-block;position:absolute;left:70px;top:64px;background:${t.surface};border-radius:10px;padding:12px 22px;font-size:22px;font-weight:700;letter-spacing:.16em;color:${t.accentDeep}">${esc(input.brand.toUpperCase())}</div>
  </div>
  <div style="position:absolute;left:0;top:980px;width:${W}px;height:360px;background:${t.accentDeep}">
    <div data-qa="headline" style="position:absolute;left:70px;top:44px;width:${W - 140}px">
      ${input.headline.map((l) => `<div style="font-size:58px;font-weight:800;line-height:1.22;color:${t.surface}">${esc(l)}</div>`).join('\n      ')}
      <div data-qa="body" style="margin-top:22px;font-size:26px;line-height:1.45;color:${t.surface};opacity:.9">${esc(input.supporting)}</div>
    </div>
  </div>
  <div data-qa="financial-value" style="position:absolute;left:70px;top:1364px;font-size:28px;font-weight:700;color:${t.ink}">${esc(input.factLine)}</div>
  <div style="position:absolute;left:460px;right:70px;top:1356px;display:flex;justify-content:flex-end"><span data-qa="cta" style="display:inline-block;max-width:100%;background:${t.accent};color:${t.surface};font-weight:800;font-size:24px;letter-spacing:.1em;padding:18px 34px;border-radius:999px;text-align:center;text-transform:uppercase">${esc(input.cta)}</span></div>
  </body></html>`;
  return { html, regions, manifest, texts, layout: 'PHOTO_HERO', version: PHOTO_LAYOUT_VERSION };
}

/** Left image column / right solid text panel — no text ever over the image. */
function splitCard(input: PhotoCardInput): PhotoCard {
  const t = treatmentFor(input.paletteId);
  const regions: PhotoCardRegion[] = [
    { role: 'IMAGE', x: 0, y: 0, width: 520, height: H },
    { role: 'TEXT_PANEL', x: 520, y: 0, width: 480, height: H },
    { role: 'CTA', x: 570, y: 1310, width: 380, height: 80 },
  ];
  const texts = [...input.headline, input.supporting, input.factLine, input.cta, input.brand];
  const manifest = [
    { role: 'QUESTION', text: input.headline.join(' ') },
    { role: 'CONTEXT', text: input.supporting },
    { role: 'FACT_DISPLAY', text: input.factLine },
    { role: 'ACTION', text: input.cta },
    { role: 'BRAND', text: input.brand },
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width:${W}px; height:${H}px; font-family:Georgia,'Times New Roman',serif; background:${t.surface}; overflow:hidden; }
  </style></head><body>
  <div data-qa="body-image" style="position:absolute;left:0;top:0;width:520px;height:${H}px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>
  </div>
  <div style="position:absolute;left:520px;top:0;width:480px;height:${H}px;background:${t.surface};padding:70px 50px 0 50px">
    <div style="display:inline-block;font-size:20px;font-weight:700;letter-spacing:.14em;color:${t.accent}">${esc(input.brand.toUpperCase())}</div>
    <div data-qa="headline" style="position:absolute;left:50px;top:126px;width:358px">
      ${input.headline.map((l) => `<div style="font-size:52px;font-weight:800;line-height:1.2;color:${t.ink}">${esc(l)}</div>`).join('\n      ')}
      <div data-qa="body" style="margin-top:24px;font-size:25px;line-height:1.5;color:${t.soft}">${esc(input.supporting)}</div>
    </div>
    <div data-qa="financial-value" style="position:absolute;left:50px;top:1210px;width:358px;background:${t.accentDeep};border-radius:16px;padding:24px 26px;font-size:26px;font-weight:700;color:${t.surface}">${esc(input.factLine)}</div>
    <div style="position:absolute;left:50px;top:1332px;width:360px"><span data-qa="cta" style="display:inline-block;max-width:100%;background:${t.accent};color:${t.surface};font-weight:800;font-size:24px;letter-spacing:.08em;padding:18px 36px;border-radius:999px;text-align:center;text-transform:uppercase">${esc(input.cta)}</span></div>
  </div>
  </body></html>`;
  return { html, regions, manifest, texts, layout: 'PHOTO_SPLIT', version: PHOTO_LAYOUT_VERSION };
}

/** Centered cream card floating over the darkened full-bleed image. */
function overlayCard(input: PhotoCardInput): PhotoCard {
  const t = treatmentFor(input.paletteId);
  const regions: PhotoCardRegion[] = [
    { role: 'IMAGE', x: 0, y: 0, width: W, height: H },
    { role: 'CARD', x: 110, y: 330, width: 780, height: 840 },
    { role: 'CTA', x: 350, y: 1310, width: 300, height: 80 },
  ];
  const texts = [...input.headline, input.supporting, input.factLine, input.cta, input.brand];
  const manifest = [
    { role: 'QUESTION', text: input.headline.join(' ') },
    { role: 'CONTEXT', text: input.supporting },
    { role: 'FACT_DISPLAY', text: input.factLine },
    { role: 'ACTION', text: input.cta },
    { role: 'BRAND', text: input.brand },
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width:${W}px; height:${H}px; font-family:Georgia,'Times New Roman',serif; background:${t.accentDeep}; overflow:hidden; }
  </style></head><body>
  <div data-qa="body-image" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;filter:brightness(.62) saturate(.92)"/>
  </div>
  <div style="position:absolute;left:110px;top:330px;width:780px;height:840px;background:${t.surface};border-radius:24px;padding:56px 54px 0;text-align:center">
    <div style="font-size:22px;font-weight:700;letter-spacing:.22em;color:${t.accent}">${esc(input.brand.toUpperCase())}</div>
    <div data-qa="financial-value" style="position:absolute;left:120px;top:710px;width:540px;background:${t.accentDeep};border-radius:16px;padding:22px 26px;font-size:26px;font-weight:700;color:${t.surface}">${esc(input.factLine)}</div>
  </div>
  <div data-qa="headline" style="position:absolute;left:164px;top:460px;width:672px">
    ${input.headline.map((l) => `<div style="font-size:54px;font-weight:800;line-height:1.18;color:${t.ink}">${esc(l)}</div>`).join('\n    ')}
    <div data-qa="body" style="margin:28px auto 0;max-width:640px;font-size:25px;line-height:1.5;color:${t.soft}">${esc(input.supporting)}</div>
  </div>
  <div style="position:absolute;left:70px;right:70px;top:1320px;text-align:center"><span data-qa="cta" style="display:inline-block;max-width:100%;background:${t.accent};color:${t.surface};font-weight:800;font-size:24px;letter-spacing:.1em;padding:18px 40px;border-radius:999px;text-align:center;text-transform:uppercase">${esc(input.cta)}</span></div>
  </body></html>`;
  return { html, regions, manifest, texts, layout: 'PHOTO_OVERLAY', version: PHOTO_LAYOUT_VERSION };
}

const BUILDERS: Record<PhotoLayoutId, (i: PhotoCardInput) => PhotoCard> = {
  PHOTO_HERO: heroCard,
  PHOTO_SPLIT: splitCard,
  PHOTO_OVERLAY: overlayCard,
};

export const PHOTO_LAYOUT_IDS: PhotoLayoutId[] = ['PHOTO_HERO', 'PHOTO_SPLIT', 'PHOTO_OVERLAY'];

// ---------------------------------------------------------------------------
// Operator certification (source-controlled authority, 2026-09-22 review)
// ---------------------------------------------------------------------------
export interface PhotoOperatorDecision {
  decision: 'CERTIFY' | 'NOT_CERTIFIED';
  reviewedAt: string;
  /** SHA-256 of the layout's region geometry — pins what the operator saw. */
  structureSha256: string;
  note?: string;
}

/**
 * Operator review of audit-artifacts/v4-1-mixed-media/ contact sheet +
 * live Runway proof. HERO and SPLIT enter the production PHOTO pool;
 * OVERLAY stays MACHINE_VALID / AGENT_RECOMMENDED only (not needed for
 * launch; known STRUCT collision with HERO ~0.91 — thresholds unchanged).
 */
export const PHOTO_OPERATOR_REVIEW: Record<PhotoLayoutId, PhotoOperatorDecision> = {
  PHOTO_HERO: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-22',
    structureSha256: 'bfd719d48a1b05acb3ce1eb3d59f44088885b4ff45ac155f8bc4970309b989e2',
    note: 'operator certified for first mixed-media launch',
  },
  PHOTO_SPLIT: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-22',
    structureSha256: '58bd638a8c242d247d76ceb58641520168ac1c46cef04b8dfcac0a1e6b1de05d',
    note: 'operator certified for first mixed-media launch',
  },
  PHOTO_OVERLAY: {
    decision: 'NOT_CERTIFIED',
    reviewedAt: '2026-09-22',
    structureSha256: '6dc0f8ecbcd3c234563c2df288b3df03ffeaf91f4bf19ec23721c11bf9a665a2',
    note: 'not needed for launch; STRUCT ~0.91 vs HERO — excluded from the production pool, remains renderable offline',
  },
};

/** Layouts admitted to normal production PHOTO planning (derived, not duplicated). */
export const CERTIFIED_PHOTO_LAYOUTS: PhotoLayoutId[] = PHOTO_LAYOUT_IDS.filter(
  (id) => PHOTO_OPERATOR_REVIEW[id].decision === 'CERTIFY',
);

/**
 * Layouts eligible for NEW production planning (2026-09-24 V4.2 activation):
 * the legacy sparse mixed-media layouts are superseded for planning by the
 * information-dense V4.2 family (photo-info-layouts.ts) and are deliberately
 * EXCLUDED here. They remain certified for rendering historical assets —
 * historical Creatives referencing PHOTO_HERO / PHOTO_SPLIT / PHOTO_OVERLAY
 * keep rendering unchanged; nothing new is planned on them.
 */
export const PLANNING_PHOTO_LAYOUTS: readonly PhotoLayoutId[] = Object.freeze([]);

export function photoLayoutCertified(id: PhotoLayoutId): boolean {
  return PHOTO_OPERATOR_REVIEW[id]?.decision === 'CERTIFY';
}

/** Stable structure identity of a layout (region geometry, image-independent). */
export function photoStructureHash(regions: PhotoCardRegion[]): string {
  return createHash('sha256').update(JSON.stringify(regions)).digest('hex');
}

export function renderPhotoCard(input: PhotoCardInput): PhotoCard {
  const builder = BUILDERS[input.layout];
  if (!builder) throw new Error(`PHOTO_CAPACITY_FAIL: unknown photo layout ${input.layout}`);
  for (const line of input.headline) {
    if (!line.trim() || line.length > 60)
      throw new Error(`PHOTO_CAPACITY_FAIL: headline line length ${line.length}`);
  }
  if (input.supporting.length > 240)
    throw new Error('PHOTO_CAPACITY_FAIL: supporting copy too long');
  return builder(input);
}

/**
 * Deterministic layout assignment for a batch of N PHOTO creatives. The
 * HERO+OVERLAY pair measures STRUCT 0.86 (same-batch block threshold 0.85),
 * so a batch never receives that pair: with two PHOTO slots the deterministic
 * order is SPLIT-first, then HERO or OVERLAY. Thresholds stay untouched.
 */
export function photoLayoutsForBatch(seeds: string[]): PhotoLayoutId[] {
  // V4.2 (2026-09-24): the operator judged the sparse HERO/SPLIT information
  // layer below the production information-density contract. Those layouts
  // remain renderable for HISTORY, but NEW production planning uses none of
  // them until the operator certifies the information-dense V4.2 family
  // (PHOTO_FLOW / LEDGER / COMPARISON / STEPS). With an empty pool, a
  // required-PHOTO batch reports PHOTO_REQUIRED instead of silently
  // producing sparse PHOTO creatives.
  const pool: PhotoLayoutId[] = [];
  const picked: PhotoLayoutId[] = [];
  for (const seed of seeds.slice(0, 2)) {
    let h = 2166136261;
    for (let j = 0; j < seed.length; j++) {
      h ^= seed.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    const remaining = pool.filter((l) => !picked.includes(l));
    const candidates = remaining.length > 0 ? remaining : pool;
    picked.push(candidates[Math.abs(h) % candidates.length]!);
  }
  return picked;
}

/** Deterministic layout choice from a seed (batch diversity). */
export function photoLayoutForSeed(seed: string): PhotoLayoutId {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return PHOTO_LAYOUT_IDS[Math.abs(h) % PHOTO_LAYOUT_IDS.length]!;
}

/** Structural signature input for the PHOTO archetypes (composition.ts). */
export function photoSignatureInput(layout: PhotoLayoutId): { archetype: string; grammar: string } {
  // PHOTO_HERO/PHOTO_OVERLAY reuse the registered PHOTO_COVER/PHOTO_OVERLAY
  // composition archetypes; PHOTO_SPLIT reuses the registered PHOTO_SPLIT
  // archetype. Structural distinctness between the three authored layouts
  // comes from their different geometry (hero panel-bottom vs split column
  // vs floating overlay card) and is asserted by tests.
  const grammars: Record<PhotoLayoutId, { archetype: string; grammar: string }> = {
    PHOTO_HERO: { archetype: 'PHOTO_COVER', grammar: 'overlay/photo/inline/overlay-top/top-down' },
    PHOTO_SPLIT: {
      archetype: 'PHOTO_SPLIT',
      grammar: 'split-2/photo/inline/left-panel/left-right',
    },
    PHOTO_OVERLAY: { archetype: 'PHOTO_OVERLAY', grammar: 'overlay/photo/panel/center/top-down' },
  };
  return grammars[layout];
}

export function photoCardHash(html: string): string {
  return createHash('sha256').update(html).digest('hex');
}
