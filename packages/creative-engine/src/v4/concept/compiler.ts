/**
 * V4.3 CONCEPT → DESIGN PLAN COMPILER (deterministic).
 *
 * Materializes a ConceptPlan into concrete geometry: the composition
 * archetype divides the canvas, the information topology fills the body with
 * expressive primitives, the typography archetype binds type behavior, the
 * texture territory adds material decor, and the chrome treatments place
 * brand + CTA. Every number in the output arrives through a fact token from
 * the deterministic article fact sheet — the compiler cannot invent money.
 *
 * Deterministic: same (plan, facts, salt) ⇒ same design plan. The salt varies
 * in-territory micro-layout (exact splits, row counts, variant keys) so the
 * same concept on a different article lands on different details.
 */
import { createHash } from 'node:crypto';
import type { CreativeFactSheet } from '../../facts';
import { type ConceptPlan, type FactRef, FACT_REFS } from './schema';
import { hierarchyFor, modeShape } from './visual-profile';
import {
  type DesignNode,
  type DesignPlan,
  type PlanBox,
  type PlanItem,
  DESIGN_PLAN_VERSION,
  parseDesignPlan,
} from './design-plan';

// ---------------------------------------------------------------------------
// Fact resolution — the only source of numbers
// ---------------------------------------------------------------------------

export interface FactView {
  display: Record<FactRef, string>;
  value: Record<string, number>;
}

export function factView(facts: CreativeFactSheet): FactView {
  const money = (n: number) =>
    Number.isInteger(n)
      ? `$${n.toLocaleString('en-US')}`
      : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const target = (cadence: string) => facts.targets.find((t) => t.cadence === cadence);
  const display = {} as Record<FactRef, string>;
  const value: Record<string, number> = { annual_goal: facts.goalDollars };
  display['annual_goal'] = money(facts.goalDollars);
  for (const ref of FACT_REFS) {
    if (ref === 'annual_goal') continue;
    if (ref === 'months_count') {
      display[ref] = String(facts.months);
      value[ref] = facts.months;
      continue;
    }
    const cadence =
      ref === 'monthly_periods'
        ? 'MONTHLY'
        : ref === 'biweekly_periods'
          ? 'BIWEEKLY'
          : ref.replace('_target', '').toUpperCase();
    const t = target(cadence);
    if (!t) continue;
    if (ref.endsWith('_periods')) {
      display[ref] = String(t.periods);
      value[ref] = t.periods;
    } else {
      display[ref] = money(t.amount);
      value[ref] = t.amount;
    }
  }
  return { display, value };
}

/** Resolve {fact:ref} tokens; throws on unknown refs or unresolved facts. */
export function resolveCopy(template: string, view: FactView): string {
  const resolved = template.replace(/\{fact:([a-z_]+)\}/g, (_, ref: string) => {
    if (!(FACT_REFS as readonly string[]).includes(ref))
      throw new Error(`COPY_INVALID: unknown fact ${ref}`);
    const display = view.display[ref as FactRef];
    if (display === undefined)
      throw new Error(`COPY_INVALID: fact ${ref} unavailable for this article`);
    return display;
  });
  if (/\{fact:/.test(resolved)) throw new Error('COPY_INVALID: unresolved fact token');
  return resolved;
}

// ---------------------------------------------------------------------------
// Seeded variation
// ---------------------------------------------------------------------------

function seededPick<T>(seed: string, values: readonly T[]): T {
  const h = createHash('sha256').update(seed).digest();
  return values[h[0]! % values.length]!;
}
function seededInt(seed: string, min: number, max: number): number {
  const h = createHash('sha256').update(seed).digest();
  return min + (h.readUInt16BE(0) % (max - min + 1));
}

// ---------------------------------------------------------------------------
// Typography profiles
// ---------------------------------------------------------------------------

const SERIF = "Georgia,'Liberation Serif',serif";
const SANS = "'Helvetica Neue','Liberation Sans',Arial,sans-serif";
const MONO = "'Courier New','Liberation Mono',monospace";
const CHARTER = "'Charter','Bitstream Charter','Liberation Serif',Georgia,serif";

export interface TypeProfile {
  display: string;
  numeric: string;
  label: string;
  body: string;
  annotation: string;
  headlineFit: [number, number];
  numberFit: [number, number];
  labelCase: 'none' | 'upper';
  labelTracking: number;
  headlineLH: number;
  displayWeight: number;
}

export function typeProfileFor(typography: string): TypeProfile {
  switch (typography) {
    case 'NUMERIC_DOMINANT':
      return {
        display: SANS,
        numeric: SERIF,
        label: SANS,
        body: SANS,
        annotation: SANS,
        headlineFit: [56, 30],
        numberFit: [152, 96],
        labelCase: 'upper',
        labelTracking: 0.12,
        headlineLH: 1.2,
        displayWeight: 500,
      };
    case 'CONDENSED_LABEL':
      return {
        display: SANS,
        numeric: SANS,
        label: SANS,
        body: SANS,
        annotation: SANS,
        headlineFit: [84, 44],
        numberFit: [110, 64],
        labelCase: 'upper',
        labelTracking: 0.14,
        headlineLH: 1.2,
        displayWeight: 700,
      };
    case 'OVERSIZED_QUESTION':
      return {
        display: SERIF,
        numeric: SERIF,
        label: SANS,
        body: SANS,
        annotation: SERIF,
        headlineFit: [104, 54],
        numberFit: [128, 72],
        labelCase: 'upper',
        labelTracking: 0.1,
        headlineLH: 1.2,
        displayWeight: 700,
      };
    case 'MINIMAL_HEADLINE':
      return {
        display: CHARTER,
        numeric: CHARTER,
        label: SANS,
        body: CHARTER,
        annotation: CHARTER,
        headlineFit: [66, 36],
        numberFit: [96, 56],
        labelCase: 'upper',
        labelTracking: 0.16,
        headlineLH: 1.28,
        displayWeight: 400,
      };
    case 'MAGAZINE_HIERARCHY':
      return {
        display: SERIF,
        numeric: SERIF,
        label: SANS,
        body: SANS,
        annotation: SERIF,
        headlineFit: [92, 48],
        numberFit: [128, 72],
        labelCase: 'upper',
        labelTracking: 0.18,
        headlineLH: 1.2,
        displayWeight: 700,
      };
    case 'WORKSHEET_HIERARCHY':
      return {
        display: SANS,
        numeric: SANS,
        label: SANS,
        body: SANS,
        annotation: CHARTER,
        headlineFit: [74, 40],
        numberFit: [96, 56],
        labelCase: 'upper',
        labelTracking: 0.08,
        headlineLH: 1.18,
        displayWeight: 700,
      };
    case 'RECEIPT_MONO':
      return {
        display: MONO,
        numeric: MONO,
        label: MONO,
        body: MONO,
        annotation: MONO,
        headlineFit: [64, 34],
        numberFit: [84, 48],
        labelCase: 'upper',
        labelTracking: 0.06,
        headlineLH: 1.24,
        displayWeight: 700,
      };
    case 'DASHBOARD_SANS':
      return {
        display: SANS,
        numeric: MONO,
        label: SANS,
        body: SANS,
        annotation: SANS,
        headlineFit: [72, 38],
        numberFit: [104, 60],
        labelCase: 'upper',
        labelTracking: 0.1,
        headlineLH: 1.2,
        displayWeight: 700,
      };
    default: // EDITORIAL_SERIF
      return {
        display: SERIF,
        numeric: SERIF,
        label: SANS,
        body: SANS,
        annotation: SERIF,
        headlineFit: [96, 48],
        numberFit: [132, 76],
        labelCase: 'upper',
        labelTracking: 0.1,
        headlineLH: 1.16,
        displayWeight: 700,
      };
  }
}

// ---------------------------------------------------------------------------
// Composition zone templates (canvas fractions; safe area x .07-.93, y .047-.953)
// ---------------------------------------------------------------------------

interface Zones {
  brand: PlanBox | null;
  headline: PlanBox;
  dominant: PlanBox | null;
  body: PlanBox | null;
  cta: PlanBox;
}

function box(x: number, y: number, w: number, h: number): PlanBox {
  return {
    x: Math.round(x * 200) / 200,
    y: Math.round(y * 200) / 200,
    w: Math.round(w * 200) / 200,
    h: Math.round(h * 200) / 200,
  };
}

function zonesFor(
  composition: string,
  brandTreatment: string,
  ctaTreatment: string,
  seed: string,
): Zones {
  const L = 0.07,
    R = 0.93,
    T = 0.052,
    W = R - L;
  const brandTop: PlanBox | null =
    brandTreatment === 'MASTHEAD_TOP'
      ? box(L, T, W, 0.028)
      : brandTreatment === 'MASTHEAD_CENTER'
        ? box(L + W * 0.14, T, W * 0.72, 0.028)
        : null;
  const ctaY = ctaTreatment === 'CORNER_TAB' ? 0.85 : 0.858;
  const cta: PlanBox =
    ctaTreatment === 'PILL_BOTTOM'
      ? box(L + W * 0.14, ctaY, W * 0.72, 0.05)
      : ctaTreatment === 'BUTTON_IN_PANEL'
        ? box(L + 0.01, ctaY, W * 0.52, 0.052)
        : ctaTreatment === 'CORNER_TAB'
          ? box(L, ctaY, W * 0.6, 0.056)
          : box(L, ctaY, W * 0.86, 0.038); // TEXT_LINE / ARROW_LED
  const headlineTop = brandTop ? T + 0.044 : T + 0.014;
  const ctaTop = cta.y - 0.03;
  switch (composition) {
    case 'BOTTOM_HEAVY':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W, 0.15),
        dominant: null,
        body: box(L, 0.27, W, ctaTop - 0.28),
        cta,
      };
    case 'CENTERED_POSTER':
      return {
        brand: brandTop,
        headline: box(L + W * 0.06, 0.17, W * 0.88, 0.15),
        dominant: box(L + W * 0.13, 0.36, W * 0.74, 0.26),
        body: box(L + W * 0.1, 0.66, W * 0.8, ctaTop - 0.68),
        cta,
      };
    case 'ASYMMETRIC_SPLIT': {
      const split = seededInt(seed + ':split', 56, 62) / 100;
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W * split - 0.02, 0.32),
        dominant: box(L + W * split + 0.015, headlineTop, W * (1 - split) - 0.015, 0.4),
        body: box(L, headlineTop + 0.35, W * split - 0.02, ctaTop - headlineTop - 0.37),
        cta,
      };
    }
    case 'LEFT_RAIL':
      return {
        brand: brandTop,
        headline: box(L + W * 0.3, headlineTop, W * 0.7, 0.18),
        dominant: box(L + W * 0.3, headlineTop + 0.21, W * 0.7, 0.28),
        body: box(L, headlineTop, W * 0.27, ctaTop - headlineTop - 0.01),
        cta,
      };
    case 'RIGHT_RAIL':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W * 0.68, 0.18),
        dominant: box(L, headlineTop + 0.21, W * 0.68, 0.28),
        body: box(L + W * 0.72, headlineTop, W * 0.28, ctaTop - headlineTop - 0.01),
        cta,
      };
    case 'MODULAR_GRID':
    case 'STACKED_CARDS':
    case 'DIAGONAL_PROGRESSION':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W, 0.18),
        dominant: null,
        body: box(L, headlineTop + 0.21, W, ctaTop - headlineTop - 0.23),
        cta,
      };
    case 'FULL_BLEED_PHOTO':
    case 'FRAMED_PHOTO':
      return {
        brand: brandTop,
        headline: box(L, headlineTop + 0.02, W * 0.86, 0.15),
        dominant: box(L, 0.26, W, 0.32),
        body: box(L, 0.61, W, ctaTop - 0.63),
        cta,
      };
    case 'EDITORIAL_COLUMN':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W * 0.58, 0.22),
        dominant: box(L, headlineTop + 0.25, W * 0.58, 0.2),
        body: box(L, headlineTop + 0.48, W * 0.58, ctaTop - headlineTop - 0.5),
        cta,
      };
    case 'RADIAL_EMPHASIS':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W, 0.14),
        dominant: box(L + W * 0.22, 0.24, W * 0.56, 0.3),
        body: box(L, 0.58, W, ctaTop - 0.6),
        cta,
      };
    case 'OVERSIZED_NUMBER':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W * 0.62, 0.15),
        dominant: box(L + W * 0.05, headlineTop + 0.17, W * 0.9, 0.38),
        body: box(L, headlineTop + 0.57, W, ctaTop - headlineTop - 0.59),
        cta,
      };
    case 'WHITESPACE_LED':
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W * 0.66, 0.13),
        dominant: box(L + W * 0.3, 0.32, W * 0.63, 0.26),
        body: box(L, 0.63, W * 0.62, ctaTop - 0.65),
        cta,
      };
    default: // TOP_HEAVY
      return {
        brand: brandTop,
        headline: box(L, headlineTop, W, 0.2),
        dominant: box(L, headlineTop + 0.23, W, 0.22),
        body: box(L, headlineTop + 0.48, W, ctaTop - headlineTop - 0.5),
        cta,
      };
  }
}

// ---------------------------------------------------------------------------
// Body primitives per topology — sub-boxes never overlap
// ---------------------------------------------------------------------------

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** Exact cent display for computed reference sums (ledger/equation totals). */
const money2 = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PROCESS_STEPS = [
  { label: 'Pick the yearly cost', value: 'one bill, one fund' },
  { label: 'Divide by months', value: '{fact:monthly_target} monthly' },
  { label: 'Automate payday transfer', value: '{fact:biweekly_target} each check' },
  { label: 'Goal fully funded', value: '{fact:annual_goal} by year end' },
];
// V5.2 feed-scale copy: checklist items are the mechanism and must survive
// the 236px feed — short enough to render at the 36px proof tier.
const CHECKLIST_ITEMS = [
  'Name the expense',
  'Open one bucket for it',
  'Set {fact:monthly_target} per month',
  'Move it to payday',
  'Check it quarterly',
];

export interface SemanticEntry {
  role: string;
  factId?: string;
  value?: number;
  text: string;
  cadence?: string;
}

/** Split a body zone into non-overlapping horizontal strips (fixed 4-tuple). */
function strips(zone: PlanBox, weights: number[]): [PlanBox, PlanBox, PlanBox, PlanBox] {
  const padded = [...weights, ...Array.from({ length: 4 - weights.length }, () => 0.0001)];
  const total = padded.reduce((a, b) => a + b, 0);
  let y = zone.y;
  const out = padded.map((weight) => {
    const h = (zone.h * weight) / total;
    const part = box(zone.x, y, zone.w, h);
    y += h + 0.008;
    return part;
  });
  return [out[0]!, out[1]!, out[2]!, out[3]!];
}

function bodyFor(
  plan: ConceptPlan,
  view: FactView,
  zone: PlanBox,
  seed: string,
  hierarchy: import('./visual-profile').HierarchyProfile,
  proofUnits: number,
  heroDisplaysGoal = false,
): { nodes: DesignNode[]; semantic: SemanticEntry[] } {
  void hierarchy;
  const nodes: DesignNode[] = [];
  const semantic: SemanticEntry[] = [];
  const money = (ref: FactRef) => view.display[ref];
  const density = plan.densityClass;

  const build = (main: Omit<DesignNode, 'box'>, box_: PlanBox) =>
    nodes.push({ ...main, box: box_ });

  switch (plan.topology) {
    case 'LEDGER': {
      // Content budget: partial modes preview the rhythm with a FEW rows and
      // an OVERSIZED TOTAL hero; full modes may render the year. 12-row
      // ledgers keep the visible total cent-exact; a 4-row preview's TOTAL
      // is likewise its exact 4-month sum (near-canonical by construction).
      if (proofUnits < 4) {
        // PARTIAL REVEAL: the receipt's oversized TOTAL (the year itself) is
        // the hero; one canonical deposit line previews the rhythm. Every
        // rendered number stays canonical — no invented partial sums.
        const [receiptMain, receiptCtx] = strips(zone, [4, 1.3]);
        build(
          {
            id: 'ledger',
            kind: 'TABLE',
            role: 'dominant',
            variant: 'receipt-preview',
            items: [
              {
                label: 'EACH MONTH',
                value: money('monthly_target'),
                factRef: 'monthly_target',
                semanticRole: 'CONTRIBUTION',
                cadence: 'MONTHLY',
              },
              {
                label: 'TOTAL',
                value: money('annual_goal'),
                factRef: 'annual_goal',
                semanticRole: 'TOTAL',
              },
            ],
            typographyRole: 'mono',
          },
          receiptMain,
        );
        semantic.push({
          role: 'CONTRIBUTION',
          factId: 'monthly_target',
          value: view.value['monthly_target'],
          text: `${money('monthly_target')} each month`,
          cadence: 'MONTHLY',
        });
        semantic.push({
          role: 'TOTAL',
          factId: 'annual_goal',
          value: view.value['annual_goal'],
          text: money('annual_goal'),
        });
        build(
          {
            id: 'context',
            kind: 'TEXT',
            role: 'context',
            text: seededPick(seed + ':ctx', [
              'Twelve lines like this, printed in a year',
              'One deposit a month, kept by hand',
            ]),
            typographyRole: 'label',
          },
          receiptCtx,
        );
        semantic.push({ role: 'CONTEXT', text: 'context / twelve lines like this' });
        break;
      }
      const rows =
        view.value['months_count'] === 12 ? 12 : Math.min(6, view.value['months_count'] ?? 12);
      const items: PlanItem[] = [];
      for (let i = 0; i < rows; i++) {
        const label = MONTHS[i % 12]!;
        items.push({
          label,
          value: money('monthly_target'),
          factRef: 'monthly_target',
          semanticRole: 'LEDGER_ROW',
          cadence: 'MONTHLY',
        });
        semantic.push({
          role: 'LEDGER_ROW',
          factId: 'monthly_target',
          value: view.value['monthly_target'],
          text: `${label} / ${money('monthly_target')} / monthly`,
          cadence: 'MONTHLY',
        });
      }
      const sum = Math.round((view.value['monthly_target'] ?? 0) * rows * 100) / 100;
      items.push({ label: 'TOTAL', value: money2(sum), semanticRole: 'TOTAL' });
      semantic.push({ role: 'TOTAL', value: sum, text: `TOTAL / ${money2(sum)}` });
      const [mainBox, ctxBox] = strips(zone, [4, 1.4]);
      build(
        {
          id: 'ledger',
          kind: 'TABLE',
          role: 'dominant',
          items,
          variant: 'ledger',
          typographyRole: 'mono',
        },
        mainBox,
      );
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: seededPick(seed + ':ctx', [
            'A {fact:annual_goal} year, planned on one page',
            'Every month of a {fact:annual_goal} year',
          ]),
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({
        role: 'CONTEXT',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: `context / ${money('annual_goal')}`,
      });
      break;
    }
    case 'COMPARISON':
    case 'DECISION': {
      const [questionBox, mainBox, outcomeBox, ctxBox] = strips(zone, [1, 4, 1.2, 1.2]);
      // A decision/comparison must render exactly one QUESTION (semantic QA).
      build(
        {
          id: 'question',
          kind: 'TEXT',
          role: 'proof',
          text: 'Monthly or biweekly?',
          typographyRole: 'label',
          align: 'center',
        },
        questionBox,
      );
      semantic.push({ role: 'QUESTION', text: 'Monthly or biweekly?' });
      const branches: PlanItem[] = [
        {
          label: 'MONTHLY',
          value: money('monthly_target'),
          factRef: 'monthly_target',
          semanticRole: 'BRANCH',
          cadence: 'MONTHLY',
        },
        {
          label: 'BIWEEKLY',
          value: money('biweekly_target'),
          factRef: 'biweekly_target',
          semanticRole: 'BRANCH',
          cadence: 'BIWEEKLY',
        },
      ];
      for (const b of branches) {
        const periods =
          b.cadence === 'MONTHLY'
            ? view.display['monthly_periods']
            : view.display['biweekly_periods'];
        semantic.push({
          role: 'BRANCH',
          factId: b.factRef,
          value: view.value[b.factRef!],
          text: `${b.label} / ${b.value} / ${periods} transfers`,
          cadence: b.cadence,
        });
      }
      build(
        {
          id: 'branches',
          kind: 'CARD',
          role: 'dominant',
          items: branches,
          variant: plan.topology === 'DECISION' ? 'decision' : 'versus',
          bgRole: 'panel',
        },
        mainBox,
      );
      build(
        {
          id: 'outcome',
          kind: 'TEXT',
          role: 'proof',
          text: 'Same {fact:annual_goal} goal — pick your payday rhythm',
          typographyRole: 'body',
          align: 'center',
        },
        outcomeBox,
      );
      semantic.push({
        role: 'CONTEXT',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: `Same ${money('annual_goal')} goal`,
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'Both rhythms fund the same year',
          typographyRole: 'label',
        },
        ctxBox,
      );
      break;
    }
    case 'EQUATION': {
      const [mainBox, ctxBox] = strips(zone, [4, 1.4]);
      // RESULT is the exact cent-sum (operand × periods) — displaying the
      // rounded goal instead would fail the equation's exactness check.
      const sum =
        Math.round(
          (view.value['monthly_target'] ?? 0) * (view.value['monthly_periods'] ?? 12) * 100,
        ) / 100;
      build(
        {
          id: 'equation',
          kind: 'TEXT',
          role: 'dominant',
          typographyRole: 'numeric',
          align: 'center',
          variant: 'equation',
          items: [
            {
              label: 'OPERAND',
              value: money('monthly_target'),
              factRef: 'monthly_target',
              semanticRole: 'OPERAND',
              cadence: 'MONTHLY',
            },
            {
              label: 'PERIOD_COUNT',
              value: `× ${view.display['monthly_periods']}`,
              semanticRole: 'PERIOD_COUNT',
            },
            { label: 'RESULT', value: money2(sum), semanticRole: 'RESULT' },
          ],
        },
        mainBox,
      );
      semantic.push({
        role: 'OPERAND',
        factId: 'monthly_target',
        value: view.value['monthly_target'],
        text: `${money('monthly_target')} monthly`,
        cadence: 'MONTHLY',
      });
      semantic.push({ role: 'PERIOD_COUNT', text: `× ${view.display['monthly_periods']}` });
      semantic.push({ role: 'RESULT', value: sum, text: money2(sum) });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'The whole {fact:annual_goal} year is one multiplication',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({
        role: 'CONTEXT',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: `context / ${money('annual_goal')}`,
      });
      break;
    }
    case 'PROGRESS': {
      const [mainBox, noteBox, ctxBox] = strips(zone, [4, 1.2, 1.2]);
      build(
        {
          id: 'progress',
          kind: plan.composition === 'RADIAL_EMPHASIS' ? 'RING' : 'BAR',
          role: 'dominant',
          variant: 'illustrative',
          items: [
            { label: 'YEAR COMPLETED', value: '33%', semanticRole: 'GOAL' },
            {
              label: 'BALANCE',
              value: money('annual_goal'),
              factRef: 'annual_goal',
              semanticRole: 'CONTEXT',
            },
          ],
        },
        mainBox,
      );
      semantic.push({
        role: 'GOAL',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: money('annual_goal'),
      });
      build(
        {
          id: 'progressNote',
          kind: 'TEXT',
          role: 'proof',
          text: 'Illustrative year — {fact:monthly_target} per month keeps it on track',
          typographyRole: 'annotation',
          align: 'center',
        },
        noteBox,
      );
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'monthly_target',
        value: view.value['monthly_target'],
        text: `${money('monthly_target')} per month`,
        cadence: 'MONTHLY',
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'Every deposit is automatic',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / every deposit is automatic' });
      break;
    }
    case 'CALENDAR': {
      const [mainBox, ctxBox] = strips(zone, [5, 1.4]);
      const months =
        view.value['months_count'] === 12
          ? 12
          : Math.max(6, Math.min(12, view.value['months_count'] ?? 12));
      const items: PlanItem[] = MONTHS.slice(0, months).map((m) => ({
        label: m,
        value: money('monthly_target'),
        factRef: 'monthly_target',
        semanticRole: 'LEDGER_ROW',
        cadence: 'MONTHLY',
      }));
      const sum = Math.round((view.value['monthly_target'] ?? 0) * months * 100) / 100;
      items.push({ label: 'YEAR', value: money2(sum), semanticRole: 'TOTAL' });
      for (let i = 0; i < items.length - 1; i++)
        semantic.push({
          role: 'LEDGER_ROW',
          factId: 'monthly_target',
          value: view.value['monthly_target'],
          text: `${items[i]!.label} / ${money('monthly_target')} / monthly`,
          cadence: 'MONTHLY',
        });
      semantic.push({ role: 'TOTAL', value: sum, text: `YEAR / ${money2(sum)}` });
      build(
        { id: 'calendar', kind: 'CALENDAR', role: 'dominant', items, variant: 'deposit-calendar' },
        mainBox,
      );
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'A {fact:annual_goal} year, one square at a time',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({
        role: 'CONTEXT',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: `context / ${money('annual_goal')}`,
      });
      break;
    }
    case 'STATS': {
      const [mainBox, ctxBox] = strips(zone, [4, 1.4]);
      if (proofUnits <= 2) {
        // CLICK-ORIENTED: one giant KPI + two ghost chips — the old
        // three-equal-cells dashboard failure mode is gone.
        build(
          {
            id: 'stats',
            kind: 'GRID',
            role: 'dominant',
            variant: 'giant-kpi',
            items: [
              {
                label: 'PER PAYCHECK',
                value: money('biweekly_target'),
                factRef: 'biweekly_target',
                semanticRole: 'CONTRIBUTION',
                cadence: 'BIWEEKLY',
              },
              {
                label: 'PER MONTH',
                value: money('monthly_target'),
                factRef: 'monthly_target',
                semanticRole: 'CONTRIBUTION',
                cadence: 'MONTHLY',
              },
              {
                label: 'PER YEAR',
                value: money('annual_goal'),
                factRef: 'annual_goal',
                semanticRole: 'GOAL',
              },
            ],
          },
          mainBox,
        );
        semantic.push({
          role: 'CONTRIBUTION',
          factId: 'biweekly_target',
          value: view.value['biweekly_target'],
          text: `${money('biweekly_target')} per paycheck`,
          cadence: 'BIWEEKLY',
        });
        semantic.push({
          role: 'CONTRIBUTION',
          factId: 'monthly_target',
          value: view.value['monthly_target'],
          text: `${money('monthly_target')} per month`,
          cadence: 'MONTHLY',
        });
        semantic.push({
          role: 'GOAL',
          factId: 'annual_goal',
          value: view.value['annual_goal'],
          text: money('annual_goal'),
        });
        build(
          {
            id: 'context',
            kind: 'TEXT',
            role: 'context',
            text: 'One goal, three ways to slice it',
            typographyRole: 'label',
          },
          ctxBox,
        );
        semantic.push({ role: 'CONTEXT', text: 'context / one goal three ways' });
        break;
      }
      build(
        {
          id: 'stats',
          kind: 'GRID',
          role: 'dominant',
          items: [
            {
              label: 'PER MONTH',
              value: money('monthly_target'),
              factRef: 'monthly_target',
              semanticRole: 'CONTRIBUTION',
              cadence: 'MONTHLY',
            },
            {
              label: 'PER PAYCHECK',
              value: money('biweekly_target'),
              factRef: 'biweekly_target',
              semanticRole: 'CONTRIBUTION',
              cadence: 'BIWEEKLY',
            },
            {
              label: 'PER YEAR',
              value: money('annual_goal'),
              factRef: 'annual_goal',
              semanticRole: 'GOAL',
            },
          ],
          variant: 'stat-trio',
        },
        mainBox,
      );
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'monthly_target',
        value: view.value['monthly_target'],
        text: `${money('monthly_target')} per month`,
        cadence: 'MONTHLY',
      });
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'biweekly_target',
        value: view.value['biweekly_target'],
        text: `${money('biweekly_target')} per paycheck`,
        cadence: 'BIWEEKLY',
      });
      semantic.push({
        role: 'GOAL',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: money('annual_goal'),
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'One goal, three ways to slice it',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / one goal three ways' });
      break;
    }
    case 'QUOTE': {
      // V6 truth pass: when the hero already displays the annual goal, a
      // second copy of the same number is filler — the mantra owns the canvas.
      // (The flag arrives from compiler scope: bodyFor cannot see the hero.)
      const [mainBox, factBox, ctxBox] = heroDisplaysGoal
        ? (() => {
            const [a, b] = strips(zone, [4, 1.2]);
            return [a, null, b];
          })()
        : strips(zone, [4, 1.2, 1.2]);
      build(
        {
          id: 'quote',
          kind: 'QUOTE',
          role: 'dominant',
          text: seededPick(seed + ':quote', [
            'Small transfers,\nfunded years.',
            'Payday decides\nthe December total.',
            'The bill is coming.\nSo is the money.',
          ]),
          typographyRole: 'display',
        },
        mainBox,
      );
      if (factBox) {
        build(
          {
            id: 'quoteFact',
            kind: 'NUMBER',
            role: 'proof',
            text: '{fact:annual_goal}',
            typographyRole: 'numeric',
            align: 'center',
          },
          factBox,
        );
      }
      semantic.push({
        role: 'GOAL',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: money('annual_goal'),
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'The number behind the line',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / the number behind the line' });
      break;
    }
    case 'WORKSHEET': {
      const [mainBox, ctxBox] = strips(zone, [4, 1.4]);
      build(
        {
          id: 'worksheet',
          kind: 'PAPER_REGION',
          role: 'dominant',
          variant: 'worksheet',
          bgRole: 'bg',
          items: [
            {
              label: 'YEARLY COST',
              value: money('annual_goal'),
              factRef: 'annual_goal',
              semanticRole: 'GOAL',
            },
            {
              label: 'PER PAYCHECK',
              value: money('biweekly_target'),
              factRef: 'biweekly_target',
              semanticRole: 'CONTRIBUTION',
              cadence: 'BIWEEKLY',
            },
            { label: 'TRANSFER DAY', value: 'every payday', semanticRole: 'CONTEXT' },
          ],
        },
        mainBox,
      );
      semantic.push({
        role: 'GOAL',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: money('annual_goal'),
      });
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'biweekly_target',
        value: view.value['biweekly_target'],
        text: `${money('biweekly_target')} per paycheck`,
        cadence: 'BIWEEKLY',
      });
      semantic.push({ role: 'CONTEXT', text: 'TRANSFER DAY / every payday' });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'Fill it once, automate the rest',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / fill it once automate the rest' });
      break;
    }
    case 'TIMELINE': {
      const marks = density === 'LOW' ? 3 : 4;
      const [mainBox, noteBox, ctxBox] = strips(zone, [4, 1.2, 1.2]);
      // Milestones use percentage labels — raw partial dollar amounts would
      // be non-canonical values and fail math QA.
      const items: PlanItem[] = [];
      for (let i = 1; i <= marks; i++) {
        const month = Math.round(((view.value['months_count'] ?? 12) * i) / marks);
        const pct = Math.round((100 * i) / marks);
        const isLast = i === marks;
        items.push({
          label: `MONTH ${month}`,
          value: isLast ? `{fact:annual_goal}` : `${pct}%`,
          factRef: isLast ? 'annual_goal' : undefined,
          semanticRole: isLast ? 'GOAL' : 'MILESTONE',
        });
        if (isLast)
          semantic.push({
            role: 'GOAL',
            factId: 'annual_goal',
            value: view.value['annual_goal'],
            text: `MONTH ${month} / ${money('annual_goal')}`,
          });
        else semantic.push({ role: 'MILESTONE', text: `MONTH ${month} / ${pct}%` });
      }
      build(
        { id: 'timeline', kind: 'TIMELINE', role: 'dominant', items, variant: 'horizontal' },
        mainBox,
      );
      build(
        {
          id: 'timelineNote',
          kind: 'TEXT',
          role: 'proof',
          text: '{fact:monthly_target} per month makes every milestone automatic',
          typographyRole: 'annotation',
        },
        noteBox,
      );
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'monthly_target',
        value: view.value['monthly_target'],
        text: `${money('monthly_target')} per month`,
        cadence: 'MONTHLY',
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'Milestones you can watch arrive',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / milestones you can watch arrive' });
      break;
    }
    case 'CHECKLIST': {
      const [mainBox, factBox, ctxBox] = strips(zone, [5, 1.4, 1.2]);
      const items = CHECKLIST_ITEMS.slice(0, density === 'LOW' ? 3 : 5);
      build(
        {
          id: 'checklist',
          kind: 'CHECKLIST',
          role: 'dominant',
          items: items.map((label) => ({ label, semanticRole: 'STEP' })),
        },
        mainBox,
      );
      semantic.push(...items.map((label) => ({ role: 'STEP', text: resolveCopy(label, view) })));
      build(
        {
          id: 'checklistFact',
          kind: 'NUMBER',
          role: 'proof',
          text: '{fact:biweekly_target} starts it',
          typographyRole: 'numeric',
        },
        factBox,
      );
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'biweekly_target',
        value: view.value['biweekly_target'],
        text: `${money('biweekly_target')} per paycheck`,
        cadence: 'BIWEEKLY',
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'Five lines between you and a funded year',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / five lines to a funded year' });
      break;
    }
    default: {
      // PROCESS
      const steps = PROCESS_STEPS.slice(0, density === 'LOW' ? 3 : 4);
      const [mainBox, ctxBox] = strips(zone, [5, 1.4]);
      build(
        {
          id: 'process',
          kind: 'STEP',
          role: 'dominant',
          items: steps.map((s) => ({ label: s.label, value: s.value, semanticRole: 'STEP' })),
          variant: seededPick(seed + ':flow', ['rail', 'stack', 'diagonal']),
        },
        mainBox,
      );
      semantic.push(
        ...steps.map((s) => ({ role: 'STEP', text: `${s.label} / ${resolveCopy(s.value, view)}` })),
      );
      semantic.push({
        role: 'CONTRIBUTION',
        factId: 'biweekly_target',
        value: view.value['biweekly_target'],
        text: `${money('biweekly_target')} per paycheck`,
        cadence: 'BIWEEKLY',
      });
      semantic.push({
        role: 'GOAL',
        factId: 'annual_goal',
        value: view.value['annual_goal'],
        text: money('annual_goal'),
      });
      build(
        {
          id: 'context',
          kind: 'TEXT',
          role: 'context',
          text: 'One routine from paycheck to funded goal',
          typographyRole: 'label',
        },
        ctxBox,
      );
      semantic.push({ role: 'CONTEXT', text: 'context / one routine paycheck to goal' });
      break;
    }
  }
  return { nodes, semantic };
}

// ---------------------------------------------------------------------------
// Compiler entry
// ---------------------------------------------------------------------------

export interface CompiledConcept {
  plan: DesignPlan;
  copy: { headline: string; cta: string; note?: string; support?: string };
  semantic: SemanticEntry[];
}

export function compileConceptToPlan(
  concept: ConceptPlan,
  facts: CreativeFactSheet,
  salt: string,
): CompiledConcept {
  const view = factView(facts);
  const seed = `${concept.conceptId}:${salt}:${concept.seedSalt ?? ''}`;
  const type = typeProfileFor(concept.typography);
  const hierarchy = hierarchyFor(concept.primaryHookKind ?? 'STATEMENT');
  const shape = modeShape(concept.communicationMode);
  const zones = zonesFor(concept.composition, concept.brandTreatment, concept.ctaTreatment, seed);
  // Support strip sits under the hook: body/dominant zones must start below
  // it or the first proof row collides with the support line.
  if (concept.supportTemplate) {
    const supportBottom = zones.headline.y + zones.headline.h + 0.07;
    const overlapsHorizontally = (zone: PlanBox) =>
      zone.x < zones.headline.x + zones.headline.w - 0.01 &&
      zone.x + zone.w > zones.headline.x + 0.01;
    for (const zoneKey of ['dominant', 'body'] as const) {
      const zone = zones[zoneKey];
      // Split layouts keep their side column top-aligned with the headline;
      // only zones under the support strip shift down.
      if (zone && zone.y < supportBottom && overlapsHorizontally(zone)) {
        const shift = supportBottom - zone.y;
        zones[zoneKey] = box(zone.x, supportBottom, zone.w, Math.max(0.08, zone.h - shift));
      }
    }
  }
  // Sparse-hero compositions (whitespace/premium/radial/oversized) keep their
  // dominant anchor: merging their body full-width would delete the hero.
  const heroComposition = [
    'WHITESPACE_LED',
    'CENTERED_POSTER',
    'RADIAL_EMPHASIS',
    'OVERSIZED_NUMBER',
  ].includes(concept.composition);
  const bulkyProof =
    !heroComposition &&
    ['COMPARISON', 'DECISION', 'PROCESS', 'TIMELINE', 'CHECKLIST'].includes(concept.topology) &&
    (zones.body?.h ?? 1) < 0.26;
  const nodes: DesignNode[] = [];

  // Chrome: brand
  if (zones.brand) {
    const brandWide = zones.brand.w >= 0.7;
    nodes.push({
      id: 'brand',
      kind: 'LABEL',
      role: 'brand',
      box: zones.brand,
      text: brandWide
        ? seededPick(seed + ':brand', [
            'BUDGETTRELLIS — FIELD NOTES',
            'BUDGETTRELLIS / MONEY MADE PRACTICAL',
            'BUDGETTRELLIS · SIMPLE SYSTEMS',
          ])
        : 'BUDGETTRELLIS',
      typographyRole: 'label',
      caseTransform: 'upper',
      tracking: type.labelTracking,
      fitMax: 30,
      fitMin: 26,
      align: concept.brandTreatment === 'MASTHEAD_CENTER' ? 'center' : 'left',
    });
  } else if (
    concept.brandTreatment === 'FOOTER_ONLY' ||
    concept.brandTreatment === 'SIDE_RAIL' ||
    concept.brandTreatment === 'CORNER_STAMP'
  ) {
    nodes.push({
      id: 'brand',
      kind: concept.brandTreatment === 'CORNER_STAMP' ? 'BADGE' : 'LABEL',
      role: 'brand',
      box:
        concept.brandTreatment === 'SIDE_RAIL'
          ? box(0.896, 0.06, 0.032, 0.58)
          : box(0.07, 0.922, 0.86, 0.026),
      text:
        concept.brandTreatment === 'SIDE_RAIL'
          ? 'BUDGETTRELLIS'
          : 'BudgetTrellis  /  budgettrellis.com',
      typographyRole: 'label',
      caseTransform: 'upper',
      tracking: type.labelTracking,
      fitMax: 26,
      fitMin: 26,
      variant: concept.brandTreatment === 'SIDE_RAIL' ? 'vertical' : undefined,
      border: concept.brandTreatment === 'CORNER_STAMP' ? 'thin' : undefined,
      align: concept.brandTreatment === 'CORNER_STAMP' ? 'center' : 'left',
    });
  }
  if (!['FOOTER_ONLY', 'SIDE_RAIL', 'CORNER_STAMP'].includes(concept.brandTreatment))
    nodes.push({
      id: 'footer',
      kind: 'LABEL',
      role: 'brand',
      box: box(0.07, 0.922, 0.86, 0.028),
      text: 'budgettrellis.com',
      typographyRole: 'label',
      fitMax: 26,
      fitMin: 26,
    });

  // PRIMARY HOOK — hierarchy contract: unmistakably dominant at feed size.
  nodes.push({
    id: 'headline',
    kind: 'TEXT',
    role: 'headline',
    box: zones.headline,
    text: concept.headlineTemplate,
    typographyRole: 'display',
    fitMax: Math.max(hierarchy.hook[0], type.headlineFit[0] * 0.7),
    fitMin: hierarchy.hook[1],
    lineHeight: type.headlineLH,
    align: ['CENTERED_POSTER', 'RADIAL_EMPHASIS'].includes(concept.composition) ? 'center' : 'left',
  });
  // SECONDARY SUPPORT — one line under the hook; the partial-reveal frame.
  if (concept.supportTemplate)
    nodes.push({
      id: 'support',
      kind: 'TEXT',
      role: 'context',
      box: box(
        zones.headline.x,
        zones.headline.y + zones.headline.h + 0.012,
        zones.headline.w,
        0.055,
      ),
      text: concept.supportTemplate,
      typographyRole: 'body',
      fitMax: hierarchy.support[0],
      fitMin: hierarchy.support[1],
    });

  // Dominant hero number (typographic focal point) — only when the body has
  // its own zone; when the composition folds body INTO the dominant zone the
  // body's main primitive is the dominant element instead. LEDGER/CALENDAR
  // skip the hero: their TOTAL row is the focal number, and their many rows
  // need the full dominant+body span to stay readable.
  // EQUATION joins the wide-body family: its hero would only duplicate the
  // equation's own operand — the equation IS the focal object.
  const ledgerStyle = ['LEDGER', 'CALENDAR', 'EQUATION'].includes(concept.topology);
  const dominantRef = concept.factBindings.find((b) => b.role === 'DOMINANT')?.ref ?? 'annual_goal';
  if (zones.dominant && zones.body && !ledgerStyle && !bulkyProof)
    nodes.push({
      id: 'heroNumber',
      kind: 'NUMBER',
      role: 'dominant',
      box: zones.dominant,
      text: `{fact:${dominantRef}}`,
      typographyRole: 'numeric',
      fitMax: Math.max(hierarchy.hero[0], 132),
      fitMin: hierarchy.hero[1],
      align: ['CENTERED_POSTER', 'RADIAL_EMPHASIS'].includes(concept.composition)
        ? 'center'
        : seededPick(seed + ':heroAlign', ['left', 'right'] as const),
      variant: 'giant-kpi',
    });

  // Body fills its own zone (or the dominant zone when the composition has none)
  // Ledger/calendar body — and any bulky proof topology whose zone is too
  // small for its material — uses the WIDEST available span, starting below
  // the headline (+support strip), ending at the CTA.
  const supportClearance = 0.075;
  const bodyTop = Math.max(
    (zones.dominant ?? zones.body)!.y,
    zones.headline.y + zones.headline.h + (concept.supportTemplate ? supportClearance : 0.012),
  );
  const wideZone = [zones.body, zones.dominant].filter(Boolean).sort((a, b) => b!.w - a!.w)[0]!;
  const bodyZone =
    ledgerStyle || bulkyProof
      ? box(0.07, bodyTop, 0.86, zones.cta.y - 0.03 - bodyTop)
      : (zones.body ?? zones.dominant!);
  void wideZone;
  const heroWillShowGoal = Boolean(
    zones.dominant &&
    zones.body &&
    !ledgerStyle &&
    !bulkyProof &&
    concept.factBindings.find((b) => b.role === 'DOMINANT')?.ref === 'annual_goal',
  );
  const body = bodyFor(
    concept,
    view,
    bodyZone,
    seed,
    hierarchy,
    shape.proofUnits,
    heroWillShowGoal,
  );
  nodes.push(...body.nodes);

  // V5 information model: a click-intent pin must leave an honest reason to
  // open the article. The closing flavor strip is the weakest canvas on the
  // design — spend it on the destination promise (derived from the
  // destination-validated CTA vocabulary; no invented facts, no digits).
  // Quote mantras whose duplicate fact strip was suppressed get the exact
  // weekly restatement — one more useful fact, no invention.
  const referenceMaterial =
    ['LEDGER', 'CALENDAR', 'CHECKLIST'].includes(concept.topology) ||
    (concept.topology === 'QUOTE' && heroWillShowGoal) ||
    (concept.topology === 'CALENDAR' && shape.partial);
  if (shape.partial && !referenceMaterial) {
    const nextPageCopy: Record<string, string> = {
      FULL_BREAKDOWN: 'The full month-by-month breakdown is on the page',
      MONTHLY_PLAN: 'The full month-by-month plan is on the page',
      YEAR_MAP: 'The printable year map is on the page',
      HOW_IT_WORKS: 'The full walkthrough of how this works is on the page',
      THE_REASONING: 'The reasoning behind the number is on the page',
      COMPARE_OPTIONS: 'Help choosing the rhythm that fits your paydays is on the page',
      BOTH_RHYTHMS: 'Both rhythms, compared line by line, on the page',
      USE_CALCULATOR: 'A calculator to run your own numbers is on the page',
      FULL_CHECKLIST: 'The complete checklist is on the page',
      THE_CHALLENGE: 'The full challenge, month by month, is on the page',
      BUILD_PLAN: 'The step-by-step build plan is on the page',
      SET_MILESTONES: 'The milestone-by-milestone plan is on the page',
      THE_CHECKPOINTS: 'Every checkpoint for the year is on the page',
      SAVE_REFERENCE: 'The full reference sheet is on the page',
    };
    const nextPage =
      (concept.ctaType ? nextPageCopy[concept.ctaType] : undefined) ??
      'The complete plan is on the page';
    const contextNode = nodes.find((n) => n.id === 'context');
    if (contextNode) {
      contextNode.text = nextPage;
      body.semantic.push({ role: 'NEXT_STEP', text: nextPage });
    }
  } else {
    // Save-intent pins are the artifact: the closing strip restates the
    // cadence in weekly terms — one more exact, useful fact per canvas.
    const contextNode = nodes.find((n) => n.id === 'context');
    if (contextNode) contextNode.text = 'That comes to {fact:weekly_target} a week';
  }

  // CTA. Destination honesty: a pin that already renders its RESULT (the
  // equation topologies) cannot promise "the answer" — promise the mechanism.
  const ctaTemplate =
    concept.topology === 'EQUATION' && concept.ctaType === 'THE_ANSWER'
      ? 'See how it works'
      : concept.ctaTemplate;
  nodes.push({
    id: 'cta',
    kind:
      concept.ctaTreatment === 'TEXT_LINE' || concept.ctaTreatment === 'ARROW_LED' ? 'TEXT' : 'CTA',
    role: 'cta',
    box: zones.cta,
    text: ctaTemplate,
    typographyRole:
      concept.ctaTreatment === 'TEXT_LINE' || concept.ctaTreatment === 'ARROW_LED'
        ? 'annotation'
        : 'label',
    caseTransform: 'upper',
    tracking:
      concept.ctaTreatment === 'TEXT_LINE' || concept.ctaTreatment === 'ARROW_LED'
        ? 0.04
        : type.labelTracking,
    fitMax: 34,
    fitMin: 26,
    align: concept.ctaTreatment === 'PILL_BOTTOM' ? 'center' : 'left',
    variant: concept.ctaTreatment,
  });

  if (concept.supportTemplate) semanticFromSupport(concept.supportTemplate, view, body.semantic);

  // Note (supporting line above CTA)
  if (concept.noteTemplate)
    nodes.push({
      id: 'note',
      kind: 'TEXT',
      role: 'proof',
      box: box(zones.cta.x, zones.cta.y - 0.062, 0.86, 0.05),
      text: concept.noteTemplate,
      typographyRole: 'body',
      fitMax: 32,
      fitMin: 26,
    });

  nodes.push(...textureDecor(concept.texture, seed));

  const design: DesignPlan = {
    version: DESIGN_PLAN_VERSION,
    conceptId: concept.conceptId,
    territory: concept.territory,
    composition: concept.composition,
    typography: concept.typography,
    texture: concept.texture,
    brandTreatment: concept.brandTreatment,
    ctaTreatment: concept.ctaTreatment,
    canvas: { width: 1000, height: 1500, margin: 70 },
    nodes,
  };
  // Content-fits capacity: estimated rendered height of each item-bearing
  // node must fit its box. Impossible concept/composition pairings (e.g. a
  // 13-row ledger inside a small body strip) fail HERE, at plan time —
  // capacity rejection, never a cramped or colliding render.
  const gridUnit =
    concept.densityClass === 'LOW' ? 100 : concept.densityClass === 'HIGH' ? 180 : 150;
  const ROW_UNIT: Record<string, number> = {
    TABLE: 34,
    CALENDAR: 44,
    CHECKLIST: 36,
    STEP: 58,
    TIMELINE: 46,
    GRID: gridUnit,
    CARD: 150,
  };
  for (const node of nodes)
    if (node.items?.length) {
      const unit = ROW_UNIT[node.kind] ?? 40;
      let needed = node.items.length * unit;
      // CHECKLIST items wrap in narrow columns: estimate wrapped lines at the
      // 26px floor and budget real row heights, or the pairing fails here.
      if (node.kind === 'CHECKLIST') {
        const textW = Math.max(120, node.box.w * 1000 - 48);
        const linesFor = (label: string) =>
          Math.max(1, Math.ceil((label.length * 0.72 * 36) / textW));
        needed = node.items.reduce(
          (sum, item) => sum + Math.max(34, linesFor(item.label ?? '') * 36 * 1.35),
          0,
        );
      }
      const available = node.box.h * 1500;
      // The strip layout reserves ~25-45% of the body zone for the support
      // note/context lines, so the unit estimate compares against the strip
      // box with that headroom.
      if (needed > available * 1.45)
        throw new Error(
          `CAPACITY: ${node.kind} needs ~${needed}px but its ${concept.composition} zone provides ${Math.round(available)}px — this concept/composition pairing is not plannable`,
        );
    }
  return {
    plan: parseDesignPlan(design), // fail closed on our own output
    copy: {
      headline: resolveCopy(concept.headlineTemplate, view),
      cta: resolveCopy(concept.ctaTemplate, view),
      note: concept.noteTemplate ? resolveCopy(concept.noteTemplate, view) : undefined,
      support: concept.supportTemplate ? resolveCopy(concept.supportTemplate, view) : undefined,
    },
    semantic: body.semantic,
  };
}

function textureDecor(texture: string, seed: string): DesignNode[] {
  switch (texture) {
    case 'PAPER_RULED':
      return [
        {
          id: 'paper',
          kind: 'PAPER_REGION',
          role: 'decor',
          box: box(0.045, 0.03, 0.91, 0.94),
          z: -2,
          variant: 'ruled',
          bgRole: 'bgAlt',
        },
      ];
    case 'RECEIPT_JAGGED':
      return [
        {
          id: 'receipt',
          kind: 'RECEIPT_REGION',
          role: 'decor',
          box: box(0.08, 0.035, 0.84, 0.93),
          z: -2,
          variant: seededPick(seed + ':r', ['plain', 'shadowed']),
          bgRole: 'bg',
        },
      ];
    case 'SPREADSHEET_GRID':
      return [
        {
          id: 'sheet',
          kind: 'SPREADSHEET_REGION',
          role: 'decor',
          box: box(0.04, 0.06, 0.92, 0.9),
          z: -2,
          variant: 'grid',
          bgRole: 'bgAlt',
        },
      ];
    case 'COLLAGE_TAPED':
      return [
        {
          id: 'collage',
          kind: 'COLLAGE_REGION',
          role: 'decor',
          box: box(0.03, 0.02, 0.94, 0.96),
          z: -2,
          variant: seededPick(seed + ':c', ['two-tape', 'four-tape']),
        },
      ];
    case 'STICKY_NOTES':
      return [
        {
          id: 'stickyA',
          kind: 'STICKY_NOTE',
          role: 'decor',
          box: box(0.66, 0.06, 0.24, 0.13),
          z: -1,
          rotate: seededPick(seed + ':s1', [2, -2, 3]),
          bgRole: 'accentSoft',
        },
        {
          id: 'stickyB',
          kind: 'STICKY_NOTE',
          role: 'decor',
          box: box(0.08, 0.76, 0.19, 0.11),
          z: -1,
          rotate: seededPick(seed + ':s2', [-3, 2]),
          bgRole: 'accentSoft',
        },
      ];
    case 'PRINT_POSTER':
      return [
        {
          id: 'ruleTop',
          kind: 'RULE',
          role: 'decor',
          box: box(0.07, 0.104, 0.86, 0.006),
          z: 1,
          bgRole: 'accent',
        },
        {
          id: 'ruleBottom',
          kind: 'RULE',
          role: 'decor',
          box: box(0.07, 0.898, 0.86, 0.006),
          z: 1,
          bgRole: 'accent',
        },
      ];
    case 'MINIMAL_PAPER':
      return [
        {
          id: 'paper',
          kind: 'PAPER_REGION',
          role: 'decor',
          box: box(0.06, 0.04, 0.88, 0.92),
          z: -2,
          variant: 'plain',
          bgRole: 'bgAlt',
        },
      ];
    case 'DOT_MATRIX':
      return [
        {
          id: 'dots',
          kind: 'PANEL',
          role: 'decor',
          box: box(0, 0, 1, 1),
          z: -3,
          variant: 'dot-matrix',
        },
      ];
    default:
      return [];
  }
}

/** The support line is the rendered CONTEXT anchor for partial modes. */
function semanticFromSupport(template: string, view: FactView, semantic: SemanticEntry[]): void {
  const resolved = resolveCopy(template, view);
  const facts = [...template.matchAll(/\{fact:([a-z_]+)\}/g)].map((m) => m[1]!);
  let bound = false;
  for (const ref of facts) {
    if (view.value[ref] !== undefined) {
      semantic.push({
        role: 'CONTEXT',
        factId: ref,
        value: view.value[ref],
        text: `support / ${resolved}`,
      });
      bound = true;
    }
  }
  if (!bound) semantic.push({ role: 'CONTEXT', text: `support / ${resolved}` });
}
