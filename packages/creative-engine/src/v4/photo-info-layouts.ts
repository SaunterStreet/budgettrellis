/**
 * V4.2 INFORMATION-DENSE PHOTO layouts (2026-09-24 operator redesign).
 *
 * Philosophy inversion: the Runway image is the ATTENTION ANCHOR (~30-50% of
 * the useful canvas); the deterministic BudgetTrellis layer carries the
 * information. Every layout renders a STRUCTURED module (flow / ledger /
 * comparison / steps) built exclusively from article-derived facts — never
 * from the photograph. Removing the photo mentally still leaves a useful
 * creative.
 *
 * Status: OPERATOR-CERTIFIED 2026-09-24 (see PHOTO_INFO_OPERATOR_REVIEW) for
 * all four layout families, bound to the reviewed audit artifacts in
 * audit-artifacts/v4-2-photo-info/ and to each layout's canonical
 * representative render. Production planning derives its eligible PHOTO pool
 * from the certification record (CERTIFIED_PHOTO_INFO_LAYOUTS) — there is no
 * second allowlist. The legacy sparse PHOTO_HERO / PHOTO_SPLIT / PHOTO_OVERLAY
 * layouts remain renderable for historical assets but are excluded from new
 * production planning (see photo-layouts.ts PLANNING_PHOTO_LAYOUTS).
 */
import { createHash } from 'node:crypto';
import { palette } from '../tokens';

const W = 1000;
const H = 1500;

export const PHOTO_INFO_LAYOUT_VERSION = 'photo-info@1';
export const PHOTO_INFO_FEED_V2_VERSION = 'photo-info@2';
const feedTreatment = (input: PhotoInfoCardInput) =>
  input.treatment === 'feed' || input.treatment === 'feed-v2';
export type PhotoInfoLayoutId = 'PHOTO_FLOW' | 'PHOTO_LEDGER' | 'PHOTO_COMPARISON' | 'PHOTO_STEPS';

/** Deterministic structured modules — the information-density units. */
export interface FlowNode {
  label: string;
  value: string;
  sub?: string;
}
export interface LedgerRow {
  label: string;
  value: string;
}
export interface ComparisonBranch {
  title: string;
  per: string;
  count: string;
  total: string;
}
export interface StepItem {
  n: string;
  title: string;
  detail?: string;
}

export interface PhotoInfoCardInput {
  layout: PhotoInfoLayoutId;
  paletteId?: string;
  /**
   * V4.4 photo composition treatment. 'classic' (default) preserves the
   * certified V4.2 anchor-band layout byte-for-byte. 'scrim' overlaps the
   * headline onto the photo with a readability gradient — magazine-cover
   * feel, photo bytes unmodified, density contract unchanged.
   * feed-v2 emits photo-info@2 and moves only the brand chip down 12px
   * to satisfy the existing safe margin. Historical feed remains unchanged.
   */
  treatment?: 'classic' | 'scrim' | 'feed' | 'feed-v2';
  imageDataUrl: string;
  headline: string[];
  kicker?: string;
  /** Exactly one structured module (contract-enforced downstream). */
  flow?: { nodes: FlowNode[] };
  ledger?: { rows: LedgerRow[]; totalLabel: string; totalValue: string };
  comparison?: { branches: [ComparisonBranch, ComparisonBranch]; sharedOutcome: string };
  steps?: { items: StepItem[] };
  cta: string;
  brand: string;
}

export interface PhotoInfoCard {
  html: string;
  layout: PhotoInfoLayoutId;
  moduleType: 'flow' | 'ledger' | 'comparison' | 'steps';
  moduleCount: number;
  version: string;
}

interface Treatment {
  page: string;
  surface: string;
  panel: string;
  ink: string;
  muted: string;
  brand: string;
  brandDeep: string;
  onBrand: string;
  onBrandMuted: string;
  border: string;
  accent: string;
}

function treatment(paletteId?: string): Treatment {
  const p = palette(paletteId);
  return {
    page: p.bg,
    surface: p.panel,
    panel: p.panel,
    ink: p.ink,
    muted: p.inkSoft,
    brand: p.accent,
    brandDeep: p.accentDeep,
    onBrand: p.onAccent,
    onBrandMuted: p.onAccent,
    border: p.panelBorder,
    accent: p.accent,
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const BASE_CSS = `* { margin:0; padding:0; box-sizing:border-box; }
  body { width:${W}px; height:${H}px; font-family:Georgia,'Times New Roman',serif; overflow:hidden; }`;

/**
 * Shared header zone: photo anchor band (top ~35%) with brand chip and the
 * headline on a solid deterministic panel that dips over the image bottom —
 * mixed-media reads as photo-first attention, info-first body.
 */
function anchorBand(t: Treatment, input: PhotoInfoCardInput): string {
  const bandH = 560;
  if (feedTreatment(input)) {
    // V5.2 feed treatment: the photograph is an anchor, not a canvas owner —
    // ~28% of height, scrimmed, with the headline ON the image so the
    // information modules own the rest of the canvas.
    const bandHFeed = 420;
    const lineH = Math.round(64 * 1.12);
    const kickerH = input.kicker ? 10 + Math.round(26 * 1.3) : 0;
    const headlineTop = Math.max(120, bandHFeed - 40 - input.headline.length * lineH - kickerH);
    return `
  <div style="position:absolute;left:0;top:0;width:${W}px;height:${bandHFeed}px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>
    <div style="position:absolute;left:0;bottom:0;width:100%;height:${bandHFeed}px;background:linear-gradient(180deg,rgba(10,16,12,.08) 0%,rgba(10,16,12,.45) 55%,rgba(10,16,12,.88) 100%)"></div>
    <div style="display:inline-block;position:absolute;left:70px;top:${input.treatment === 'feed-v2' ? 60 : 48}px;background:rgba(255,255,255,.92);border-radius:999px;padding:12px 24px;font-size:22px;font-weight:700;letter-spacing:.16em;color:${t.brandDeep}">${esc(input.brand.toUpperCase())}</div>
  </div>
  <div data-qa="headline" style="position:absolute;left:70px;top:${headlineTop}px;width:860px">
    ${input.headline.map((l) => `<div style="font-size:64px;font-weight:800;line-height:1.12;color:#FFFFFF;text-shadow:0 2px 18px rgba(10,16,12,.4)">${esc(l)}</div>`).join('\n    ')}
    ${input.kicker ? `<div style="margin-top:10px;font-size:26px;font-weight:500;color:rgba(255,255,255,.92);text-shadow:0 1px 10px rgba(10,16,12,.45)">${esc(input.kicker)}</div>` : ''}
  </div>`;
  }
  if (input.treatment === 'scrim') {
    // V4.4 scrim treatment: taller photo with the headline OVER the image on a
    // dark readability gradient — white magazine-cover type instead of
    // photo-then-white-card. The headline block is bottom-anchored above the
    // certified module zone (earliest body top:650) and positioned by line
    // count, so 1-3 production headline lines never collide. Every V4.2
    // module geometry is untouched; photo bytes are never modified.
    const lineH = Math.round(58 * 1.12);
    const kickerH = input.kicker ? 12 + 2 * Math.round(26 * 1.3) : 0;
    const headlineTop = Math.max(300, 640 - kickerH - input.headline.length * lineH);
    return `
  <div style="position:absolute;left:0;top:0;width:${W}px;height:660px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>
    <div style="position:absolute;left:0;bottom:0;width:100%;height:500px;background:linear-gradient(180deg,rgba(10,16,12,0) 0%,rgba(10,16,12,.42) 38%,rgba(10,16,12,.86) 100%)"></div>
    <div style="display:inline-block;position:absolute;left:70px;top:60px;background:rgba(255,255,255,.92);border-radius:999px;padding:12px 24px;font-size:22px;font-weight:700;letter-spacing:.16em;color:${t.brandDeep}">${esc(input.brand.toUpperCase())}</div>
  </div>
  <div data-qa="headline" style="position:absolute;left:70px;top:${headlineTop}px;width:860px">
    ${input.headline.map((l) => `<div style="font-size:58px;font-weight:800;line-height:1.12;color:#FFFFFF;text-shadow:0 2px 18px rgba(10,16,12,.35)">${esc(l)}</div>`).join('\n    ')}
    ${input.kicker ? `<div style="margin-top:12px;font-size:26px;font-weight:500;color:rgba(255,255,255,.92);text-shadow:0 1px 10px rgba(10,16,12,.45)">${esc(input.kicker)}</div>` : ''}
  </div>`;
  }
  return `
  <div style="position:absolute;left:0;top:0;width:${W}px;height:${bandH}px;overflow:hidden">
    <img src="${input.imageDataUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>
    <div style="position:absolute;left:0;bottom:0;width:100%;height:170px;background:linear-gradient(180deg,${t.page}00 0%,${t.page} 96%)"></div>
    <div style="display:inline-block;position:absolute;left:70px;top:60px;background:${t.surface};border-radius:10px;padding:10px 20px;font-size:22px;font-weight:700;letter-spacing:.16em;color:${t.brandDeep}">${esc(input.brand.toUpperCase())}</div>
  </div>
  <div data-qa="headline" style="position:absolute;left:70px;top:430px;width:860px">
    ${input.headline.map((l) => `<div style="font-size:56px;font-weight:800;line-height:1.12;color:${t.ink}">${esc(l)}</div>`).join('\n    ')}
    ${input.kicker ? `<div style="margin-top:12px;font-size:24px;color:${t.muted}">${esc(input.kicker)}</div>` : ''}
  </div>`;
}

function ctaBar(t: Treatment, cta: string): string {
  return `<div style="position:absolute;left:70px;right:70px;bottom:70px;text-align:center"><span data-qa="cta" style="display:inline-block;max-width:100%;background:${t.brand};color:${t.onBrand};font-weight:800;font-size:24px;letter-spacing:.1em;padding:17px 40px;border-radius:999px;text-transform:uppercase">${esc(cta)}</span></div>`;
}

/** PHOTO_FLOW — photo anchor + >=3 deterministic process nodes. */
function flowCard(t: Treatment, input: PhotoInfoCardInput, nodes: FlowNode[]): PhotoInfoCard {
  const cards = nodes.slice(0, 4).map((n, i) => {
    const isFinal = i === nodes.length - 1;
    return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:24px;background:${isFinal ? t.brandDeep : t.surface};border:3px solid ${isFinal ? t.brandDeep : t.border};border-radius:18px;padding:${i === 0 ? 22 : 18}px 36px">
      <div style="font-size:${feedTreatment(input) ? 28 : 26}px;font-weight:700;color:${isFinal ? t.onBrand : t.muted};text-transform:uppercase;letter-spacing:.06em">${esc(n.label)}</div>
      <div style="text-align:right">
        <div style="font-size:${isFinal ? (feedTreatment(input) ? 52 : 44) : feedTreatment(input) ? 48 : 38}px;font-weight:800;color:${isFinal ? t.onBrand : t.ink}">${esc(n.value)}</div>
        ${n.sub ? `<div style="font-size:20px;color:${isFinal ? t.onBrand : t.muted}">${esc(n.sub)}</div>` : ''}
      </div>
    </div>`;
  });
  const rows = cards.join(
    '<div style="text-align:center;color:#2f5d50;font-size:30px;line-height:34px">↓</div>',
  );
  // Emphasize the final node with the brand fill.
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS} body{background:${t.page}}</style></head><body>
  ${anchorBand(t, input)}
  <div data-qa="body" style="position:absolute;left:70px;top:${feedTreatment(input) ? 470 : 660}px;width:860px;display:flex;flex-direction:column;gap:${feedTreatment(input) ? 30 : 34}px">
    ${rows}
  </div>
  ${ctaBar(t, input.cta)}
  </body></html>`;
  return {
    html,
    layout: 'PHOTO_FLOW',
    moduleType: 'flow',
    moduleCount: nodes.length,
    version: input.treatment === 'feed-v2' ? PHOTO_INFO_FEED_V2_VERSION : PHOTO_INFO_LAYOUT_VERSION,
  };
}

/** PHOTO_LEDGER — photo anchor + deterministic mini-table (>=3 rows + total). */
function ledgerCard(
  t: Treatment,
  input: PhotoInfoCardInput,
  ledger: NonNullable<PhotoInfoCardInput['ledger']>,
): PhotoInfoCard {
  const shown = ledger.rows.slice(0, 6);
  const rowH = 64;
  const rowsHtml = shown
    .map(
      (r, i) => `
    <div style="display:flex;justify-content:space-between;align-items:center;height:${rowH}px;padding:0 30px;background:${i % 2 === 0 ? t.surface : t.page};border-bottom:2px solid ${t.border}">
      <span style="font-size:${feedTreatment(input) ? 28 : 26}px;font-weight:700;color:${t.muted};letter-spacing:.08em">${esc(r.label)}</span>
      <span style="font-size:${feedTreatment(input) ? 42 : 30}px;font-weight:800;color:${t.ink}">${esc(r.value)}</span>
    </div>`,
    )
    .join('');
  const elided =
    ledger.rows.length > shown.length
      ? `<div style="height:52px;display:flex;align-items:center;justify-content:center;font-size:24px;color:${t.muted}">···</div>`
      : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS} body{background:${t.page}}</style></head><body>
  ${anchorBand(t, input)}
  <div data-qa="body" style="position:absolute;left:70px;top:${feedTreatment(input) ? 470 : 650}px;width:860px;border:3px solid ${t.border};border-radius:22px;overflow:hidden">
    ${rowsHtml}${elided}
    <div style="display:flex;justify-content:space-between;align-items:center;height:84px;padding:0 30px;background:${t.brandDeep}">
      <span style="font-size:26px;font-weight:800;color:${t.onBrand};text-transform:uppercase;letter-spacing:.08em">${esc(ledger.totalLabel)}</span>
      <span style="font-size:44px;font-weight:800;color:${t.onBrand}">${esc(ledger.totalValue)}</span>
    </div>
  </div>
  ${ctaBar(t, input.cta)}
  </body></html>`;
  return {
    html,
    layout: 'PHOTO_LEDGER',
    moduleType: 'ledger',
    moduleCount: ledger.rows.length,
    version: input.treatment === 'feed-v2' ? PHOTO_INFO_FEED_V2_VERSION : PHOTO_INFO_LAYOUT_VERSION,
  };
}

/** PHOTO_COMPARISON — photo anchor + two fully populated deterministic branches. */
function comparisonCard(
  t: Treatment,
  input: PhotoInfoCardInput,
  cmp: NonNullable<PhotoInfoCardInput['comparison']>,
): PhotoInfoCard {
  const branch = (b: ComparisonBranch, primary: boolean) => `
    <div style="flex:1;background:${primary ? t.brandDeep : t.surface};border:3px solid ${primary ? t.brandDeep : t.border};border-radius:22px;padding:30px 28px;text-align:center">
      <div style="font-size:24px;font-weight:800;letter-spacing:.14em;color:${primary ? t.onBrand : t.muted};text-transform:uppercase">${esc(b.title)}</div>
      <div style="margin-top:14px;font-size:52px;font-weight:800;color:${primary ? t.onBrand : t.ink}">${esc(b.per)}</div>
      <div style="margin-top:4px;font-size:24px;color:${primary ? t.onBrand : t.muted}">${esc(b.count)}</div>
      <div style="margin-top:14px;font-size:34px;font-weight:800;color:${primary ? t.onBrand : t.brandDeep}">${esc(b.total)}</div>
    </div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS} body{background:${t.page}}</style></head><body>
  ${anchorBand(t, input)}
  <div data-qa="body" style="position:absolute;left:70px;top:${feedTreatment(input) ? 490 : 680}px;width:860px;display:flex;align-items:stretch;gap:28px">
    ${branch(cmp.branches[0], true)}
    <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px">
      <span style="font-size:26px;font-weight:800;color:${t.muted}">vs</span>
    </div>
    ${branch(cmp.branches[1], false)}
  </div>
  <div style="position:absolute;left:70px;top:${feedTreatment(input) ? 960 : 1010}px;width:860px;background:${t.surface};border:3px solid ${t.border};border-radius:18px;padding:22px 30px;text-align:center;font-size:28px;font-weight:700;color:${t.ink}">
    <span data-qa="financial-value" style="color:${t.brandDeep}">${esc(cmp.sharedOutcome)}</span>
  </div>
  ${ctaBar(t, input.cta)}
  </body></html>`;
  return {
    html,
    layout: 'PHOTO_COMPARISON',
    moduleType: 'comparison',
    moduleCount: 2,
    version: input.treatment === 'feed-v2' ? PHOTO_INFO_FEED_V2_VERSION : PHOTO_INFO_LAYOUT_VERSION,
  };
}

/** PHOTO_STEPS — photo anchor + >=3 numbered deterministic steps. */
function stepsCard(t: Treatment, input: PhotoInfoCardInput, steps: StepItem[]): PhotoInfoCard {
  const shown = steps.slice(0, 4);
  const rows = shown
    .map(
      (s) => `
    <div style="display:flex;align-items:center;gap:28px;background:${t.surface};border:3px solid ${t.border};border-radius:18px;padding:20px 30px">
      <div style="min-width:64px;height:64px;border-radius:50%;background:${t.brandDeep};color:${t.onBrand};display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800">${esc(s.n)}</div>
      <div>
        <div style="font-size:${feedTreatment(input) ? 36 : 30}px;font-weight:800;color:${t.ink}">${esc(s.title)}</div>
        ${s.detail ? `<div style="font-size:${feedTreatment(input) ? 28 : 22}px;color:${t.muted};margin-top:2px">${esc(s.detail)}</div>` : ''}
      </div>
    </div>`,
    )
    .join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS} body{background:${t.page}}</style></head><body>
  ${anchorBand(t, input)}
  <div data-qa="body" style="position:absolute;left:70px;top:${feedTreatment(input) ? 470 : 660}px;width:860px;display:flex;flex-direction:column;gap:${feedTreatment(input) ? 22 : 26}px">
    ${rows}
  </div>
  ${ctaBar(t, input.cta)}
  </body></html>`;
  return {
    html,
    layout: 'PHOTO_STEPS',
    moduleType: 'steps',
    moduleCount: shown.length,
    version: input.treatment === 'feed-v2' ? PHOTO_INFO_FEED_V2_VERSION : PHOTO_INFO_LAYOUT_VERSION,
  };
}

export function renderPhotoInfoCard(input: PhotoInfoCardInput): PhotoInfoCard {
  const t = treatment(input.paletteId);
  for (const line of input.headline) {
    if (!line.trim() || line.length > 60)
      throw new Error(`PHOTO_CAPACITY_FAIL: headline line length ${line.length}`);
  }
  const modules = [input.flow, input.ledger, input.comparison, input.steps].filter(Boolean).length;
  if (modules !== 1)
    throw new Error(`PHOTO_CAPACITY_FAIL: exactly one structured module required (got ${modules})`);
  if (input.flow) return flowCard(t, input, input.flow.nodes);
  if (input.ledger) return ledgerCard(t, input, input.ledger);
  if (input.comparison) return comparisonCard(t, input, input.comparison);
  if (input.steps) return stepsCard(t, input, input.steps.items);
  throw new Error('PHOTO_CAPACITY_FAIL: no structured module');
}

// ---------------------------------------------------------------------------
// Information-density contract (semantic/structural, never character count)
// ---------------------------------------------------------------------------

export interface DensityVerdict {
  passed: boolean;
  reason: string;
  moduleType: string;
  moduleCount: number;
}

/**
 * A production PHOTO creative must carry MORE than headline + one metric +
 * CTA. The structured module must contain at least one of: >=3 process
 * nodes, >=3 ledger rows, >=2 fully populated comparison branches, >=3
 * actionable steps, >=3 timeline points (flow with values), or another
 * certified module of equivalent information value (each case enumerated
 * here — no arbitrary text-length heuristic).
 */
export function photoInformationDensity(input: PhotoInfoCardInput): DensityVerdict {
  const base = { moduleType: 'none', moduleCount: 0 } as DensityVerdict;
  // V5 fact-ink rule: a production PHOTO must carry at least one NUMBER the
  // viewer can use. Generic instruction lists with zero figures read as photo
  // filler regardless of how many rows they contain.
  const factBearing = (values: (string | undefined)[]) =>
    values.filter((v) => v && /\d/.test(v)).length;
  if (input.flow) {
    const nodes = input.flow.nodes.filter((n) => n.label.trim() && n.value.trim());
    const facts = factBearing(nodes.map((n) => n.value));
    const ok = nodes.length >= 3 && facts >= 1;
    return {
      ...base,
      moduleType: 'flow',
      moduleCount: nodes.length,
      passed: ok,
      reason: ok
        ? `flow module with ${nodes.length} populated nodes (${facts} fact-bearing)`
        : nodes.length < 3
          ? `flow module has only ${nodes.length}/3 populated nodes — sparse`
          : `flow module carries no fact-bearing value — generic filler`,
    };
  }
  if (input.ledger) {
    const rows = input.ledger.rows.filter((r) => r.label.trim() && r.value.trim());
    const facts = factBearing([...rows.map((r) => r.value), input.ledger.totalValue]);
    const ok = rows.length >= 3 && facts >= 1;
    return {
      ...base,
      moduleType: 'ledger',
      moduleCount: rows.length,
      passed: ok,
      reason: ok
        ? `ledger module with ${rows.length} populated rows (${facts} fact-bearing)`
        : rows.length < 3
          ? `ledger module has only ${rows.length}/3 populated rows — sparse`
          : `ledger module carries no fact-bearing value — generic filler`,
    };
  }
  if (input.comparison) {
    const populated = input.comparison.branches.filter(
      (b) => b.title.trim() && b.per.trim() && b.count.trim() && b.total.trim(),
    );
    const facts = factBearing(populated.flatMap((b) => [b.per, b.count, b.total]));
    const ok = populated.length >= 2 && facts >= 1;
    return {
      ...base,
      moduleType: 'comparison',
      moduleCount: populated.length,
      passed: ok,
      reason: ok
        ? `comparison with ${populated.length} fully populated branches (${facts} fact-bearing)`
        : populated.length < 2
          ? `comparison has only ${populated.length}/2 fully populated branches`
          : `comparison branches carry no fact-bearing value — generic filler`,
    };
  }
  if (input.steps) {
    const steps = input.steps.items.filter((s) => s.n.trim() && s.title.trim());
    const facts = factBearing(input.steps.items.map((s) => s.detail));
    // Steps are actionable instructions: generic without at least two
    // fact-bearing details (the certified representative has three).
    const ok = steps.length >= 3 && facts >= 2;
    return {
      ...base,
      moduleType: 'steps',
      moduleCount: steps.length,
      passed: ok,
      reason: ok
        ? `steps module with ${steps.length} actionable steps (${facts} fact-bearing)`
        : steps.length < 3
          ? `steps module has only ${steps.length}/3 steps`
          : `steps module carries only ${facts} fact-bearing detail(s) — generic instruction filler`,
    };
  }
  return {
    ...base,
    passed: false,
    reason:
      'no structured module — headline + metric + CTA alone is insufficient for production PHOTO',
    moduleType: 'none',
    moduleCount: 0,
  };
}

/** Deterministic layout choice from a seed across the CERTIFIED info-dense
 *  family — the pool is derived from the operator record, never duplicated. */
export function photoInfoLayoutForSeed(seed: string): PhotoInfoLayoutId {
  const order = CERTIFIED_PHOTO_INFO_LAYOUTS;
  if (order.length === 0) throw new Error('PHOTO_POOL_EMPTY: no certified info-dense layouts');
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return order[Math.abs(h) % order.length]!;
}

// ---------------------------------------------------------------------------
// Operator certification (source-controlled authority, 2026-09-24 review of
// audit-artifacts/v4-2-photo-info/ — contact sheet + 72/72 passing renders)
// ---------------------------------------------------------------------------

export interface PhotoInfoOperatorDecision {
  decision: 'CERTIFY' | 'NOT_CERTIFIED';
  reviewedAt: string;
  /**
   * SHA-256 of the layout's canonical representative render HTML (see
   * photoInfoRepresentativeHtml). Pins the geometry, typography,
   * information-density rules and safe margins exactly as reviewed — any
   * drift to the reviewed design invalidates the certification.
   */
  referenceHtmlSha256: string;
  /** SHA-256 of the audited contact-sheet PNG (sage / normal headline). */
  reviewedPngSha256: string;
  note?: string;
}

export const PHOTO_INFO_OPERATOR_REVIEW: Record<PhotoInfoLayoutId, PhotoInfoOperatorDecision> = {
  PHOTO_FLOW: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-24',
    referenceHtmlSha256: 'ddf99d9f8cac9732cecc1853b3b8a9070c0d515b0bdceed9cb4304f76dc0fede',
    reviewedPngSha256: 'f7fa6269bc5a87ce609adb96a661548d929c1dd8f48e605dd4b50c6a33946a58',
    note: 'operator certified: information-dense photo anchor + deterministic process flow',
  },
  PHOTO_LEDGER: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-24',
    referenceHtmlSha256: 'f4604942680809f9d233d95444b648c4decfa91a48a37e49af70b322b79231b3',
    reviewedPngSha256: 'a6ee4738f3d17b8367c71d8f3f4f61e9f80c569a74bace91b19735d5fa3f9a3e',
    note: 'operator certified: photo anchor + deterministic mini-table with total',
  },
  PHOTO_COMPARISON: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-24',
    referenceHtmlSha256: 'd5fef3fbcf39d852ba2155420c9fea292c4e0aac67c5408d0bb163e961d76981',
    reviewedPngSha256: 'a4e7f11d41d3531c331ff289e6a8934d90aad63a37064036334f87ae44ec62e2',
    note: 'operator certified: photo anchor + two fully populated cadence branches',
  },
  PHOTO_STEPS: {
    decision: 'CERTIFY',
    reviewedAt: '2026-09-24',
    referenceHtmlSha256: '7bd14c5722a42c136d86882b122e0e9c0cac81e037a89826624b052d60085ca2',
    reviewedPngSha256: 'da244131d8d6cafbc5010a22d372a975438cf444e35963a509dd2c3593381b58',
    note: 'operator certified: photo anchor + numbered actionable steps',
  },
};

/** Layouts admitted to NEW production PHOTO planning — DERIVED from the
 *  operator record, never a second hand-maintained allowlist. */
export const CERTIFIED_PHOTO_INFO_LAYOUTS: PhotoInfoLayoutId[] = (
  Object.entries(PHOTO_INFO_OPERATOR_REVIEW) as [PhotoInfoLayoutId, PhotoInfoOperatorDecision][]
)
  .filter(([, d]) => d.decision === 'CERTIFY')
  .map(([id]) => id);

export function photoInfoLayoutCertified(id: PhotoInfoLayoutId): boolean {
  return PHOTO_INFO_OPERATOR_REVIEW[id]?.decision === 'CERTIFY';
}

/**
 * Full design approval: the operator certified this layout AND the current
 * code still renders the reviewed reference design byte-for-byte. Any change
 * to the reviewed geometry/typography/density rules breaks the hash and
 * requires a fresh operator decision.
 */
export function photoInfoDesignApproved(id: PhotoInfoLayoutId): boolean {
  const d = PHOTO_INFO_OPERATOR_REVIEW[id];
  return d?.decision === 'CERTIFY' && photoInfoReferenceHash(id) === d.referenceHtmlSha256;
}

/** Canonical representative input — fully deterministic (fixed placeholder
 *  image, sage palette, normal headline). Used ONLY for certification
 *  identity; production renders use article-derived facts. */
export function photoInfoRepresentativeInput(layout: PhotoInfoLayoutId): PhotoInfoCardInput {
  const base = {
    paletteId: 'sage',
    imageDataUrl: 'data:image/jpeg;base64,CERTIFICATION_PLACEHOLDER',
    headline: ['Route each paycheck', 'to the yearly goal'],
    kicker: 'A calm biweekly transfer routine',
    cta: 'See the paycheck plan',
    brand: 'BudgetTrellis',
  };
  switch (layout) {
    case 'PHOTO_FLOW':
      return {
        ...base,
        layout,
        flow: {
          nodes: [
            { label: 'Paycheck', value: 'Every 2 weeks' },
            { label: 'Transfer', value: '$46.15', sub: 'automatic' },
            { label: 'Deposits', value: '26', sub: 'per year' },
            { label: 'Goal', value: '$1,200' },
          ],
        },
      };
    case 'PHOTO_LEDGER':
      return {
        ...base,
        layout,
        ledger: {
          rows: [
            { label: 'JAN', value: '$46.15' },
            { label: 'FEB', value: '$46.15' },
            { label: 'MAR', value: '$46.15' },
            { label: 'APR', value: '$46.15' },
            { label: 'MAY', value: '$46.15' },
            { label: 'JUN', value: '$46.15' },
          ],
          totalLabel: 'TOTAL',
          totalValue: '$1,200',
        },
      };
    case 'PHOTO_COMPARISON':
      return {
        ...base,
        layout,
        comparison: {
          branches: [
            { title: 'Monthly', per: '$100.00', count: '× 12 deposits', total: '$1,200 / year' },
            { title: 'Biweekly', per: '$46.15', count: '× 26 deposits', total: '$1,200 / year' },
          ],
          sharedOutcome: 'Same $1,200 goal — pick your payday rhythm',
        },
      };
    case 'PHOTO_STEPS':
      return {
        ...base,
        layout,
        steps: {
          items: [
            { n: '01', title: 'Choose the expense', detail: 'one predictable yearly cost' },
            { n: '02', title: 'Set the target', detail: '$1,200' },
            { n: '03', title: 'Divide by months', detail: '$100.00 per month' },
            { n: '04', title: 'Automate the transfer' },
          ],
        },
      };
  }
}

/** SHA-256 of the layout's canonical representative render HTML. */
export function photoInfoReferenceHash(layout: PhotoInfoLayoutId): string {
  const card = renderPhotoInfoCard(photoInfoRepresentativeInput(layout));
  return createHash('sha256').update(card.html).digest('hex');
}
