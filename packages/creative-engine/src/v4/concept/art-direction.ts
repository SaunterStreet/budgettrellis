/** V4.6 bounded art-direction plans. AI may propose this data shape, never HTML/CSS. */
import type { DesignPlan, DesignNode, PlanBox } from './design-plan';
import { parseDesignPlan } from './design-plan';

export const ART_DIRECTION_VERSION = 'art-direction@1' as const;
type OpKind =
  | 'SCALE'
  | 'SHIFT'
  | 'ALIGN'
  | 'EDGE_ANCHOR'
  | 'OVERLAP'
  | 'EMPHASIZE'
  | 'DEEMPHASIZE'
  | 'ATTACH_CTA';

export interface ArtDirectionOperation {
  kind: OpKind;
  nodeId: string;
  targetId?: string;
  dx?: number;
  dy?: number;
  scale?: number;
  align?: 'left' | 'center' | 'right';
  edge?: 'top' | 'right' | 'bottom' | 'left';
}

export interface ArtDirectionPlan {
  version: typeof ART_DIRECTION_VERSION;
  rationale: string;
  operations: ArtDirectionOperation[];
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const bounded = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;

export function validateArtDirectionPlan(plan: unknown, base: DesignPlan): ArtDirectionPlan {
  if (!plan || typeof plan !== 'object')
    throw new Error('ART_DIRECTION_INVALID: plan must be an object');
  const raw = plan as Record<string, unknown>;
  if (raw.version !== ART_DIRECTION_VERSION)
    throw new Error('ART_DIRECTION_INVALID: unsupported version');
  if (!Array.isArray(raw.operations) || raw.operations.length > 16)
    throw new Error('ART_DIRECTION_INVALID: 0..16 operations required');
  const ids = new Set(base.nodes.map((n) => n.id));
  const operations = raw.operations.map((value, index) => {
    const op = (value ?? {}) as Record<string, unknown>;
    const kind = String(op.kind) as OpKind;
    const nodeId = String(op.nodeId);
    if (!ids.has(nodeId))
      throw new Error(`ART_DIRECTION_INVALID: operation ${index} targets unknown node`);
    if (
      ![
        'SCALE',
        'SHIFT',
        'ALIGN',
        'EDGE_ANCHOR',
        'OVERLAP',
        'EMPHASIZE',
        'DEEMPHASIZE',
        'ATTACH_CTA',
      ].includes(kind)
    )
      throw new Error(`ART_DIRECTION_INVALID: unsupported operation ${kind}`);
    if (op.targetId !== undefined && !ids.has(String(op.targetId)))
      throw new Error(`ART_DIRECTION_INVALID: operation ${index} targets unknown peer`);
    if (op.dx !== undefined && !bounded(Number(op.dx), -0.08, 0.08))
      throw new Error(`ART_DIRECTION_INVALID: dx beyond bound`);
    if (op.dy !== undefined && !bounded(Number(op.dy), -0.08, 0.08))
      throw new Error(`ART_DIRECTION_INVALID: dy beyond bound`);
    if (op.scale !== undefined && !bounded(Number(op.scale), 0.82, 1.22))
      throw new Error(`ART_DIRECTION_INVALID: scale beyond bound`);
    return {
      kind,
      nodeId,
      targetId: op.targetId === undefined ? undefined : String(op.targetId),
      dx: op.dx === undefined ? undefined : Number(op.dx),
      dy: op.dy === undefined ? undefined : Number(op.dy),
      scale: op.scale === undefined ? undefined : Number(op.scale),
      align: ['left', 'center', 'right'].includes(String(op.align))
        ? (op.align as ArtDirectionOperation['align'])
        : undefined,
      edge: ['top', 'right', 'bottom', 'left'].includes(String(op.edge))
        ? (op.edge as ArtDirectionOperation['edge'])
        : undefined,
    };
  });
  return {
    version: ART_DIRECTION_VERSION,
    rationale: String(raw.rationale ?? '').slice(0, 240),
    operations,
  };
}

function moveBox(box: PlanBox, dx: number, dy: number): PlanBox {
  return {
    ...box,
    x: clamp(box.x + dx, 0.07, 0.93 - box.w),
    y: clamp(box.y + dy, 0.047, 0.953 - box.h),
  };
}

export function applyArtDirectionPlan(base: DesignPlan, candidate: unknown): DesignPlan {
  const plan = validateArtDirectionPlan(candidate, base);
  const nodes = base.nodes.map((node) => ({
    ...node,
    box: { ...node.box },
    items: node.items?.map((item) => ({ ...item })),
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const op of plan.operations) {
    const node = byId.get(op.nodeId)!;
    if (op.kind === 'SHIFT') node.box = moveBox(node.box, op.dx ?? 0, op.dy ?? 0);
    if (op.kind === 'SCALE') {
      const scale = op.scale ?? 1;
      const nw = clamp(node.box.w * scale, 0.08, 0.86);
      const nh = clamp(node.box.h * scale, 0.04, 0.906);
      node.box = {
        x: clamp(node.box.x - (nw - node.box.w) / 2, 0.07, 0.93 - nw),
        y: clamp(node.box.y - (nh - node.box.h) / 2, 0.047, 0.953 - nh),
        w: nw,
        h: nh,
      };
    }
    if (op.kind === 'ALIGN' && op.align) node.align = op.align;
    if (op.kind === 'EDGE_ANCHOR' && op.edge) {
      if (op.edge === 'right') node.box = { ...node.box, x: 0.93 - node.box.w };
      if (op.edge === 'left') node.box = { ...node.box, x: 0.07 };
      if (op.edge === 'top') node.box = { ...node.box, y: 0.047 };
      if (op.edge === 'bottom') node.box = { ...node.box, y: 0.953 - node.box.h };
    }
    if (op.kind === 'OVERLAP' && op.targetId) {
      const target = byId.get(op.targetId)!;
      node.z = Math.max(node.z ?? 0, (target.z ?? 0) + 1);
      node.box = moveBox(node.box, op.dx ?? 0, op.dy ?? 0);
    }
    if (op.kind === 'EMPHASIZE') node.emphasis = 3;
    if (op.kind === 'DEEMPHASIZE') node.emphasis = 1;
    if (op.kind === 'ATTACH_CTA') node.box = moveBox(node.box, 0, op.dy ?? -0.02);
  }
  return parseDesignPlan({ ...base, nodes });
}

/**
 * Vertical rhythm compaction: large empty bands between stacked content rows
 * read as unloaded/inert space. Rows are groups of nodes sharing a y-range;
 * each later row may move UP by at most 0.12 (canvas fraction) and never
 * closer than 0.03 to the row above. Content only rises, never falls, so the
 * result keeps the top anchor and gains deliberate bottom margin.
 */
function compactVerticalRhythm(plan: DesignPlan): DesignPlan {
  const content = plan.nodes
    .filter((node) => node.role !== 'decor' && node.role !== 'brand' && node.id !== 'footer')
    .sort((a, b) => a.box.y - b.box.y);
  if (content.length < 3) return plan;
  type Row = { nodes: DesignNode[]; y: number; bottom: number; shift: number };
  const rows: Row[] = [];
  for (const node of content) {
    const row = rows.find(
      (r) => node.box.y < r.bottom - 0.005 && node.box.y + node.box.h > r.y + 0.005,
    );
    if (row) {
      row.nodes.push(node);
      row.bottom = Math.max(row.bottom, node.box.y + node.box.h);
      row.y = Math.min(row.y, node.box.y);
    } else rows.push({ nodes: [node], y: node.box.y, bottom: node.box.y + node.box.h, shift: 0 });
  }
  let cumulative = 0;
  for (let i = 1; i < rows.length; i++) {
    const gap = rows[i]!.y - cumulative - rows[i - 1]!.bottom + rows[i - 1]!.shift;
    if (gap > 0.055) cumulative += Math.min(gap - 0.03, 0.12);
    rows[i]!.shift = cumulative;
  }
  if (cumulative === 0) return plan;
  const shiftById = new Map<string, number>();
  for (const row of rows) for (const node of row.nodes) shiftById.set(node.id, row.shift);
  return parseDesignPlan({
    ...plan,
    nodes: plan.nodes.map((node) => {
      const shift = shiftById.get(node.id) ?? 0;
      if (!shift) return node;
      return { ...node, box: { ...node.box, y: Math.max(0.047, node.box.y - shift) } };
    }),
  });
}

export function deterministicArtDirection(base: DesignPlan): DesignPlan {
  const compacted = compactVerticalRhythm(base);
  const operations: ArtDirectionOperation[] = [];
  const byId = new Map(compacted.nodes.map((node) => [node.id, node]));
  const contentBeats = compacted.nodes
    .filter(
      (node) =>
        node.role !== 'decor' &&
        node.role !== 'brand' &&
        node.id !== 'cta' &&
        (node.text || node.items?.length),
    )
    .sort((a, b) => b.box.y + b.box.h - (a.box.y + a.box.h));
  const lastBeat = contentBeats[0];
  const cta = byId.get('cta');
  const headline = byId.get('headline');
  const hero = byId.get('heroNumber');
  // CTA anchoring: a CTA that floats far below the last content beat reads as
  // chrome; attach it to the content block (bounded shift, never overlapping).
  if (cta && lastBeat) {
    const gap = cta.box.y - (lastBeat.box.y + lastBeat.box.h);
    if (gap > 0.06) {
      const dy = -Math.min(gap - 0.05, 0.078);
      if (dy < -0.005) operations.push({ kind: 'SHIFT', nodeId: 'cta', dy });
    }
  }
  // Asymmetric tension: in split/rail compositions the hero reads opposite the
  // headline instead of sharing its alignment (removes the seeded coin flip).
  if (
    headline &&
    hero &&
    ['ASYMMETRIC_SPLIT', 'LEFT_RAIL', 'RIGHT_RAIL', 'EDITORIAL_COLUMN'].includes(
      compacted.composition,
    )
  ) {
    const opposite = (headline.align ?? 'left') === 'left' ? 'right' : 'left';
    if (hero.align !== opposite)
      operations.push({ kind: 'ALIGN', nodeId: 'heroNumber', align: opposite });
  }
  if (base.conceptId === 'rule-of-thumb')
    operations.push(
      { kind: 'SCALE', nodeId: 'heroNumber', scale: 1.06 },
      { kind: 'SHIFT', nodeId: 'heroNumber', dy: -0.035 },
      { kind: 'SHIFT', nodeId: 'process', dy: -0.035 },
    );
  if (base.conceptId === 'ledger-rail') operations.push({ kind: 'EMPHASIZE', nodeId: 'ledger' });
  if (base.conceptId === 'comparison-split')
    operations.push(
      { kind: 'EMPHASIZE', nodeId: 'branches' },
      { kind: 'ALIGN', nodeId: 'branches', align: 'center' },
    );
  return operations.length
    ? applyArtDirectionPlan(compacted, {
        version: ART_DIRECTION_VERSION,
        rationale: 'deterministic role-driven tension, anchoring and flow refinement',
        operations,
      })
    : compacted;
}
