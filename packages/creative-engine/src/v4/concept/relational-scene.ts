/** Opt-in relationship compiler. Legacy specs never enter this path.
 * A mechanism is an executable promise, not a free-form metaphor label.
 * Text, semantic evidence, geometry and connector endpoints share object IDs.
 */
import type { CreativeFactSheet } from '../../facts';
import { type ConceptPlan, FACT_REFS, parseConceptPlan } from './schema';
import { factView, resolveCopy, type SemanticEntry } from './compiler';
import {
  parseDesignPlan,
  planTextCollisions,
  type DesignNode,
  type DesignPlan,
} from './design-plan';
import { renderDesignPlan, type ConceptRender } from './renderer';
import { modeShape } from './visual-profile';
import { PALETTES } from '../../tokens';

export const RELATIONSHIP_VERSION = 'relationship-scene@2' as const;
export const MECHANISMS = [
  'FILL_YEAR',
  'CONVERGE',
  'ACCUMULATE',
  'REFRAME',
  'ASSEMBLE',
  'ACTION_PATH',
] as const;
export type Mechanism = (typeof MECHANISMS)[number];
export interface RelationshipSelection {
  version: typeof RELATIONSHIP_VERSION;
  mechanism: Mechanism;
}
interface SemanticObject {
  node: string;
  relatedNodes?: string[];
  evidence: SemanticEntry;
}
interface Relationship {
  kind: 'sequence' | 'converge' | 'transform' | 'accumulate';
  from: string;
  to: string;
}
export interface RelationshipScene {
  selection: RelationshipSelection;
  concept: ConceptPlan;
  plan: DesignPlan;
  objects: SemanticObject[];
  relations: Relationship[];
  /** Only compiler-owned SVG, never provider-authored markup. */
  geometry: {
    id: string;
    bounds: { x: number; y: number; width: number; height: number };
    path: string;
    fill: 'accent' | 'soft' | 'ink' | 'none';
    stroke?: boolean;
  }[];
}
const supported: Record<Mechanism, string[]> = {
  FILL_YEAR: ['PROGRESS', 'TIMELINE'],
  CONVERGE: ['COMPARISON', 'DECISION'],
  ACCUMULATE: ['LEDGER'],
  REFRAME: ['STATS'],
  ASSEMBLE: ['WORKSHEET'],
  ACTION_PATH: ['CHECKLIST'],
};
/** Cheap eligibility only. Every admitted candidate still runs normal hard QA.
 * Selection happens for new candidates, never when reading historical specs.
 */
const supportedAngles: Record<Mechanism, readonly string[]> = {
  FILL_YEAR: ['MILESTONE_PLAN', 'TIMELINE', 'OUTCOME', 'TRANSFORMATION', 'CALENDAR_PLAN'],
  CONVERGE: ['COMPARISON', 'DECISION', 'QUESTION'],
  ACCUMULATE: [
    'TRANSFORMATION',
    'CALENDAR_PLAN',
    'QUICK_REFERENCE',
    'OUTCOME',
    'MILESTONE_PLAN',
    'TIMELINE',
  ],
  REFRAME: ['MYTH_FACT'],
  ASSEMBLE: ['MINI_WORKSHEET', 'SIMPLE_PROCESS'],
  ACTION_PATH: ['CHECKLIST', 'SIMPLE_PROCESS'],
};
export function selectRelationshipScene(
  concept: ConceptPlan,
  facts: CreativeFactSheet,
): { selection?: RelationshipSelection; reason: string } {
  const mechanism = (Object.entries(supported) as [Mechanism, string[]][]).find(([, topologies]) =>
    topologies.includes(concept.topology),
  )?.[0];
  if (
    !mechanism ||
    concept.mediaTreatment !== 'CODE' ||
    !supportedAngles[mechanism].includes(concept.angle)
  )
    return { reason: 'UNSUPPORTED_VISUAL_PROMISE' };
  if (
    !modeShape(concept.communicationMode).partial &&
    !['ACCUMULATE', 'CONVERGE', 'ACTION_PATH'].includes(mechanism)
  )
    return { reason: 'RELATIONSHIP_SAVE_CAPACITY' };
  try {
    const view = factView(facts),
      headline = resolveCopy(concept.headlineTemplate, view),
      cta = resolveCopy(concept.ctaTemplate, view);
    // Measured compact grammar capacity; never shrink arbitrarily to fill it.
    if (
      headline.length > 62 ||
      cta.length > 36 ||
      view.display.annual_goal.length > 7 ||
      facts.months !== 12 ||
      facts.currency !== 'USD'
    )
      return { reason: 'RELATIONSHIP_CONTENT_CAPACITY' };
    const selection: RelationshipSelection = { version: RELATIONSHIP_VERSION, mechanism };
    compileRelationshipScene(concept, facts, selection);
    return { selection, reason: 'RELATIONSHIP_COMPATIBLE' };
  } catch {
    return { reason: 'RELATIONSHIP_FACT_OR_PLAN_CAPACITY' };
  }
}
export function parseRelationshipSelection(value: unknown): RelationshipSelection {
  const r = value as Partial<RelationshipSelection> | null;
  if (!r || r.version !== RELATIONSHIP_VERSION || !MECHANISMS.includes(r.mechanism!))
    throw new Error('RELATIONSHIP_UNSUPPORTED');
  return { version: RELATIONSHIP_VERSION, mechanism: r.mechanism! };
}
export function compileRelationshipScene(
  concept: ConceptPlan,
  facts: CreativeFactSheet,
  raw: unknown,
): RelationshipScene {
  const scene = buildRelationshipScene(concept, facts, raw);
  validateRelationshipScene(scene, facts);
  return scene;
}
function buildRelationshipScene(
  input: ConceptPlan,
  facts: CreativeFactSheet,
  raw: unknown,
): RelationshipScene {
  const concept = parseConceptPlan(input);
  const selection = parseRelationshipSelection(raw),
    m = selection.mechanism,
    view = factView(facts);
  if (!supported[m].includes(concept.topology)) throw new Error('RELATIONSHIP_TOPOLOGY_MISMATCH');
  if (
    facts.currency !== 'USD' ||
    facts.months !== 12 ||
    !['annual_goal', 'monthly_target', 'biweekly_target'].every(
      (k) => Number.isFinite(view.value[k]) && view.value[k]! > 0,
    ) ||
    Math.abs(view.value.monthly_target! * 12 - facts.goalDollars) > 0.061
  )
    throw new Error('RELATIONSHIP_FACT_CAPACITY');
  const nodes: DesignNode[] = [],
    objects: SemanticObject[] = [],
    relations: Relationship[] = [],
    geometry: RelationshipScene['geometry'] = [];
  const text = (
    id: string,
    copy: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    role: DesignNode['role'] = 'proof',
    evidence?: Omit<SemanticEntry, 'text'>,
    opts: Partial<DesignNode> = {},
  ) => {
    const resolved = resolveCopy(copy, view);
    nodes.push({
      id,
      kind: role === 'dominant' ? 'NUMBER' : 'TEXT',
      role,
      box: { x: x / 1000, y: y / 1500, w: w / 1000, h: h / 1500 },
      text: copy,
      typographyRole: role === 'headline' ? 'display' : 'body',
      fitMax: size,
      fitMin: Math.min(size, role === 'headline' ? 64 : 36),
      lineHeight: 1.24,
      ...opts,
    });
    if (evidence) objects.push({ node: id, evidence: { ...evidence, text: resolved } });
  };
  const fact = (
    id: string,
    ref: 'annual_goal' | 'monthly_target' | 'biweekly_target',
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    role: SemanticEntry['role'],
    cadence?: string,
    suffix = '',
    fgRole?: DesignNode['fgRole'],
  ) =>
    text(
      id,
      `{fact:${ref}}${suffix}`,
      x,
      y,
      w,
      h,
      size,
      'dominant',
      { role, factId: ref, value: view.value[ref], cadence },
      { fgRole, typographyRole: 'numeric', variant: 'scene-anchor' },
    );
  const edge = (kind: Relationship['kind'], from: string, to: string) =>
    relations.push({ kind, from, to });
  const path = (
    id: string,
    d: string,
    fill: RelationshipScene['geometry'][number]['fill'] = 'accent',
    stroke = false,
  ) => {
    const numbers = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number),
      xs = numbers.filter((_, i) => i % 2 === 0),
      ys = numbers.filter((_, i) => i % 2 === 1);
    geometry.push({
      id,
      path: d,
      fill,
      stroke,
      bounds: {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      },
    });
  };
  text('brand', 'BUDGETTRELLIS / MONEY MADE PRACTICAL', 80, 75, 840, 45, 26, 'brand');
  text('headline', concept.headlineTemplate, 80, 145, 840, 220, 88, 'headline');
  text('cta', concept.ctaTemplate, 80, 1320, 840, 70, 36, 'cta');
  text('footer', 'budgettrellis.com', 80, 1390, 840, 30, 26, 'brand');
  if (m === 'FILL_YEAR') {
    // The rising filled area IS the year: twelve contiguous monthly cells,
    // rather than a miniature progress bar under an unrelated hero number.
    text('context', 'ILLUSTRATIVE YEAR / NOT CURRENT BALANCE', 80, 375, 840, 55, 30, 'context', {
      role: 'CONTEXT',
    });
    for (let i = 0; i < 12; i++) {
      const x = 80 + i * 70,
        top = 1160 - (i + 1) * 42.5;
      path(
        'month-' + i,
        `M ${x} 1160 L ${x} ${top} L ${x + 65} ${top} L ${x + 65} 1160 Z`,
        i < 6 ? 'soft' : 'accent',
      );
    }
    fact('goal', 'annual_goal', 410, 480, 510, 145, 136, 'GOAL');
    text('destination', 'ANNUAL GOAL', 560, 625, 355, 45, 30, 'context');
    fact('transfer', 'monthly_target', 80, 540, 300, 110, 106, 'CONTRIBUTION', 'MONTHLY');
    text('cadence', 'each month', 80, 660, 340, 60, 46, 'context');
    text('start', 'JAN', 80, 1180, 150, 55, 38, 'proof', { role: 'MILESTONE' });
    text('mid', 'JUN', 430, 1180, 150, 55, 38, 'proof', { role: 'MILESTONE' });
    const midpoint = (Math.round(view.value.monthly_target! * 100) * 6) / 100;
    const midpointText = '$' + midpoint.toLocaleString('en-US', { maximumFractionDigits: 2 });
    nodes.push({
      id: 'midValue',
      kind: 'NUMBER',
      role: 'proof',
      box: { x: 0.34, y: 730 / 1500, w: 0.245, h: 70 / 1500 },
      items: [{ label: 'June', value: midpointText }],
      fitMin: 42,
      fitMax: 54,
      typographyRole: 'numeric',
      variant: 'scene-total',
      align: 'center',
    });
    objects.push({
      node: 'midValue',
      evidence: { role: 'MILESTONE', value: midpoint, text: midpointText },
    });
    path('midpoint-leader', 'M 462.5 808 L 462.5 892', 'ink', true);
    text('end', 'DEC', 800, 1180, 120, 55, 38, 'proof', { role: 'MILESTONE' });
    edge('sequence', 'start', 'mid');
    edge('sequence', 'mid', 'end');
    edge('accumulate', 'transfer', 'goal');
  } else if (m === 'CONVERGE') {
    text('question', 'Which rhythm fits your payday?', 80, 385, 840, 65, 42, 'context', {
      role: 'QUESTION',
    });
    fact('monthly', 'monthly_target', 80, 530, 395, 130, 112, 'BRANCH', 'MONTHLY');
    fact('biweekly', 'biweekly_target', 535, 530, 385, 130, 104, 'BRANCH', 'BIWEEKLY');
    text('monthlyLabel', 'MONTHLY', 80, 480, 380, 42, 30, 'context');
    text('biweeklyLabel', 'EVERY TWO WEEKS', 535, 480, 380, 42, 30, 'context');
    text('monthlyCount', '{fact:monthly_periods} transfers', 80, 670, 380, 55, 38, 'proof');
    text('biweeklyCount', '{fact:biweekly_periods} transfers', 535, 670, 380, 55, 38, 'proof');

    fact('goal', 'annual_goal', 200, 1050, 660, 150, 148, 'GOAL');
    text('context', 'ONE ANNUAL GOAL / CHOOSE ONE PATH', 80, 1230, 840, 45, 30, 'context', {
      role: 'CONTEXT',
    });
    edge('converge', 'monthly', 'goal');
    edge('converge', 'biweekly', 'goal');
  } else if (m === 'ACCUMULATE') {
    const deposits = modeShape(concept.communicationMode).partial ? 6 : 12;
    text(
      'context',
      deposits === 6 ? 'FIRST SIX MONTHLY DEPOSITS' : 'TWELVE MONTHLY DEPOSITS / ONE YEAR',
      80,
      375,
      840,
      55,
      32,
      'context',
      {
        role: 'CONTEXT',
      },
    );
    const names = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ];
    for (let i = 0; i < deposits; i++) {
      const x = 80 + i * (deposits === 6 ? 42 : 20),
        y = 460 + i * (deposits === 6 ? 94 : 49),
        w = 500;
      path(
        'deposit-slab-' + i,
        `M ${x} ${y} L ${x + w} ${y} L ${x + w + 14} ${y + (deposits === 6 ? 85 : 45)} L ${x + 14} ${y + (deposits === 6 ? 85 : 45)} Z`,
        i % 3 === 2 ? 'accent' : 'soft',
      );
      text(
        'deposit-' + i,
        `${names[i]} / {fact:monthly_target}`,
        x + 24,
        y + 4,
        w - 35,
        deposits === 6 ? 76 : 40,
        deposits === 6 ? 52 : 36,
        'proof',
        {
          role: 'LEDGER_ROW',
          factId: 'monthly_target',
          value: view.value.monthly_target,
          cadence: 'MONTHLY',
        },
        { fgRole: i % 3 === 2 ? 'onAccent' : 'ink', typographyRole: 'mono' },
      );
      if (i) edge('accumulate', 'deposit-' + (i - 1), 'deposit-' + i);
    }
    const sum = (Math.round(view.value.monthly_target! * 100) * deposits) / 100;
    // Derived cents are typed item evidence, not a rewritten target equality.
    nodes.push({
      id: 'total',
      kind: 'NUMBER',
      role: 'dominant',
      box: { x: 0.08, y: 0.725, w: 0.84, h: 0.08 },
      items: [
        {
          label: 'TOTAL',
          value:
            '$' +
            sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          semanticRole: 'TOTAL',
        },
      ],
      fitMin: 96,
      fitMax: 144,
      typographyRole: 'numeric',
      variant: 'scene-total',
    });
    objects.push({
      node: 'total',
      evidence: {
        role: 'TOTAL',
        value: sum,
        text:
          '$' + sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      },
    });
    text('target', 'Annual goal: {fact:annual_goal}', 80, 1230, 840, 55, 38, 'context', {
      role: 'CONTEXT',
      factId: 'annual_goal',
      value: view.value.annual_goal,
    });
    text(
      'totalLabel',
      deposits === 6 ? 'SIX-MONTH TOTAL' : 'YEAR TOTAL',
      80,
      deposits === 6 ? 1015 : 1048,
      840,
      30,
      30,
      'context',
    );
    edge('accumulate', 'deposit-' + (deposits - 1), 'total');
  } else if (m === 'REFRAME') {
    // A stated assumption is struck, never a true financial fact. Correction
    // expresses cadence visually; no fake balance or windfall claim.
    text('assumptionLabel', 'THE ASSUMPTION', 80, 390, 800, 50, 30, 'context');
    text('assumption', 'All at once.', 80, 455, 840, 150, 122, 'headline', { role: 'CONTEXT' });
    path('cancel', 'M 65 545 L 925 495', 'accent', true);
    text('shift', 'INSTEAD', 80, 650, 300, 55, 34, 'context');
    fact('monthly', 'monthly_target', 80, 730, 550, 170, 152, 'CONTRIBUTION', 'MONTHLY');
    text('monthlyLabel', 'each month.', 80, 910, 760, 95, 60, 'context');
    fact('biweekly', 'biweekly_target', 80, 1070, 395, 85, 68, 'CONTRIBUTION', 'BIWEEKLY');
    text('alternative', 'every two weeks', 80, 1160, 405, 70, 40, 'context');
    fact('goal', 'annual_goal', 540, 1070, 380, 85, 68, 'GOAL');
    text('goalLabel', 'annual goal', 540, 1160, 380, 70, 40, 'context');
    edge('transform', 'assumption', 'monthly');
  } else if (m === 'ASSEMBLE') {
    text('context', 'A SAVING ROUTINE IN THREE PARTS', 80, 380, 840, 50, 32, 'context', {
      role: 'CONTEXT',
    });
    // Three overlapping materials form a triangle: expense → contribution → schedule.
    // The third object supplies the real period count, not filler body text.
    path('paper-back', 'M 400 465 L 935 500 L 905 775 L 380 740 Z', 'soft');
    path('paper-front', 'M 70 695 L 650 660 L 675 990 L 95 1025 Z', 'accent');
    path('schedule', 'M 440 980 L 935 1010 L 910 1260 L 425 1230 Z', 'soft');
    fact('goal', 'annual_goal', 440, 500, 430, 115, 106, 'GOAL');
    text('goalLabel', 'THE YEARLY EXPENSE', 440, 625, 430, 40, 30, 'context');
    fact(
      'transfer',
      'biweekly_target',
      135,
      750,
      460,
      120,
      116,
      'CONTRIBUTION',
      'BIWEEKLY',
      '',
      'onAccent',
    );
    text('transferLabel', 'EVERY TWO WEEKS', 135, 890, 460, 55, 36, 'context', undefined, {
      fgRole: 'onAccent',
    });
    text(
      'scheduleCount',
      '{fact:biweekly_periods}',
      490,
      1020,
      170,
      125,
      116,
      'dominant',
      { role: 'CONTEXT', value: view.value.biweekly_periods },
      { variant: 'scene-anchor', typographyRole: 'numeric' },
    );
    text('action', 'TRANSFERS\nIN ONE YEAR', 680, 1030, 215, 110, 28, 'context', {
      role: 'CONTEXT',
    });
    text('repeat', 'Set once. Repeat on payday.', 480, 1160, 390, 95, 30, 'context');
    edge('sequence', 'goal', 'transfer');
    edge('sequence', 'transfer', 'scheduleCount');
  } else {
    text('context', 'BEFORE YOUR NEXT PAYDAY', 80, 365, 840, 65, 38, 'context', {
      role: 'CONTEXT',
    });
    // An expense enters a dedicated bucket; the perforated bottom ticket is
    // the repeating instruction. Values live INSIDE their action objects.
    path('bucket', 'M 90 475 L 690 475 L 660 795 L 120 795 Z', 'soft');
    path('transfer-ticket', 'M 255 840 L 915 840 L 915 1140 L 255 1140 Z', 'accent');
    path('repeat-route', 'M 735 725 C 935 725 925 790 820 840', 'ink', true);
    text('step-0', 'Name the expense', 135, 490, 495, 55, 42, 'proof', { role: 'STEP' });
    fact('goalValue', 'annual_goal', 135, 550, 500, 120, 120, 'GOAL');
    text('step-1', 'Give it its own bucket', 135, 700, 495, 65, 40, 'proof', { role: 'STEP' });
    text(
      'step-2',
      'Schedule the transfer',
      300,
      870,
      550,
      60,
      42,
      'proof',
      { role: 'STEP' },
      { fgRole: 'onAccent' },
    );
    fact(
      'transfer',
      'biweekly_target',
      300,
      945,
      550,
      110,
      116,
      'CONTRIBUTION',
      'BIWEEKLY',
      '',
      'onAccent',
    );
    text('cadence', 'EVERY TWO WEEKS', 300, 1070, 550, 48, 34, 'context', undefined, {
      fgRole: 'onAccent',
    });
    text(
      'repeatCount',
      '{fact:biweekly_periods} transfers / one year',
      300,
      1185,
      610,
      70,
      46,
      'proof',
      { role: 'CONTEXT', value: view.value.biweekly_periods },
    );
    edge('sequence', 'step-0', 'step-1');
    edge('sequence', 'step-1', 'step-2');
  }
  // Semantic units may span distinct visible regions; labels remain bound to
  // actual nodes rather than adding invisible cadence words to the manifest.
  const groups: Partial<Record<Mechanism, Record<string, string[]>>> = {
    FILL_YEAR: { transfer: ['cadence'] },
    CONVERGE: {
      monthly: ['monthlyLabel', 'monthlyCount'],
      biweekly: ['biweeklyLabel', 'biweeklyCount'],
    },
    REFRAME: { monthly: ['monthlyLabel'], biweekly: ['alternative'] },
    ASSEMBLE: { transfer: ['transferLabel'] },
    ACTION_PATH: { transfer: ['cadence'] },
  };
  for (const o of objects) {
    o.relatedNodes = groups[m]?.[o.node] ?? [];
    o.evidence.text = [
      o.evidence.text,
      ...o.relatedNodes.map((id) => resolveCopy(nodes.find((n) => n.id === id)!.text!, view)),
    ].join(' / ');
  }
  const plan = parseDesignPlan({
    version: 'design-plan@1',
    conceptId: concept.conceptId,
    territory: concept.territory,
    composition: concept.composition,
    typography: concept.typography,
    texture: 'FLAT',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'TEXT_LINE',
    nodes,
  });
  for (const edge of relations.filter((e) => e.kind === 'converge')) {
    const from = plan.nodes.find((n) => n.id === edge.from)!.box,
      to = plan.nodes.find((n) => n.id === edge.to)!.box;
    const ax = (from.x + from.w / 2) * 1000,
      ay = (from.y + from.h) * 1500 + 100,
      bx = (to.x + to.w / 2) * 1000,
      by = to.y * 1500 - 20;
    path(
      'edge-' + edge.from,
      `M ${ax} ${ay} C ${ax} ${by - 90} ${bx} ${ay + 100} ${bx} ${by}`,
      edge.from === 'monthly' ? 'accent' : 'ink',
      true,
    );
  }
  return { selection, concept, plan, objects, relations, geometry };
}
export function validateRelationshipScene(scene: RelationshipScene, facts: CreativeFactSheet) {
  const plan = parseDesignPlan(scene.plan),
    ids = new Map(plan.nodes.map((n) => [n.id, n])),
    view = factView(facts);
  const m = parseRelationshipSelection(scene.selection).mechanism;
  if (planTextCollisions(plan).length)
    throw new Error('RELATIONSHIP_TEXT_COLLISION: ' + JSON.stringify(planTextCollisions(plan)));
  const counts: Record<Mechanism, [number, number]> = {
    FILL_YEAR: [3, 13],
    CONVERGE: [2, 2],
    ACCUMULATE: modeShape(scene.concept.communicationMode).partial ? [6, 6] : [12, 12],
    REFRAME: [1, 1],
    ASSEMBLE: [2, 3],
    ACTION_PATH: [2, 3],
  };
  if (scene.relations.length !== counts[m][0] || scene.geometry.length !== counts[m][1])
    throw new Error('RELATIONSHIP_STRUCTURE_MISSING');
  const roles = new Map(scene.objects.map((o) => [o.node, o.evidence.role]));
  for (const e of scene.relations) {
    if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to)
      throw new Error('RELATIONSHIP_ENDPOINT_MISSING');
    const from = roles.get(e.from),
      to = roles.get(e.to);
    const valid =
      e.kind === 'converge'
        ? from === 'BRANCH' && to === 'GOAL'
        : e.kind === 'accumulate'
          ? (from === 'LEDGER_ROW' && ['LEDGER_ROW', 'TOTAL'].includes(to ?? '')) ||
            (from === 'CONTRIBUTION' && to === 'GOAL')
          : e.kind === 'transform'
            ? from === 'CONTEXT' && to === 'CONTRIBUTION'
            : ['MILESTONE', 'STEP', 'GOAL', 'CONTRIBUTION'].includes(from ?? '') &&
              ['MILESTONE', 'STEP', 'CONTRIBUTION', 'CONTEXT'].includes(to ?? '');
    if (!valid) throw new Error('RELATIONSHIP_ROLE_MISMATCH');
  }
  for (const o of scene.objects) {
    const n = ids.get(o.node);
    if (!n) throw new Error('RELATIONSHIP_EVIDENCE_MISSING');
    const primary = n.text
      ? resolveCopy(n.text, view)
      : (n.items ?? []).map((i) => resolveCopy(i.value ?? '', view)).join(' ');
    const visible = [
      primary,
      ...(o.relatedNodes ?? []).map((id) => {
        const label = ids.get(id);
        if (!label?.text) throw new Error('RELATIONSHIP_EVIDENCE_MISSING');
        return resolveCopy(label.text, view);
      }),
    ].join(' / ');
    if (visible !== o.evidence.text) throw new Error('RELATIONSHIP_EVIDENCE_TEXT_MISMATCH');
    const ref = o.evidence.factId;
    if (ref) {
      if (
        !(FACT_REFS as readonly string[]).includes(ref) ||
        o.evidence.value !== view.value[ref] ||
        !n.text?.includes('{fact:' + ref + '}')
      )
        throw new Error('RELATIONSHIP_FACT_MISMATCH');
      if (
        ref.endsWith('_target') &&
        o.evidence.cadence !== ref.replace('_target', '').toUpperCase()
      )
        throw new Error('RELATIONSHIP_CADENCE_MISMATCH');
    }
    if (
      o.evidence.role === 'TOTAL' &&
      o.evidence.value !==
        (Math.round(view.value.monthly_target! * 100) *
          (modeShape(scene.concept.communicationMode).partial ? 6 : 12)) /
          100
    )
      throw new Error('RELATIONSHIP_TOTAL_MISMATCH');
  }
  for (const g of scene.geometry) {
    if (
      !g.path ||
      !Number.isFinite(g.bounds.width + g.bounds.height) ||
      g.bounds.x < 0 ||
      g.bounds.y < 0 ||
      g.bounds.x + g.bounds.width > 1000 ||
      g.bounds.y + g.bounds.height > 1500
    )
      throw new Error('RELATIONSHIP_GRAPHIC_BOUNDS');
  }
  // This is a closed compiler-owned grammar, not an editable SVG/canvas API.
  // Reconstructing validates actual paths, visible labels, endpoints and paint,
  // including same-bounds geometry changes that box checks cannot discover.
  const expected = buildRelationshipScene(scene.concept, facts, scene.selection);
  if (JSON.stringify(scene) !== JSON.stringify(expected))
    throw new Error('RELATIONSHIP_COMPILED_EVIDENCE_MISMATCH');
}
export function renderRelationshipScene(
  concept: ConceptPlan,
  facts: CreativeFactSheet,
  palette: string | undefined,
  selection: unknown,
): ConceptRender {
  const scene = compileRelationshipScene(concept, facts, selection);
  const rendered = renderDesignPlan(
    scene.plan,
    facts,
    palette,
    scene.objects.map((o) => o.evidence),
  );
  const p = PALETTES[palette as keyof typeof PALETTES] ?? PALETTES.sage!;
  const colors = { accent: p.accent, soft: p.accentSoft, ink: p.ink, none: 'none' };
  const svg = `<svg aria-hidden="true" data-relationship-scene="${scene.selection.mechanism}" viewBox="0 0 1000 1500" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1">${scene.geometry.map((g) => `<path data-object="${g.id}" d="${g.path}" fill="${g.stroke ? 'none' : colors[g.fill]}" ${g.stroke ? `stroke="${colors[g.fill]}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`).join('')}</svg>`;
  // Isolated stacking keeps graph material behind labels, inside canvas clipping.
  rendered.html = rendered.html
    .replace(
      'data-hook-kind="STATEMENT"',
      `data-hook-kind="${concept.primaryHookKind ?? 'STATEMENT'}"`,
    )
    .replace('position:relative;', 'position:relative;isolation:isolate;')
    .replace('</body>', svg + '</body>');
  rendered.manifest.nodes = scene.objects.map((o) => ({
    role: o.evidence.role as never,
    regions: [o.node, ...(o.relatedNodes ?? [])],
    text: o.evidence.text,
    factId: o.evidence.factId,
    value: o.evidence.value,
    cadence: o.evidence.cadence as never,
    specificity: o.evidence.factId ? 'FACT_BOUND' : 'ARTICLE_ACTION_BOUND',
  }));
  for (const g of scene.geometry)
    rendered.regions.push({ ...g.bounds, role: 'dominant', primitive: 'relationship:' + g.id });
  rendered.quality.materialityFidelity = scene.geometry.length > 0 && scene.relations.length > 0;
  return rendered;
}
