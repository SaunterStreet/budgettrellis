/** Shared text/geometry/semantic emission. No invisible manifest-only claims. */
import { esc, FONT, PALETTES } from '../tokens';
import { validateCreativeMath } from '../facts';
import type { GoldenFixture, GoldenRender } from './golden';
import type { RepairDesign } from './repair-contracts';
import type { Region } from '../v4/legacy-grammar';
import type { SemanticNode, SemanticCadence } from '../v4/semantic-model';
export function renderRepairGolden(
  family: RepairDesign,
  f: GoldenFixture,
  monochrome = false,
  copy: Readonly<Record<string, string>> = {},
): GoldenRender {
  if (f.goal !== f.facts.total || f.facts.months !== 12 || f.facts.currency !== 'USD')
    throw Error('REPAIR_CAPACITY_FAIL: annual USD facts required');
  const p = PALETTES.sage!,
    dark = p.accentDeep,
    cream = p.bg,
    green = p.accent,
    soft = p.accentSoft,
    brick = PALETTES.terracotta!.accent;
  const regions: Region[] = [],
    texts: string[] = [],
    parts: string[] = [],
    copyByRegion: Record<string, string> = {},
    nodes: SemanticNode[] = [];
  const money = (v: number) =>
    '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const goal = money(f.facts.goalDollars),
    monthly = f.facts.targets.find((t) => t.cadence === 'MONTHLY')!,
    biweekly = f.facts.targets.find((t) => t.cadence === 'BIWEEKLY')!,
    weekly = f.facts.targets.find((t) => t.cadence === 'WEEKLY')!;
  const rect = (x: number, y: number, w: number, h: number, color: string) =>
    parts.push(
      `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color}"></div>`,
    );
  const path = (d: string, color = green, width = 5) =>
    parts.push(
      `<svg aria-hidden="true" width="1000" height="1500" style="position:absolute;inset:0"><path d="${d}" stroke="${color}" stroke-width="${width}" fill="none"/></svg>`,
    );
  const text = (
    id: string,
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    options: {
      role?: Region['role'];
      color?: string;
      serif?: boolean;
      min?: number;
      node?: Omit<SemanticNode, 'text' | 'regions'>;
    } = {},
  ) => {
    value = copy[id] ?? value;
    if (!value.trim() || value.length > 220) throw Error('REPAIR_CAPACITY_FAIL: ' + id);
    if (
      options.node?.factId &&
      Number(value.match(/\$([\d,]+(?:\.\d+)?)/)?.[1]?.replaceAll(',', '')) !== options.node.value
    )
      throw Error('RENDERED_FACT_NOT_BOUND: ' + id);
    texts.push(value);
    copyByRegion[id] = value;
    regions.push({ x, y, width: w, height: h, primitive: id, role: options.role ?? 'dominant' });
    parts.push(
      `<section data-region="${id}" data-qa="${options.role === 'headline' ? 'headline' : options.role === 'cta' ? 'cta' : 'body'}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;color:${options.color ?? dark}"><div data-fit-max="${size}" data-fit-min="${options.min ?? Math.min(size, 32)}" style="width:100%;height:100%;font:700 ${size}px/1.2 ${options.serif ? FONT.display : FONT.sans};white-space:pre-line">${esc(value)}</div></section>`,
    );
    if (options.node) nodes.push({ ...options.node, regions: [id], text: value });
  };
  const head = (v: string, y = 155, h = 240, w = 840, x = 80) =>
    text('HEADLINE', v, x, y, w, h, 80, { role: 'headline', serif: true, min: 52 });
  const context = (v: string, y = 410) =>
    text('CONTEXT', v, 80, y, 840, 60, 30, { role: 'proof', node: { role: 'CONTEXT' } });
  const goalNode = (x: number, y: number, w: number, h: number, size = 100, color = dark) =>
    text('GOAL', goal, x, y, w, h, size, {
      serif: true,
      color,
      node: { role: 'GOAL', factId: 'annual_goal', value: f.facts.goalDollars, cadence: 'ANNUAL' },
    });
  const contribution = (
    id: string,
    cadence: SemanticCadence,
    amount: number,
    x: number,
    y: number,
    w: number,
    h: number,
    size = 42,
    color = dark,
  ) =>
    text(
      id,
      money(amount) +
        ' ' +
        (cadence === 'MONTHLY'
          ? 'each month'
          : cadence === 'BIWEEKLY'
            ? 'every two weeks'
            : 'each week'),
      x,
      y,
      w,
      h,
      size,
      {
        color,
        role: 'proof',
        node: {
          role: 'CONTRIBUTION',
          factId: cadence.toLowerCase() + '_target',
          cadence,
          value: amount,
        },
      },
    );
  text('MASTHEAD', 'BUDGETTRELLIS / MONEY MADE PRACTICAL', 80, 80, 840, 44, 26, {
    role: 'proof',
    color: green,
    min: 26,
  });
  switch (family) {
    case 'GOAL_ANNOTATION':
      head('Give your saving goal a monthly action.');
      context('ANNUAL GOAL / ONE REPEATABLE HABIT');
      goalNode(80, 520, 840, 180, 142);
      path('M 80 725 H 920', brick, 7);
      text('ANCHOR', 'A goal you can act on', 80, 765, 730, 76, 48, { serif: true });
      contribution('MONTHLY', 'MONTHLY', monthly.amount, 80, 865, 840, 100, 62);
      text(
        'ACTION',
        'Choose a separate account.\nSchedule the transfer after payday.',
        80,
        1010,
        840,
        160,
        45,
        { node: { role: 'ACTION', specificity: 'GENERIC_ACTION' } },
      );
      break;
    case 'GOAL_ACTION_MAP':
      head('Make the annual goal part of your routine.', 155, 235, 840);
      context('GOAL → CONTRIBUTION → REPEAT');
      rect(80, 515, 840, 225, dark);
      goalNode(125, 540, 750, 145, 120, cream);
      path('M 500 740 V 800 H 180 V 835 M 500 800 H 680 V 835');
      contribution('MONTHLY', 'MONTHLY', monthly.amount, 80, 865, 390, 140, 47);
      text('ACTION', 'Schedule it\nafter payday', 555, 865, 365, 140, 47, {
        node: { role: 'ACTION', specificity: 'GENERIC_ACTION' },
      });
      text('LABEL', 'Annual savings goal', 125, 685, 700, 38, 26, {
        color: cream,
        role: 'proof',
        min: 26,
      });
      text(
        'CONTEXT_EXTRA',
        'Small regular transfers make the plan repeatable.',
        80,
        1085,
        840,
        110,
        43,
        { role: 'proof' },
      );
      break;
    case 'MILESTONE_LADDER':
      head('Give your savings year four checkpoints.', 155, 200);
      context('ILLUSTRATIVE PLAN / NOT YOUR CURRENT BALANCE', 365);
      contribution('MONTHLY', 'MONTHLY', monthly.amount, 80, 450, 840, 82, 51);
      [0, 1, 2, 3].forEach((i) => {
        const x = 80 + i * 205,
          y = 960 - i * 125;
        rect(x, y, 195, 1245 - y, i % 2 ? soft : dark);
        text('QUARTER_' + i, 'Q' + (i + 1), x + 18, y + 20, 165, 60, 45, {
          color: i % 2 ? dark : cream,
          node: { role: 'MILESTONE' },
        });
        text('COUNT_' + i, `${(i + 1) * 3}\ntransfers`, x + 18, y + 90, 165, 95, 31, {
          color: i % 2 ? dark : cream,
          role: 'proof',
          min: 28,
        });
      });
      goalNode(80, 560, 385, 120, 75);
      text('GOAL_LABEL', 'ANNUAL GOAL', 80, 685, 400, 42, 28, { role: 'proof' });
      break;
    case 'CHECKPOINT_RAIL':
      head('Check your savings rhythm each quarter.', 155, 205);
      context('ILLUSTRATIVE CHECKPOINTS / ANNUAL PLAN', 370);
      rect(70, 500, 265, 735, dark);
      goalNode(95, 545, 220, 105, 57, cream);
      text('GOAL_LABEL', 'Annual goal', 95, 675, 220, 75, 33, { color: cream, role: 'proof' });
      contribution('MONTHLY', 'MONTHLY', monthly.amount, 95, 835, 220, 190, 40, cream);
      path('M 420 515 V 1190', brick, 8);
      ['Q1 · 3 transfers', 'Q2 · 6 transfers', 'Q3 · 9 transfers', 'Q4 · 12 transfers'].forEach(
        (v, i) => {
          const y = 505 + i * 180;
          rect(405, y + 16, 30, 30, brick);
          text('MILESTONE_' + i, v, 465, y, 445, 75, 43, { node: { role: 'MILESTONE' } });
          text(
            'CHECK_' + i,
            [
              'Set a regular transfer',
              'Check the saving rhythm',
              'Keep the routine going',
              'Review the annual total',
            ][i]!,
            465,
            y + 85,
            445,
            62,
            29,
            { role: 'proof' },
          );
        },
      );
      break;
    case 'PROCESS_STAGES':
      head('Build a savings routine you can repeat.');
      context('A MONTHLY PROCESS FOR AN ANNUAL GOAL');
      goalNode(80, 480, 370, 100, 72);
      text('GOAL_LABEL', 'Annual savings goal', 490, 500, 430, 70, 34, { role: 'proof' });
      ['Choose an account', 'Set the transfer', 'Make it automatic'].forEach((v, i) => {
        const y = 660 + i * 185;
        rect(80, y, 840, 155, i === 1 ? dark : soft);
        text('STEP_' + i, `${i + 1}. ${v}`, 115, y + 20, 770, 60, 46, {
          color: i === 1 ? cream : dark,
          node: { role: 'STEP' },
        });
        if (i === 1)
          contribution('MONTHLY', 'MONTHLY', monthly.amount, 115, y + 87, 770, 60, 35, cream);
        else
          text(
            'DETAIL_' + i,
            i === 0 ? 'Keep planned savings separate.' : 'Schedule it just after payday.',
            115,
            y + 87,
            770,
            56,
            34,
            { role: 'proof' },
          );
        if (i < 2) path(`M 500 ${y + 155} V ${y + 180}`, brick, 5);
      });
      break;
    case 'DECISION_MATRIX':
      head('Choose the transfer that fits your pay cycle.');
      text('QUESTION', 'When are you paid?', 80, 430, 840, 85, 58, {
        serif: true,
        node: { role: 'QUESTION' },
      });
      goalNode(80, 545, 370, 110, 78);
      text('CONTEXT', 'Annual goal / choose one route', 485, 555, 435, 85, 34, {
        role: 'proof',
        node: { role: 'CONTEXT' },
      });
      rect(80, 735, 840, 470, soft);
      text('TABLE_CYCLE', 'PAY CYCLE', 110, 765, 250, 55, 28, { role: 'proof' });
      text('TABLE_AMOUNT', 'TRANSFER', 405, 765, 290, 55, 28, { role: 'proof' });
      text('TABLE_PERIODS', 'PER YEAR', 715, 765, 175, 55, 28, { role: 'proof' });
      [
        { c: 'MONTHLY', t: monthly, label: 'MONTHLY' },
        { c: 'BIWEEKLY', t: biweekly, label: 'EVERY TWO WEEKS' },
      ].forEach((r, i) => {
        const y = 860 + i * 175;
        text('BRANCH_LABEL_' + i, r.label, 110, y, 250, 115, 36);
        text('BRANCH_AMOUNT_' + i, money(r.t.amount), 405, y, 290, 100, 58, { serif: true });
        text('BRANCH_PERIODS_' + i, `${r.t.periods} transfers`, 715, y, 175, 100, 34, {
          role: 'proof',
        });
        nodes.push({
          role: 'BRANCH',
          regions: ['BRANCH_LABEL_' + i, 'BRANCH_AMOUNT_' + i, 'BRANCH_PERIODS_' + i],
          text: ['BRANCH_LABEL_' + i, 'BRANCH_AMOUNT_' + i, 'BRANCH_PERIODS_' + i]
            .map((k) => copyByRegion[k])
            .join(' / '),
          cadence: r.c as SemanticCadence,
          factId: r.c.toLowerCase() + '_target',
          value: Number(copyByRegion['BRANCH_AMOUNT_' + i]!.replace(/[^0-9.]/g, '')),
        });
        if (i === 0) path(`M 110 ${y + 130} H 885`, green, 2);
      });
      break;
    case 'REFERENCE_STRIP':
      head('One annual goal. Three transfer rhythms.');
      context('CHOOSE ONE CADENCE — THESE ARE ALTERNATIVES');
      goalNode(80, 505, 840, 150, 122);
      [monthly, biweekly, weekly].forEach((t, i) => {
        const y = 750 + i * 145;
        path(`M 80 ${y - 15} H 920`, i === 0 ? brick : green, 3);
        contribution('CONTRIBUTION_' + i, t.cadence, t.amount, 80, y, 585, 90, 45);
        text('PERIODS_' + i, `${t.periods} transfers\na year`, 705, y, 215, 100, 32, {
          role: 'proof',
        });
      });
      break;
    case 'REFERENCE_DIAL':
      head('Pick a rhythm for your annual savings.', 155, 200);
      context('ONE GOAL / THREE ALTERNATIVE ROUTES', 370);
      rect(290, 650, 430, 180, dark);
      goalNode(325, 675, 360, 110, 82, cream);
      path('M 500 650 V 540 M 290 740 H 140 V 900 M 720 740 H 860 V 1050', brick, 7);
      contribution('MONTHLY', 'MONTHLY', monthly.amount, 175, 465, 650, 105, 49);
      contribution('WEEKLY', 'WEEKLY', weekly.amount, 80, 945, 410, 140, 45);
      contribution('BIWEEKLY', 'BIWEEKLY', biweekly.amount, 545, 1090, 375, 145, 43);
      text('GOAL_LABEL', 'Annual savings goal', 330, 785, 350, 35, 25, {
        color: cream,
        role: 'proof',
        min: 25,
      });
      break;
    case 'CHECKLIST_PATH':
      head('Before payday: put the savings plan in place.');
      context('A CHECKLIST FOR YOUR ANNUAL SAVINGS GOAL');
      goalNode(80, 490, 440, 110, 82);
      [
        'Choose a separate saving account',
        'Set your monthly contribution',
        'Schedule a transfer after payday',
        'Review the plan next month',
      ].forEach((v, i) => {
        const y = 675 + i * 135;
        rect(80, y, 55, 55, i % 2 ? soft : dark);
        text('ACTION_' + i, v, 165, y, 755, 65, 40, {
          node: { role: 'ACTION', specificity: i === 1 ? 'FACT_BOUND' : 'GENERIC_ACTION' },
        });
        if (i === 1) contribution('MONTHLY', 'MONTHLY', monthly.amount, 165, y + 64, 755, 55, 34);
        else path(`M 165 ${y + 90} H 920`, green, 2);
      });
      break;
  }
  text(
    'NEXT_STEP',
    family.includes('CHECKPOINT') || family.includes('MILESTONE')
      ? 'Save this quarterly saving plan.'
      : 'Save the plan for next payday.',
    80,
    1300,
    840,
    70,
    34,
    { role: 'cta' },
  );
  text('BRAND', 'BudgetTrellis / Money made practical', 80, 1400, 840, 38, 24, {
    role: 'proof',
    min: 24,
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}html,body{width:1000px;height:1500px}body{position:relative;background:${cream};font-family:${FONT.sans};${monochrome ? 'filter:grayscale(1)' : ''}}</style></head><body>${parts.join('')}</body></html>`;
  return {
    html,
    regions,
    texts,
    copyByRegion,
    math: validateCreativeMath(texts, f.facts),
    family,
    fixture: f.id,
    semanticManifest: {
      version: 'repair-semantics@1',
      family,
      nodes,
      cadences: [...new Set(nodes.flatMap((n) => (n.cadence ? [n.cadence] : [])))],
      ...(['MILESTONE_LADDER', 'CHECKPOINT_RAIL'].includes(family)
        ? { progress: 'ILLUSTRATIVE' as const }
        : {}),
    },
  };
}
