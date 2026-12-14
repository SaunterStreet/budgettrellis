/**
 * Debt geometries — MACHINE_VALID / AGENT_RECOMMENDED candidates (Phase 17).
 *
 * These are NOT operator-certified production recipes. They ride the same
 * universal grammar principles (regions, capacity, deterministic facts,
 * semantic manifests) and must pass offline Chromium + STRUCT/VIS + the debt
 * Math Guard, but operator certification remains a separate human boundary.
 *
 * Six honest information topologies for DEBT_PAYOFF:
 *  1. DEBT_PRIORITY_STACK  — which order (avalanche/snowball, code-computed)
 *  2. PAYMENT_SPLIT        — minimum + extra = total (true equation)
 *  3. PAYOFF_ROADMAP       — illustrative payoff milestones (plan, not progress)
 *  4. APR_REFERENCE        — reference card: balances/APRs/minimums
 *  5. STRATEGY_CHOICE      — decision: avalanche vs snowball structure semantics
 *  6. PAYOFF_SETUP         — process: list → order → route the extra
 */
import { remainingBalanceAt } from '@budgettrellis/finance';
import { esc } from '../tokens';
import type { DebtFactSheet } from './debt-facts';
import { debtPriorityRows } from './debt-facts';

const W = 1000;
const H = 1500;
const INK = '#1d2a22';
const SOFT = '#5c6f63';
const GREEN = '#2f5d50';
const GREEN_DEEP = '#22453b';
const CREAM = '#f5f1e8';
const CREAM_DEEP = '#ece5d6';
const BRICK = '#a4442f';
const BRICK_DEEP = '#7e3322';
const LINE = '#d8d0be';

const money = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`;
const money2 = (cents: number) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const apr = (bps: number) => `${(bps / 100).toFixed(2)}% APR`;

export type DebtRecipeId =
  | 'debt.priority-stack'
  | 'debt.payment-split'
  | 'debt.payoff-roadmap'
  | 'debt.apr-reference'
  | 'debt.strategy-choice'
  | 'debt.payoff-setup';

export type DebtPromiseKind =
  'PRIORITY' | 'EQUATION' | 'PROGRESS' | 'REFERENCE' | 'DECISION' | 'PROCESS';

export interface DebtSemanticContract {
  recipe: DebtRecipeId;
  kind: DebtPromiseKind;
  promiseKinds: string[]; // compatible universal promise kinds
  requiredFacts: string[];
  optionalFacts: string[];
  summary: string;
  /** Requires a deterministic PAYOFF plan (fails closed on NEGATIVE_AMORTIZATION). */
  requiresPayoffPlan: boolean;
  maxDebts: number;
}

export const DEBT_SEMANTIC_CONTRACTS: Record<DebtRecipeId, DebtSemanticContract> = {
  'debt.priority-stack': {
    recipe: 'debt.priority-stack',
    kind: 'PRIORITY',
    promiseKinds: ['REFERENCE', 'DECISION'],
    requiredFacts: ['debt_total_balance'],
    optionalFacts: ['debt_extra_payment'],
    summary:
      'Code-computed payoff priority order (avalanche or snowball, never AI-chosen); ranks are deterministic.',
    requiresPayoffPlan: false,
    maxDebts: 4,
  },
  'debt.payment-split': {
    recipe: 'debt.payment-split',
    kind: 'EQUATION',
    promiseKinds: ['EQUATION', 'REFERENCE'],
    requiredFacts: ['debt_total_minimum', 'debt_extra_payment', 'debt_total_payment'],
    optionalFacts: [],
    summary:
      'True arithmetic: minimums + planned extra = total monthly payment. Never simple division amortization.',
    requiresPayoffPlan: false,
    maxDebts: 6,
  },
  'debt.payoff-roadmap': {
    recipe: 'debt.payoff-roadmap',
    kind: 'PROGRESS',
    promiseKinds: ['PROGRESS'],
    requiredFacts: ['debt_payoff_months', 'debt_total_balance'],
    optionalFacts: ['debt_total_interest'],
    summary:
      'ILLUSTRATIVE payoff roadmap from the deterministic plan; never claims actual user progress.',
    requiresPayoffPlan: true,
    maxDebts: 6,
  },
  'debt.apr-reference': {
    recipe: 'debt.apr-reference',
    kind: 'REFERENCE',
    promiseKinds: ['REFERENCE'],
    requiredFacts: ['debt_total_balance'],
    optionalFacts: ['debt_apr_bps', 'debt_minimum'],
    summary: 'Save-worthy reference of balances, APRs and minimums with full units.',
    requiresPayoffPlan: false,
    maxDebts: 3,
  },
  'debt.strategy-choice': {
    recipe: 'debt.strategy-choice',
    kind: 'DECISION',
    promiseKinds: ['DECISION', 'COMPARISON'],
    requiredFacts: ['debt_extra_payment'],
    optionalFacts: [],
    summary:
      'Compares priority STRUCTURE (highest APR first vs smallest balance first); no invented outcome claims.',
    requiresPayoffPlan: false,
    maxDebts: 6,
  },
  'debt.payoff-setup': {
    recipe: 'debt.payoff-setup',
    kind: 'PROCESS',
    promiseKinds: ['PROCESS'],
    requiredFacts: ['debt_extra_payment'],
    optionalFacts: ['debt_total_balance'],
    summary:
      'Three honest setup steps grounded in fixture data: list debts, compute order, route the extra payment.',
    requiresPayoffPlan: false,
    maxDebts: 6,
  },
};

export interface DebtManifestNode {
  role: string;
  text: string;
  factId?: string;
  value?: number;
  provenance?: 'CANONICAL' | 'DERIVED';
}

export interface DebtRender {
  recipe: DebtRecipeId;
  html: string;
  texts: string[];
  manifest: DebtManifestNode[];
  /** Deterministic derived cents the recipe computed via the finance layer
   * (exact amortization milestones). The debt Math Guard whitelists exactly
   * these values — nothing else. */
  derivedAmountCents: number[];
}

// ---------------------------------------------------------------------------
// Shared drawing primitives (brand shell: cream + green, like savings goldens)
// ---------------------------------------------------------------------------

const shell = (
  body: string,
  kicker: string,
): string => `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{font-family:'Helvetica Neue',Arial,sans-serif;background:${CREAM};color:${INK};position:relative}
</style></head><body>
<div style="position:absolute;left:70px;top:74px;font-size:22px;font-weight:800;letter-spacing:.24em;color:${GREEN}">${esc(kicker)}</div>
${body}
</body></html>`;

const headlineBlock = (lines: string[], top: number, size = 66, max = 3): string =>
  `<div data-qa="headline" style="position:absolute;left:70px;top:${top}px;width:${W - 140}px">
${lines
  .slice(0, max)
  .map(
    (l) =>
      `<div style="font-size:${size}px;line-height:1.08;font-weight:800;color:${INK}">${esc(l)}</div>`,
  )
  .join('')}
</div>`;

const ctaBlock = (text: string): string =>
  `<div style="position:absolute;left:70px;bottom:70px"><span data-qa="cta" style="display:inline-block;background:${GREEN};color:${CREAM};font-weight:800;font-size:26px;letter-spacing:.12em;padding:20px 40px;border-radius:999px;text-transform:uppercase">${esc(text)}</span></div>
<div data-qa="body" style="position:absolute;right:70px;bottom:78px;font-size:20px;color:${SOFT}">BudgetTrellis</div>`;

// ---------------------------------------------------------------------------
// 1. DEBT_PRIORITY_STACK — which order
// ---------------------------------------------------------------------------

function priorityStack(sheet: DebtFactSheet): DebtRender {
  const rows = debtPriorityRows(sheet).slice(0, 4);
  const strategyName = sheet.strategy === 'AVALANCHE' ? 'Avalanche order' : 'Snowball order';
  const criterion = sheet.strategy === 'AVALANCHE' ? 'highest APR first' : 'smallest balance first';
  const single = rows.length === 1;
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];
  const headline =
    rows.length > 1 ? ['Which debt', 'do you pay first?'] : ['One debt.', 'One order.'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(headlineBlock(headline, 130, 68));

  // Rows scale to the debt count so one or two debts still fill the canvas
  // instead of leaving a sparse middle.
  const rowsTop = 400;
  const rowH = single ? 300 : rows.length === 2 ? 250 : 170;
  rows.forEach((row, i) => {
    const y = rowsTop + i * rowH;
    const big = single;
    texts.push(row.label, apr(row.aprBps), money(row.balanceCents));
    manifest.push({
      role: 'LEDGER_ROW',
      text: row.label,
      factId: sheet.debts.length === 1 ? 'debt_balance' : undefined,
      value: row.balanceCents,
      provenance: 'CANONICAL',
    });
    body.push(`<div style="position:absolute;left:70px;top:${y}px;width:${W - 140}px;height:${rowH - 24}px;background:#fff;border:${big ? 5 : 3}px solid ${i === 0 ? GREEN : LINE};border-radius:24px;display:flex;align-items:center;gap:30px;padding:0 40px">
      <div style="min-width:${big ? 96 : 64}px;height:${big ? 96 : 64}px;border-radius:50%;background:${i === 0 ? GREEN : CREAM_DEEP};color:${i === 0 ? CREAM : INK};display:flex;align-items:center;justify-content:center;font-size:${big ? 44 : 32}px;font-weight:800">${row.rank}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:${big ? 42 : 34}px;font-weight:800;white-space:nowrap;overflow:hidden">${esc(row.label)}</div>
        <div style="font-size:${big ? 30 : 26}px;color:${SOFT};margin-top:6px">${esc(apr(row.aprBps))} · balance ${money(row.balanceCents)}</div>
      </div>
      ${i === 0 ? `<div style="font-size:20px;font-weight:800;color:${GREEN};letter-spacing:.08em">PAY THIS FIRST</div>` : ''}
    </div>`);
  });

  const note = `${strategyName}: ${criterion}. Computed from your listed debts.`;
  texts.push(note);
  manifest.push({ role: 'CONTEXT', text: note });
  const noteY = rowsTop + rows.length * rowH + 26;
  body.push(
    `<div style="position:absolute;left:70px;top:${noteY}px;width:${W - 140}px;font-size:26px;color:${SOFT};line-height:1.4">${esc(note)}</div>`,
  );

  if (single) {
    // Mechanism statement — describes the deterministic engine, no new numbers.
    const cascade =
      'No ordering puzzle with one debt: every dollar above the minimum lands here, and the payoff date is exact arithmetic.';
    texts.push(cascade);
    manifest.push({ role: 'CONTEXT', text: cascade });
    body.push(
      `<div style="position:absolute;left:70px;top:${noteY + 100}px;width:${W - 140}px;background:${CREAM};border-radius:20px;padding:26px 34px;font-size:27px;color:${GREEN_DEEP};line-height:1.45">${esc(cascade)}</div>`,
    );
  }

  const total = sheet.debts.reduce((s, d) => s + d.balanceCents, 0);
  const totalMin = sheet.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  texts.push(money(total), money2(totalMin));
  manifest.push({
    role: 'TOTAL',
    text: `${money(total)} total, ${money2(totalMin)} minimums`,
    factId: 'debt_total_balance',
    value: total,
    provenance: 'DERIVED',
  });
  body.push(`<div style="position:absolute;left:70px;top:1120px;width:${W - 140}px;height:104px;background:${GREEN_DEEP};border-radius:22px;display:flex;align-items:center;justify-content:space-between;padding:0 44px">
    <div style="font-size:22px;font-weight:800;letter-spacing:.14em;color:${CREAM_DEEP}">TOTAL LISTED DEBT</div>
    <div data-qa="financial-value" style="font-size:44px;font-weight:800;color:${CREAM}">${money(total)} <span style="font-size:22px;font-weight:600;color:${CREAM_DEEP}">· min ${money2(totalMin)}/mo</span></div>
  </div>`);

  const cta = 'See the payoff order';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(ctaBlock(cta));
  return {
    recipe: 'debt.priority-stack',
    html: shell(body.join('\n'), 'DEBT PAYOFF · PRIORITY'),
    texts,
    manifest,
    derivedAmountCents: [],
  };
}

// ---------------------------------------------------------------------------
// 2. PAYMENT_SPLIT — minimum + extra = total (true equation)
// ---------------------------------------------------------------------------

function paymentSplit(sheet: DebtFactSheet): DebtRender {
  const min = sheet.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  const extra = sheet.extraPaymentCents;
  const total = min + extra;
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];

  const headline = ['Where your', 'payment goes'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(headlineBlock(headline, 140, 72));

  const support = 'Two parts make one monthly payment — this is the arithmetic the plan runs on.';
  texts.push(support);
  manifest.push({ role: 'CONTEXT', text: support });
  body.push(
    `<div style="position:absolute;left:70px;top:352px;width:${W - 140}px;font-size:28px;color:${SOFT};line-height:1.4">${esc(support)}</div>`,
  );

  const midY = 470;
  const boxW = 280;
  const boxH = 270;
  const boxes = [
    { label: 'MINIMUMS', value: min, factId: 'debt_total_minimum', color: SOFT },
    { label: 'EXTRA', value: extra, factId: 'debt_extra_payment', color: BRICK },
  ];
  boxes.forEach((b, i) => {
    texts.push(money2(b.value));
    manifest.push({
      role: 'OPERAND',
      text: money2(b.value),
      factId: b.factId,
      value: b.value,
      provenance: b.factId === 'debt_extra_payment' ? 'CANONICAL' : 'DERIVED',
    });
    body.push(`<div style="position:absolute;left:${100 + i * (boxW + 120)}px;top:${midY}px;width:${boxW}px;height:${boxH}px;background:#fff;border:3px solid ${LINE};border-radius:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px">
      <div style="font-size:22px;font-weight:800;letter-spacing:.14em;color:${b.color}">${b.label}</div>
      <div style="font-size:56px;font-weight:800;color:${INK}">${money2(b.value)}</div>
      <div style="font-size:20px;color:${SOFT}">every month</div>
    </div>`);
    if (i === 0)
      body.push(
        `<div style="position:absolute;left:${100 + boxW + 30}px;top:${midY + boxH / 2 - 34}px;font-size:60px;font-weight:300;color:${SOFT}">+</div>`,
      );
  });

  texts.push(money2(total));
  manifest.push({
    role: 'RESULT',
    text: money2(total),
    factId: 'debt_total_payment',
    value: total,
    provenance: 'DERIVED',
  });
  body.push(`<div style="position:absolute;left:100px;top:${midY + boxH + 80}px;width:${W - 200}px;background:${GREEN};border-radius:24px;padding:38px 48px;display:flex;align-items:center;justify-content:space-between">
    <div style="font-size:24px;font-weight:800;letter-spacing:.14em;color:${CREAM}">TOTAL MONTHLY</div>
    <div data-qa="financial-value" style="font-size:64px;font-weight:800;color:${CREAM}">${money2(total)}</div>
  </div>`);

  const route =
    'Where the extra lands: the top-priority debt until it closes — then the same amount cascades to the next one.';
  texts.push(route);
  manifest.push({ role: 'CONTEXT', text: route });
  body.push(
    `<div style="position:absolute;left:70px;top:${midY + boxH + 340}px;width:${W - 140}px;background:${CREAM};border-radius:20px;padding:32px 38px;font-size:28px;color:${GREEN_DEEP};line-height:1.5">${esc(route)}</div>`,
  );

  const cta = 'See the payment plan';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(ctaBlock(cta));
  return {
    recipe: 'debt.payment-split',
    html: shell(body.join('\n'), 'DEBT PAYOFF · PAYMENT'),
    texts,
    manifest,
    derivedAmountCents: [],
  };
}

// ---------------------------------------------------------------------------
// 3. PAYOFF_ROADMAP — illustrative milestones from the plan
// ---------------------------------------------------------------------------

function payoffRoadmap(sheet: DebtFactSheet): DebtRender {
  const plan = sheet.plan;
  if (plan.status !== 'PAYOFF')
    throw new Error('DEBT_CAPACITY_FAIL: roadmap requires a deterministic PAYOFF plan');
  const months = plan.payoffMonths!;
  const quarter = Math.ceil(months / 4);
  const planInput = {
    debts: sheet.debts,
    extraPaymentCents: sheet.extraPaymentCents,
    strategy: sheet.strategy,
  };
  const total = sheet.debts.reduce((s, d) => s + d.balanceCents, 0);
  const derivedAmounts: number[] = [];
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];

  const headline = ['The road to', 'a zero balance'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(headlineBlock(headline, 120, 66));

  // EXACT amortization remainders from the finance layer — never a linear
  // approximation (Phase 38: no fake precision).
  const milestones = [1, 2, 3, 4].map((q) => {
    const month = Math.min(months, quarter * q);
    const exact = month >= months ? 0 : remainingBalanceAt(planInput, month);
    if (exact == null) throw new Error('DEBT_CAPACITY_FAIL: roadmap milestone simulation failed');
    const remaining = month >= months ? 0 : Math.round(exact / 100) * 100; // displayed whole-dollar
    if (remaining > 0 && remaining !== exact) derivedAmounts.push(remaining, exact);
    else derivedAmounts.push(remaining);
    return { q, month, remaining };
  });

  // Descending balance staircase: four columns whose HEIGHTS follow the
  // exact remaining balances, ending at a zero column. Fills the middle of
  // the canvas and is materially distinct from the ranked-rows stack.
  const baseY = 1150;
  const chartTop = 480;
  const colW = 170;
  const gap = 40;
  const startX = (W - (colW * 4 + gap * 3)) / 2;
  const maxRemaining = Math.max(...milestones.map((m) => m.remaining), 1);
  milestones.forEach((ms, i) => {
    const x = startX + i * (colW + gap);
    const h =
      ms.remaining === 0
        ? 40
        : Math.max(
            120,
            Math.round((chartTop + (baseY - chartTop) - chartTop) * (ms.remaining / maxRemaining)),
          );
    const y = baseY - h;
    const isFinal = ms.q === 4;
    const label = isFinal ? 'DEBT-FREE' : `MONTH ${ms.month}`;
    const value = isFinal ? '$0' : money(ms.remaining);
    texts.push(label, value);
    manifest.push({
      role: 'MILESTONE',
      text: `${label}: ${value} remaining`,
      factId: isFinal ? 'debt_payoff_months' : undefined,
      value: isFinal ? months : ms.remaining,
      provenance: 'DERIVED',
    });
    body.push(`<div data-qa="card" style="position:absolute;left:${x}px;top:${y}px;width:${colW}px;height:${h}px;background:${isFinal ? GREEN : '#fff'};border:4px solid ${isFinal ? GREEN_DEEP : LINE};border-radius:20px 20px 10px 10px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:18px;${isFinal ? '' : 'box-shadow:0 3px 0 ' + CREAM_DEEP}">
      <div style="font-size:44px;font-weight:800;color:${isFinal ? CREAM : GREEN_DEEP}">${esc(value)}</div>
    </div>
    <div style="position:absolute;left:${x - 20}px;top:${baseY + 16}px;width:${colW + 40}px;text-align:center">
      <div style="font-size:22px;font-weight:800;letter-spacing:.06em;color:${isFinal ? GREEN : SOFT}">${esc(label)}</div>
      ${isFinal ? '<div style="font-size:20px;color:${GREEN}">nothing left</div>' : '<div style="font-size:20px;color:${SOFT}">still owed</div>'}
    </div>`);
  });
  // Baseline rail.
  body.push(
    `<div style="position:absolute;left:${startX - 30}px;top:${baseY}px;width:${W - 2 * (startX - 30)}px;height:6px;background:${GREEN_DEEP};border-radius:3px"></div>`,
  );
  // Start label on the left of the staircase.
  texts.push(money(total));
  manifest.push({
    role: 'TOTAL',
    text: money(total),
    factId: 'debt_total_balance',
    value: total,
    provenance: 'DERIVED',
  });
  body.push(
    `<div data-qa="financial-value" style="position:absolute;left:70px;top:400px;font-size:30px;font-weight:800;color:${SOFT}">Start: ${money(total)}</div>`,
  );

  const note = `Plan: ${money(total)} paid off over ${months} months with the minimums plus the extra payment. Illustrative roadmap, not a prediction.`;
  texts.push(note, String(months));
  manifest.push({
    role: 'CONTEXT',
    text: note,
    factId: 'debt_payoff_months',
    value: months,
    provenance: 'DERIVED',
  });
  body.push(
    `<div data-qa="body" style="position:absolute;left:70px;bottom:190px;width:${W - 140}px;font-size:24px;color:${SOFT};line-height:1.4">${esc(note)}</div>`,
  );

  const cta = 'See the full roadmap';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(ctaBlock(cta));
  return {
    recipe: 'debt.payoff-roadmap',
    html: shell(body.join('\n'), 'DEBT PAYOFF · ROADMAP'),
    texts,
    manifest,
    derivedAmountCents: derivedAmounts,
  };
}

// ---------------------------------------------------------------------------
// 4. APR_REFERENCE — balances/APRs/minimums reference
// ---------------------------------------------------------------------------

function aprReference(sheet: DebtFactSheet): DebtRender {
  const debts = sheet.debts.slice(0, 3);
  const total = sheet.debts.reduce((s, d) => s + d.balanceCents, 0);
  const totalMin = sheet.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];

  const headline = ['Your debts,', 'on one card'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(headlineBlock(headline, 130, 72));

  // Dense reference ledger: header band, aligned columns, zebra rows, total
  // footer row. A save-worthy lookup table — deliberately not ranked and not
  // a plan, so it cannot read as the priority stack.
  // Row height scales to the debt count: a one-debt ledger becomes a tall
  // hero row instead of a thin strip over dead space.
  const tableTop = 400;
  const headerH = 66;
  const rowH = debts.length === 1 ? 360 : debts.length === 2 ? 280 : 168;
  const cellFont = debts.length === 1 ? 38 : debts.length === 2 ? 34 : 30;
  const labelFont = debts.length === 1 ? 40 : 34;
  const col = {
    label: 100,
    balLeft: 370,
    balW: 170,
    aprLeft: 600,
    aprW: 130,
    minLeft: 790,
    minW: 130,
  };
  const tableW = W - 140;
  const cell = (left: number, width: number, y: number, html: string, align = 'right') =>
    `<div style="position:absolute;left:${left}px;top:${y}px;width:${width}px;text-align:${align}">${html}</div>`;
  const headerY = tableTop + 20;
  body.push(
    `<div style="position:absolute;left:70px;top:${tableTop}px;width:${tableW}px;height:${headerH}px;background:${GREEN_DEEP};border-radius:18px 18px 0 0"></div>`,
  );
  body.push(
    cell(
      col.label,
      220,
      headerY,
      `<span style="font-size:21px;font-weight:800;letter-spacing:.14em;color:${CREAM}">DEBT</span>`,
      'left',
    ),
  );
  body.push(
    cell(
      col.balLeft,
      col.balW,
      headerY,
      `<span style="font-size:21px;font-weight:800;letter-spacing:.14em;color:${CREAM}">BALANCE</span>`,
    ),
  );
  body.push(
    cell(
      col.aprLeft,
      col.aprW,
      headerY,
      `<span style="font-size:21px;font-weight:800;letter-spacing:.14em;color:${CREAM}">APR</span>`,
    ),
  );
  body.push(
    cell(
      col.minLeft,
      col.minW,
      headerY,
      `<span style="font-size:21px;font-weight:800;letter-spacing:.14em;color:${CREAM}">MINIMUM</span>`,
    ),
  );

  debts.forEach((d, i) => {
    const y = tableTop + headerH + i * rowH;
    const labelY = y + 34;
    texts.push(d.label, apr(d.aprBps), money2(d.balanceCents), money2(d.minPaymentCents));
    manifest.push({
      role: 'LEDGER_ROW',
      text: `${d.label}: ${money2(d.balanceCents)} at ${apr(d.aprBps)}, min ${money2(d.minPaymentCents)}`,
      value: d.balanceCents,
      provenance: 'CANONICAL',
    });
    body.push(
      `<div style="position:absolute;left:70px;top:${y}px;width:${tableW}px;height:${rowH}px;background:${i % 2 === 0 ? '#fff' : CREAM}"></div>`,
    );
    if (debts.length <= 2) {
      // Debt card: label + three value columns fill the tall row, so a
      // one-debt ledger reads as a hero instead of a thin strip.
      const valueFont = debts.length === 1 ? 52 : 38;
      const mini = (name: string, value: string, color: string, subline: string) =>
        `<div style="display:flex;flex-direction:column;gap:${debts.length === 1 ? 10 : 8}px"><div style="font-size:20px;font-weight:800;letter-spacing:.12em;color:${SOFT}">${name}</div><div style="font-size:${valueFont}px;font-weight:800;line-height:1.25;color:${color}">${value}</div>${debts.length === 1 ? `<div style="font-size:24px;color:${SOFT}">${subline}</div>` : ''}</div>`;
      body.push(`<div style="position:absolute;left:70px;top:${y}px;width:${tableW}px;height:${rowH}px;display:flex;flex-direction:column;justify-content:${debts.length === 1 ? 'flex-start' : 'center'};gap:${debts.length === 1 ? 44 : 26}px;padding:${debts.length === 1 ? '40px 48px 0' : '0 48px'}">
        <div style="font-size:${debts.length === 1 ? 48 : labelFont}px;font-weight:800;color:${INK}">${esc(d.label)}</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end">
          ${mini('BALANCE', money2(d.balanceCents), INK, 'what you owe today')}
          ${mini('APR', esc(apr(d.aprBps)), BRICK, 'the yearly rate')}
          ${mini('MINIMUM', money2(d.minPaymentCents), INK, 'required each month')}
        </div>
      </div>`);
    } else {
      const labelY2 = labelY;
      body.push(
        cell(
          col.label,
          260,
          labelY,
          `<span style="font-size:${labelFont}px;font-weight:800;color:${INK}">${esc(d.label)}</span>`,
          'left',
        ),
      );
      body.push(
        cell(
          col.balLeft,
          col.balW,
          labelY2,
          `<span style="font-size:${cellFont}px;font-weight:700;color:${INK}">${money2(d.balanceCents)}</span>`,
        ),
      );
      body.push(
        cell(
          col.aprLeft,
          col.aprW,
          labelY2,
          `<span style="font-size:${cellFont}px;font-weight:800;color:${BRICK}">${esc(apr(d.aprBps))}</span>`,
        ),
      );
      body.push(
        cell(
          col.minLeft,
          col.minW,
          labelY2,
          `<span style="font-size:${cellFont}px;color:${INK}">${money2(d.minPaymentCents)}</span>`,
        ),
      );
    }
    body.push(
      `<div style="position:absolute;left:70px;top:${y + rowH - 3}px;width:${tableW}px;height:3px;background:${CREAM_DEEP}"></div>`,
    );
  });

  const totalY = tableTop + headerH + debts.length * rowH;
  const totalH = 96;
  texts.push(money(total), money2(totalMin));
  manifest.push({
    role: 'TOTAL',
    text: `Total: ${money(total)} across ${sheet.debts.length} ${sheet.debts.length === 1 ? 'debt' : 'debts'}, minimums ${money2(totalMin)}`,
    factId: 'debt_total_balance',
    value: total,
    provenance: 'DERIVED',
  });
  body.push(
    `<div style="position:absolute;left:70px;top:${totalY}px;width:${tableW}px;height:${totalH}px;background:${CREAM_DEEP};border-radius:0 0 18px 18px"></div>`,
  );
  body.push(
    `<div data-qa="financial-value" style="position:absolute;left:${col.label}px;top:${totalY + 30}px;width:260px;font-size:24px;font-weight:800;letter-spacing:.14em;color:${GREEN_DEEP}">TOTAL</div>`,
  );
  body.push(
    cell(
      col.balLeft,
      col.balW,
      totalY + 22,
      `<span style="font-size:38px;font-weight:800;color:${INK}">${money(total)}</span>`,
    ),
  );
  body.push(
    cell(
      col.minLeft,
      col.minW,
      totalY + 30,
      `<span style="font-size:28px;font-weight:700;color:${INK}">${money2(totalMin)}</span>`,
    ),
  );

  const note =
    'Every rate shown is an annual percentage rate. Reference card — numbers from your listed debts.';
  texts.push(note);
  manifest.push({ role: 'CONTEXT', text: note });
  body.push(
    `<div data-qa="body" style="position:absolute;left:70px;top:${totalY + totalH + 40}px;width:${tableW}px;font-size:23px;color:${SOFT};line-height:1.4">${esc(note)}</div>`,
  );
  if (debts.length === 1) {
    // Definitional strip — reference vocabulary, not new facts.
    const defs =
      'APR — annual percentage rate · MINIMUM — the required monthly payment · BALANCE — what you owe today';
    texts.push(defs);
    manifest.push({ role: 'CONTEXT', text: defs });
    body.push(
      `<div style="position:absolute;left:70px;top:${totalY + totalH + 168}px;width:${tableW}px;background:${CREAM};border-radius:20px;padding:30px 38px;font-size:24px;color:${GREEN_DEEP};line-height:1.5;letter-spacing:.02em">${esc(defs)}</div>`,
    );
  }

  const cta = 'Save this reference';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(ctaBlock(cta));
  return {
    recipe: 'debt.apr-reference',
    html: shell(body.join('\n'), 'DEBT PAYOFF · REFERENCE'),
    texts,
    manifest,
    derivedAmountCents: [],
  };
}

// ---------------------------------------------------------------------------
// 5. STRATEGY_CHOICE — avalanche vs snowball structure comparison
// ---------------------------------------------------------------------------

function strategyChoice(sheet: DebtFactSheet): DebtRender {
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];

  const headline = ['Avalanche or', 'snowball?'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(headlineBlock(headline, 140, 76));

  const colW = 400;
  const colTop = 400;
  const colH = 660;
  // Each branch faces the reader with its own canonical fact: the highest
  // APR on the block (what the avalanche attacks) and the smallest balance
  // (what the snowball closes). Anchors, not decoration.
  const aprs = sheet.debts.map((d) => d.aprBps);
  const balances = sheet.debts.map((d) => d.balanceCents);
  const maxAprIdx = aprs.indexOf(Math.max(...aprs));
  const minBalIdx = balances.indexOf(Math.min(...balances));
  const aprFactId = sheet.debts.length === 1 ? 'debt_apr_bps' : `debt_apr_bps_${maxAprIdx + 1}`;
  const balFactId = sheet.debts.length === 1 ? 'debt_balance' : `debt_balance_${minBalIdx + 1}`;
  const cols = [
    {
      name: 'AVALANCHE',
      rule: 'Highest APR first',
      anchor: apr(aprs[maxAprIdx]!),
      anchorSub: 'the rate it attacks first',
      anchorFactId: aprFactId,
      anchorValue: aprs[maxAprIdx]!,
      detail: 'Attacks the most expensive interest first. Order computed from your listed rates.',
      color: GREEN,
    },
    {
      name: 'SNOWBALL',
      rule: 'Smallest balance first',
      anchor: money2(balances[minBalIdx]!),
      anchorSub: 'the balance it closes first',
      anchorFactId: balFactId,
      anchorValue: balances[minBalIdx]!,
      detail:
        'Closes the smallest debt first for an early win, then cascades. Order computed from your balances.',
      color: BRICK,
    },
  ];
  cols.forEach((c, i) => {
    const x = 70 + i * (colW + 60);
    texts.push(c.name, c.rule, c.anchor, c.anchorSub, c.detail);
    manifest.push({ role: 'BRANCH', text: `${c.name}: ${c.rule}` });
    manifest.push({
      role: 'ANCHOR',
      text: `${c.name} anchor ${c.anchor} — ${c.anchorSub}`,
      factId: c.anchorFactId,
      value: c.anchorValue,
      provenance: 'CANONICAL',
    });
    body.push(`<div style="position:absolute;left:${x}px;top:${colTop}px;width:${colW}px;height:${colH}px;background:#fff;border:4px solid ${i === 0 ? GREEN : BRICK};border-radius:28px;overflow:hidden;display:flex;flex-direction:column">
      <div style="height:64px;background:${c.color};display:flex;align-items:center;padding:0 36px;font-size:28px;font-weight:800;letter-spacing:.14em;color:${CREAM}">${c.name}</div>
      <div style="padding:30px 36px 0;font-size:40px;font-weight:800;line-height:1.3;color:${INK}">${esc(c.rule)}</div>
      <div style="padding:22px 36px 0;font-size:56px;font-weight:800;line-height:1.25;color:${c.color}">${esc(c.anchor)}</div>
      <div style="padding:6px 36px 0;font-size:23px;color:${SOFT}">${esc(c.anchorSub)}</div>
      <div style="padding:22px 36px 0;font-size:24px;color:${SOFT};line-height:1.45">${esc(c.detail)}</div>
    </div>`);
  });

  const extra = sheet.extraPaymentCents;
  const note = `Both orders pay the same ${money2(extra)} extra each month — they differ only in which debt gets it first.`;
  texts.push(note, money2(extra));
  manifest.push({
    role: 'CONTEXT',
    text: note,
    factId: 'debt_extra_payment',
    value: extra,
    provenance: 'CANONICAL',
  });
  body.push(
    `<div style="position:absolute;left:70px;bottom:190px;width:${W - 140}px;font-size:26px;color:${SOFT};line-height:1.45">${esc(note)}</div>`,
  );

  const cta = 'Compare the two orders';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(ctaBlock(cta));
  return {
    recipe: 'debt.strategy-choice',
    html: shell(body.join('\n'), 'DEBT PAYOFF · STRATEGY'),
    texts,
    manifest,
    derivedAmountCents: [],
  };
}

// ---------------------------------------------------------------------------
// 6. PAYOFF_SETUP — process
// ---------------------------------------------------------------------------

function payoffSetup(sheet: DebtFactSheet): DebtRender {
  const texts: string[] = [];
  const manifest: DebtManifestNode[] = [];
  const body: string[] = [];
  const top = sheet.plan.order[0]!;

  // Asymmetric split: a dark promise rail on the left carries the headline
  // and the action; the right column carries the three numbered steps.
  // Structurally unlike the ranked-rows stack (left-panel headline, split
  // alignment) while staying an honest three-step process.
  body.push(
    `<div style="position:absolute;left:70px;top:150px;width:330px;height:1280px;background:${CREAM_DEEP};border:6px solid ${BRICK_DEEP};border-radius:24px;box-sizing:border-box"></div>`,
  );
  const headline = ['Set up', 'the', 'payoff'];
  texts.push(headline.join(' '));
  manifest.push({ role: 'QUESTION', text: headline.join(' ') });
  body.push(
    `<div data-qa="headline" style="position:absolute;left:102px;top:210px;width:266px;font-size:58px;font-weight:800;line-height:1.25;color:${BRICK_DEEP}">${headline.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`,
  );
  const support = 'Three steps. The arithmetic does the ordering — not willpower.';
  texts.push(support);
  manifest.push({ role: 'CONTEXT', text: support });
  body.push(
    `<div style="position:absolute;left:102px;top:470px;width:266px;font-size:26px;color:${SOFT};line-height:1.4">${esc(support)}</div>`,
  );

  const steps = [
    { n: 1, title: 'List every debt', detail: 'Balance, APR, minimum — one page, no guessing.' },
    {
      n: 2,
      title: 'Let the order compute',
      detail: `Priority is fixed arithmetic (${sheet.strategy === 'AVALANCHE' ? 'highest APR first' : 'smallest balance first'}), not a guess.`,
    },
    {
      n: 3,
      title: `Route the extra ${money2(sheet.extraPaymentCents)}`,
      detail: `After minimums, the whole extra goes to debt #${top + 1} until it closes, then cascades.`,
    },
  ];
  const stepTop = 380;
  const railX = 486;
  steps.forEach((st, i) => {
    const y = stepTop + i * 300;
    texts.push(st.title, st.detail);
    manifest.push({
      role: 'STEP',
      text: `${st.n}. ${st.title} — ${st.detail}`,
      ...(i === 2
        ? {
            factId: 'debt_extra_payment',
            value: sheet.extraPaymentCents,
            provenance: 'CANONICAL' as const,
          }
        : {}),
    });
    body.push(
      `<div style="position:absolute;left:450px;top:${y}px;width:72px;height:72px;border-radius:50%;background:${i === 2 ? GREEN : '#fff'};border:4px solid ${GREEN};color:${i === 2 ? CREAM : GREEN};display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:800">${st.n}</div>`,
    );
    body.push(
      `<div style="position:absolute;left:556px;top:${y}px;width:374px;font-size:36px;font-weight:800;color:${INK};line-height:1.2">${esc(st.title)}</div>`,
    );
    body.push(
      `<div style="position:absolute;left:556px;top:${y + 92}px;width:374px;font-size:24px;color:${SOFT};line-height:1.4">${esc(st.detail)}</div>`,
    );
    if (i < steps.length - 1)
      body.push(
        `<div style="position:absolute;left:${railX}px;top:${y + 84}px;width:5px;height:200px;background:${CREAM_DEEP};border-radius:3px"></div>`,
      );
  });

  const cta = 'Start step one';
  texts.push(cta);
  manifest.push({ role: 'ACTION', text: cta });
  body.push(
    `<div data-qa="cta" style="position:absolute;left:102px;top:1270px;width:266px;height:84px;background:${BRICK_DEEP};border-radius:42px;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;color:${CREAM}">${esc(cta)}</div>`,
  );
  return {
    recipe: 'debt.payoff-setup',
    html: shell(body.join('\n'), 'DEBT PAYOFF · SETUP'),
    texts,
    manifest,
    derivedAmountCents: [],
  };
}

// ---------------------------------------------------------------------------
// Registry + composition
// ---------------------------------------------------------------------------

const COMPOSERS: Record<DebtRecipeId, (sheet: DebtFactSheet) => DebtRender> = {
  'debt.priority-stack': priorityStack,
  'debt.payment-split': paymentSplit,
  'debt.payoff-roadmap': payoffRoadmap,
  'debt.apr-reference': aprReference,
  'debt.strategy-choice': strategyChoice,
  'debt.payoff-setup': payoffSetup,
};

export const DEBT_RECIPE_IDS = Object.keys(DEBT_SEMANTIC_CONTRACTS) as DebtRecipeId[];

/** Compose a debt creative; throws with a DEBT_ reason on capacity failures. */
export function renderDebtRecipe(recipe: DebtRecipeId, sheet: DebtFactSheet): DebtRender {
  const contract = DEBT_SEMANTIC_CONTRACTS[recipe];
  if (sheet.debts.length > contract.maxDebts)
    throw new Error(`DEBT_CAPACITY_FAIL: ${recipe} supports at most ${contract.maxDebts} debts`);
  if (contract.requiresPayoffPlan && sheet.plan.status !== 'PAYOFF')
    throw new Error(
      `DEBT_CAPACITY_FAIL: ${recipe} requires a deterministic PAYOFF plan (got ${sheet.plan.status})`,
    );
  return COMPOSERS[recipe](sheet);
}

/** Which recipes can this sheet honestly power? (typed capability filter — Phase 67). */
export function debtCapabilitiesFor(sheet: DebtFactSheet): DebtRecipeId[] {
  return DEBT_RECIPE_IDS.filter((id) => {
    try {
      renderDebtRecipe(id, sheet);
      return true;
    } catch {
      return false;
    }
  });
}

export const DEBT_RECIPE_STATUS: Record<DebtRecipeId, 'MACHINE_VALID' | 'AGENT_RECOMMENDED'> = {
  'debt.priority-stack': 'AGENT_RECOMMENDED',
  'debt.payment-split': 'AGENT_RECOMMENDED',
  'debt.payoff-roadmap': 'AGENT_RECOMMENDED',
  'debt.apr-reference': 'MACHINE_VALID',
  'debt.strategy-choice': 'MACHINE_VALID',
  'debt.payoff-setup': 'MACHINE_VALID',
};
