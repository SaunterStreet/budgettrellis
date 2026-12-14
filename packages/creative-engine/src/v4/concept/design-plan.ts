/**
 * V4.3 DESIGN PLAN — the validated structured plan between concept and
 * renderer. The AI never emits HTML/CSS; it emits (or the deterministic
 * fallback derives) a ConceptPlan, which compiles to a DesignPlan of bounded
 * primitive nodes. The renderer is deterministic: identical plan + palette ⇒
 * byte-identical HTML.
 *
 * Geometry: boxes are fractions of the 1000×1500 canvas (3-decimal precision,
 * snapped to 1/200). Content nodes (role ≠ decor) must sit inside the QA safe
 * area (70px rails). Rotation is bounded to ±4° and only for collage/sticky
 * material. All copy carries {fact:ref} placeholders resolved from the
 * deterministic fact sheet at render time.
 */
import { createHash } from 'node:crypto';
import { FACT_REFS, type FactRef } from './schema';

export const DESIGN_PLAN_VERSION = 'design-plan@1';

export const PRIMITIVE_KINDS = [
  'TEXT',
  'NUMBER',
  'IMAGE',
  'PANEL',
  'CARD',
  'RULE',
  'BADGE',
  'TABLE',
  'GRID',
  'STACK',
  'TIMELINE',
  'CONNECTOR',
  'ARROW',
  'CHECKLIST',
  'STEP',
  'CALENDAR',
  'PROGRESS',
  'BAR',
  'RING',
  'QUOTE',
  'ANNOTATION',
  'LABEL',
  'STICKY_NOTE',
  'PAPER_REGION',
  'RECEIPT_REGION',
  'SPREADSHEET_REGION',
  'COLLAGE_REGION',
  'CTA',
] as const;
export type PrimitiveKind = (typeof PRIMITIVE_KINDS)[number];

export const NODE_ROLES = [
  'headline',
  'dominant',
  'proof',
  'context',
  'cta',
  'brand',
  'decor',
] as const;
export type NodeRole = (typeof NODE_ROLES)[number];

export const COLOR_ROLES = [
  'bg',
  'bgAlt',
  'panel',
  'panelBorder',
  'accent',
  'accentSoft',
  'accentDeep',
  'ink',
  'inkSoft',
  'onAccent',
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export const TYPOGRAPHY_ROLES = [
  'reader',
  'display',
  'numeric',
  'label',
  'body',
  'mono',
  'annotation',
] as const;
export type TypographyRole = (typeof TYPOGRAPHY_ROLES)[number];

export interface PlanBox {
  /** Fractions of the canvas, 0..1, three decimals. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlanItem {
  label?: string;
  value?: string;
  factRef?: FactRef;
  /** Semantic role for hard QA (STEP / BRANCH / LEDGER_ROW / OPERAND ...). */
  semanticRole?: string;
  cadence?: string;
}

export interface DesignNode {
  id: string;
  kind: PrimitiveKind;
  role: NodeRole;
  box: PlanBox;
  z?: number;
  align?: 'left' | 'center' | 'right';
  typographyRole?: TypographyRole;
  /** Font bounds for the in-browser fitting probe (24..152). */
  fitMax?: number;
  fitMin?: number;
  bgRole?: ColorRole;
  fgRole?: ColorRole;
  border?: 'none' | 'thin' | 'thick' | 'dashed';
  rotate?: number;
  emphasis?: 0 | 1 | 2 | 3;
  caseTransform?: 'none' | 'upper';
  tracking?: number;
  lineHeight?: number;
  /** Literal copy with {fact:ref} tokens; digits outside tokens are rejected. */
  text?: string;
  items?: PlanItem[];
  /** Per-kind deterministic variant key. */
  variant?: string;
  /** Source-bound display copy (artifact steps/rows/chips): digits are
   * provenance-checked by validateArtifact, not fact tokens. */
  displayCopy?: boolean;
}

export interface DesignPlan {
  version: typeof DESIGN_PLAN_VERSION;
  conceptId: string;
  territory: string;
  composition: string;
  typography: string;
  texture: string;
  brandTreatment: string;
  ctaTreatment: string;
  canvas: { width: 1000; height: 1500; margin: 70 };
  nodes: DesignNode[];
}

const FACT_TOKEN = /\{fact:([a-z_]+)\}/g;
const SAFE = { x: 0.07, y: 0.0467, w: 0.86, h: 0.9067 }; // 70/1000, 70/1500, 860/1000, 1360/1500

function snap(value: number): number {
  return Math.round(value * 200) / 200;
}

function parseBox(value: unknown, what: string): PlanBox {
  const b = (value ?? {}) as Record<string, unknown>;
  const box: PlanBox = {
    x: snap(Number(b['x'])),
    y: snap(Number(b['y'])),
    w: snap(Number(b['w'])),
    h: snap(Number(b['h'])),
  };
  for (const [k, v] of Object.entries(box))
    if (!Number.isFinite(v) || v < 0 || v > 1)
      throw new Error(`PLAN_INVALID: ${what}.${k} out of [0,1]`);
  if (box.w <= 0 || box.h <= 0) throw new Error(`PLAN_INVALID: ${what} has zero extent`);
  if (box.x + box.w > 1.001 || box.y + box.h > 1.001)
    throw new Error(`PLAN_INVALID: ${what} exceeds the canvas`);
  return box;
}

export function nodeTextFactRefs(node: DesignNode): FactRef[] {
  const refs: FactRef[] = [];
  const collect = (text: string) => {
    for (const match of text.matchAll(FACT_TOKEN)) {
      const ref = match[1] as FactRef;
      if (!(FACT_REFS as readonly string[]).includes(ref))
        throw new Error(`PLAN_INVALID: node ${node.id} references unknown fact "${ref}"`);
      refs.push(ref);
    }
  };
  // node.text is authored COPY: literal digits are forbidden — numbers may
  // only arrive through fact tokens. Item values additionally carry
  // compiler-computed derived amounts (cent-exact ledger/equation totals,
  // percentages), so only their fact tokens are validated there.
  // Exception: the headline is display copy, and an article-title hook may
  // legitimately carry a digit ("7-Day No-Spend Reset"). Artifact headlines
  // are provenance-bound source copy, not data values.
  if (node.text) {
    if (
      node.role !== 'headline' &&
      !node.displayCopy &&
      /\d/.test(node.text.replace(FACT_TOKEN, ''))
    )
      throw new Error(`PLAN_INVALID: node ${node.id} carries a literal number in copy`);
    collect(node.text);
  }
  for (const item of node.items ?? [])
    for (const value of [item.label, item.value]) if (value) collect(value);
  return refs;
}

export function parseDesignPlan(value: unknown): DesignPlan {
  if (!value || typeof value !== 'object') throw new Error('PLAN_INVALID: plan must be an object');
  const raw = value as Record<string, unknown>;
  if (raw['version'] !== DESIGN_PLAN_VERSION)
    throw new Error('PLAN_INVALID: unsupported design plan version');
  if (!Array.isArray(raw['nodes']) || raw['nodes'].length < 3 || raw['nodes'].length > 48)
    throw new Error('PLAN_INVALID: nodes must contain 3..48 entries');
  const ids = new Set<string>();
  const nodes: DesignNode[] = (raw['nodes'] as unknown[]).map((n, index) => {
    const r = (n ?? {}) as Record<string, unknown>;
    const id =
      typeof r['id'] === 'string' && /^[a-z][a-z0-9_-]{0,30}$/i.test(r['id']) ? r['id'] : '';
    if (!id || ids.has(id))
      throw new Error(`PLAN_INVALID: node ${index} has a missing or duplicate id`);
    ids.add(id);
    if (!(PRIMITIVE_KINDS as readonly string[]).includes(String(r['kind'])))
      throw new Error(`PLAN_INVALID: node ${id} has unsupported primitive "${String(r['kind'])}"`);
    if (!(NODE_ROLES as readonly string[]).includes(String(r['role'])))
      throw new Error(`PLAN_INVALID: node ${id} has unsupported role "${String(r['role'])}"`);
    for (const property of [
      'z',
      'fitMax',
      'fitMin',
      'rotate',
      'emphasis',
      'tracking',
      'lineHeight',
    ] as const)
      if (r[property] !== undefined && !Number.isFinite(Number(r[property])))
        throw new Error(`PLAN_INVALID: node ${id} ${property} must be finite`);
    const node: DesignNode = {
      id,
      kind: r['kind'] as PrimitiveKind,
      role: r['role'] as NodeRole,
      box: parseBox(r['box'], `node ${id}`),
      z: r['z'] === undefined ? undefined : Math.round(Number(r['z'])),
      align: (['left', 'center', 'right'] as const).includes(r['align'] as never)
        ? (r['align'] as DesignNode['align'])
        : undefined,
      typographyRole: (TYPOGRAPHY_ROLES as readonly string[]).includes(String(r['typographyRole']))
        ? (r['typographyRole'] as TypographyRole)
        : undefined,
      fitMax: r['fitMax'] === undefined ? undefined : Math.round(Number(r['fitMax'])),
      fitMin: r['fitMin'] === undefined ? undefined : Math.round(Number(r['fitMin'])),
      bgRole: (COLOR_ROLES as readonly string[]).includes(String(r['bgRole']))
        ? (r['bgRole'] as ColorRole)
        : undefined,
      fgRole: (COLOR_ROLES as readonly string[]).includes(String(r['fgRole']))
        ? (r['fgRole'] as ColorRole)
        : undefined,
      border: (['none', 'thin', 'thick', 'dashed'] as const).includes(r['border'] as never)
        ? (r['border'] as DesignNode['border'])
        : undefined,
      rotate: r['rotate'] === undefined ? undefined : Number(r['rotate']),
      emphasis: [0, 1, 2, 3].includes(Number(r['emphasis']))
        ? (Number(r['emphasis']) as 0 | 1 | 2 | 3)
        : undefined,
      caseTransform: r['caseTransform'] === 'upper' ? 'upper' : undefined,
      displayCopy: r['displayCopy'] === true ? true : undefined,
      tracking: r['tracking'] === undefined ? undefined : Number(r['tracking']),
      lineHeight: r['lineHeight'] === undefined ? undefined : Number(r['lineHeight']),
      text: r['text'] === undefined ? undefined : String(r['text']),
      items: Array.isArray(r['items'])
        ? (r['items'] as unknown[]).map((it) => {
            const item = (it ?? {}) as Record<string, unknown>;
            return {
              label: item['label'] === undefined ? undefined : String(item['label']),
              value: item['value'] === undefined ? undefined : String(item['value']),
              factRef: (FACT_REFS as readonly string[]).includes(String(item['factRef']))
                ? (item['factRef'] as FactRef)
                : undefined,
              semanticRole:
                item['semanticRole'] === undefined ? undefined : String(item['semanticRole']),
              cadence: item['cadence'] === undefined ? undefined : String(item['cadence']),
            };
          })
        : undefined,
      variant: r['variant'] === undefined ? undefined : String(r['variant']),
    };
    if (node.fitMax !== undefined && (node.fitMax < 24 || node.fitMax > 152))
      throw new Error(`PLAN_INVALID: node ${id} fitMax outside 24..152`);
    if (
      node.fitMin !== undefined &&
      (node.fitMin < 24 || (node.fitMax !== undefined && node.fitMin > node.fitMax))
    )
      throw new Error(`PLAN_INVALID: node ${id} fitMin outside 24..fitMax`);
    if (node.rotate !== undefined && Math.abs(node.rotate) > 4)
      throw new Error(`PLAN_INVALID: node ${id} rotation beyond ±4°`);
    if (node.tracking !== undefined && (node.tracking < 0 || node.tracking > 0.2))
      throw new Error(`PLAN_INVALID: node ${id} tracking beyond 0.2em`);
    if (node.lineHeight !== undefined && (node.lineHeight < 1 || node.lineHeight > 1.6))
      throw new Error(`PLAN_INVALID: node ${id} lineHeight outside 1..1.6`);
    if (node.text && node.text.length > 220)
      throw new Error(`PLAN_INVALID: node ${id} text too long`);
    if (node.items && node.items.length > 14)
      throw new Error(`PLAN_INVALID: node ${id} items exceed 14`);
    for (const item of node.items ?? []) {
      for (const [field, limit] of [
        ['label', 60],
        ['value', 40],
        ['semanticRole', 20],
        ['cadence', 16],
      ] as const)
        if (item[field] !== undefined && item[field]!.length > limit)
          throw new Error(`PLAN_INVALID: node ${id} item ${field} exceeds ${limit}`);
    }
    if (node.variant && node.variant.length > 24)
      throw new Error(`PLAN_INVALID: node ${id} variant exceeds 24`);
    // Content nodes must live inside the QA safe area (decor may bleed).
    if (node.role !== 'decor') {
      const b = node.box;
      if (
        b.x < SAFE.x - 0.001 ||
        b.y < SAFE.y - 0.001 ||
        b.x + b.w > SAFE.x + SAFE.w + 0.001 ||
        b.y + b.h > SAFE.y + SAFE.h + 0.001
      )
        throw new Error(`PLAN_INVALID: node ${id} (${node.role}) crosses the safe margins`);
    }
    nodeTextFactRefs(node); // throws on unknown refs / literal digits
    return node;
  });
  if (!nodes.some((n) => n.role === 'headline' && (n.text ?? '').trim()))
    throw new Error('PLAN_INVALID: no headline node with copy');
  if (!nodes.some((n) => n.role === 'cta' && (n.text ?? '').trim()))
    throw new Error('PLAN_INVALID: no cta node with copy');
  if (!nodes.some((n) => n.role === 'dominant'))
    throw new Error('PLAN_INVALID: no dominant node (every concept needs a focal element)');
  return {
    version: DESIGN_PLAN_VERSION,
    conceptId: String(raw['conceptId'] ?? '').slice(0, 60),
    territory: String(raw['territory'] ?? ''),
    composition: String(raw['composition'] ?? ''),
    typography: String(raw['typography'] ?? ''),
    texture: String(raw['texture'] ?? ''),
    brandTreatment: String(raw['brandTreatment'] ?? ''),
    ctaTreatment: String(raw['ctaTreatment'] ?? ''),
    canvas: { width: 1000, height: 1500, margin: 70 },
    nodes,
  };
}

export function designPlanHash(plan: DesignPlan): string {
  return createHash('sha256')
    .update(JSON.stringify([plan.version, plan.conceptId, plan.nodes]))
    .digest('hex');
}

/**
 * Overlap check for nodes with text — mirrors the render QA
 * text-collision rule at plan time so a bad plan fails before any browser.
 * Intentional overlaps must be expressed through the decor/layer system
 * (backing panels), never through two text nodes sharing pixels.
 */
export function planTextCollisions(plan: DesignPlan): { a: string; b: string }[] {
  const textNodes = plan.nodes.filter((n) => (n.text ?? '').trim() || (n.items ?? []).length);
  const collisions: { a: string; b: string }[] = [];
  for (let i = 0; i < textNodes.length; i++)
    for (let j = i + 1; j < textNodes.length; j++) {
      const a = textNodes[i]!,
        b = textNodes[j]!;
      // A different paint layer cannot make two overlapping text regions
      // readable. Backing panels carry no text and are excluded above.
      const ox = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x);
      const oy = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
      if (ox > 0.005 && oy > 0.005) collisions.push({ a: a.id, b: b.id });
    }
  return collisions;
}
