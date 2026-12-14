import { isRepairDesign } from './repair-contracts';
import { renderRepairGolden } from './repair-render';
import { goldenSemanticManifest, type SemanticManifest } from '../v4/semantic-model';
/** Twelve offline compositions. No provider, DB, application registry or publication import. */
import {
  buildFactSheet,
  validateCreativeMath,
  type CreativeFactSheet,
  type Cadence,
} from '../facts';
import { esc, FONT, PALETTES } from '../tokens';
import type { Region } from '../v4/grammar';
import { GOLDEN_CONTRACTS, type GoldenFamily } from './contracts';
export interface GoldenFixture {
  id: 'savings' | 'emergency' | 'bills';
  goal: number;
  purpose: string;
  facts: CreativeFactSheet;
}
export const GOLDEN_FIXTURES: GoldenFixture[] = [
  {
    id: 'savings',
    goal: 5000,
    purpose: 'annual savings',
    facts: buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!,
  },
  {
    id: 'emergency',
    goal: 1000,
    purpose: 'starter emergency buffer',
    facts: buildFactSheet({ title: 'Save $1,000 in a year', blocks: [] })!,
  },
  {
    id: 'bills',
    goal: 2400,
    purpose: 'annual bill fund',
    facts: buildFactSheet({ title: 'Save $2,400 in a year', blocks: [] })!,
  },
];
export const GOLDEN_SCOPES: Partial<Record<GoldenFamily, GoldenFixture['id']>> = {
  EDITORIAL_MAGAZINE: 'emergency',
  PROGRESS_JOURNEY: 'emergency',
  RECEIPT_BREAKDOWN: 'bills',
  CALENDAR_PLAN: 'bills',
  ENVELOPE_BUDGET: 'bills',
};
export const representativeFixture = (id: GoldenFamily) =>
  GOLDEN_FIXTURES.find(
    (f) =>
      f.id ===
      (['EDITORIAL_MAGAZINE', 'PROGRESS_JOURNEY', 'CHECKLIST_UTILITY'].includes(id)
        ? 'emergency'
        : ['RECEIPT_BREAKDOWN', 'CALENDAR_PLAN', 'ENVELOPE_BUDGET', 'STEP_SEQUENCE'].includes(id)
          ? 'bills'
          : 'savings'),
  )!;
const money = (cents: number) =>
  '$' +
  (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const goalText = (goal: number) => '$' + goal.toLocaleString('en-US');
const cents = (f: GoldenFixture, cadence: Cadence) =>
  Math.round(f.facts.targets.find((t) => t.cadence === cadence)!.amount * 100);
export interface GoldenRender {
  semanticManifest: SemanticManifest;
  html: string;
  regions: Region[];
  texts: string[];
  copyByRegion: Record<string, string>;
  math: ReturnType<typeof validateCreativeMath>;
  family: GoldenFamily;
  fixture: string;
}
/** Text and geometry are emitted together, so STRUCT does not trust a family ID. */
export function renderGolden(
  family: GoldenFamily,
  fixture: GoldenFixture,
  monochrome = false,
): GoldenRender {
  if (!GOLDEN_CONTRACTS.some((c) => c.id === family)) throw new Error('Unknown golden family');
  if (!Number.isFinite(fixture.goal) || fixture.goal !== fixture.facts.total)
    throw new Error('Invalid canonical fixture');
  if (GOLDEN_SCOPES[family] && GOLDEN_SCOPES[family] !== fixture.id)
    throw new Error('GOLDEN_CAPACITY_FAIL: incompatible content context');
  if (!GOLDEN_FIXTURES.some((f) => f.id === fixture.id && f.goal === fixture.goal))
    throw new Error('GOLDEN_CAPACITY_FAIL: outside the measured fixture envelope');
  return renderGoldenContent(family, fixture, monochrome);
}
/** Shared composition implementation. The offline wrapper restricts fixture coverage;
 * the production adapter supplies verified article facts and bounded display copy. */
export function renderGoldenContent(
  family: GoldenFamily,
  fixture: GoldenFixture,
  monochrome = false,
  copy: Readonly<Record<string, string>> = {},
  pal = PALETTES.sage!,
): GoldenRender {
  if (isRepairDesign(family)) return renderRepairGolden(family, fixture, monochrome, copy);
  if (!GOLDEN_CONTRACTS.some((c) => c.id === family)) throw new Error('Unknown golden family');
  if (
    fixture.goal !== fixture.facts.total ||
    fixture.facts.months !== 12 ||
    fixture.facts.currency !== 'USD'
  )
    throw new Error('GOLDEN_CAPACITY_FAIL: annual USD facts required');
  const brand = pal,
    dark = brand.accentDeep,
    cream = brand.bg,
    green = brand.accent,
    soft = brand.accentSoft,
    brick = PALETTES.terracotta!.accent;
  const goal = goalText(fixture.goal),
    month = money(cents(fixture, 'MONTHLY')),
    week = money(cents(fixture, 'WEEKLY')),
    biweek = money(cents(fixture, 'BIWEEKLY')),
    day = money(cents(fixture, 'DAILY'));
  const regions: Region[] = [],
    texts: string[] = [];
  const parts: string[] = [];
  const copyByRegion: Record<string, string> = {};
  const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
    parts.push(
      `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${fill};${extra}"></div>`,
    );
  const line = (x1: number, y1: number, x2: number, y2: number, color = green, width = 3) =>
    svg(
      `<path d="M ${x1} ${y1} L ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${width}"/>`,
    );
  const svg = (body: string) =>
    parts.push(
      `<svg aria-hidden="true" style="position:absolute;inset:0;width:1000px;height:1500px" viewBox="0 0 1000 1500">${body}</svg>`,
    );
  const text = (
    name: string,
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size = 44,
    options: {
      serif?: boolean;
      color?: string;
      align?: string;
      weight?: number;
      role?: Region['role'];
      min?: number;
    } = {},
  ) => {
    value = copy[name] ?? value;
    if (!value.trim() || value.length > 220) throw new Error('GOLDEN_CAPACITY_FAIL: ' + name);
    texts.push(value);
    copyByRegion[name] = value;
    regions.push({ x, y, width: w, height: h, role: options.role ?? 'dominant', primitive: name });
    const font = options.serif ? FONT.display : FONT.sans;
    parts.push(
      `<section data-region="${name}" data-qa="${options.role === 'headline' ? 'headline' : options.role === 'cta' ? 'cta' : 'body'}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;color:${options.color ?? dark};text-align:${options.align ?? 'left'}"><div data-fit-max="${size}" data-fit-min="${options.min ?? Math.min(size, 32)}" style="width:100%;height:100%;font:${options.weight ?? 700} ${size}px/1.16 ${font};white-space:pre-line">${esc(value)}</div></section>`,
    );
  };
  const label = (name: string, value: string, x: number, y: number, w = 840, color = green) =>
    text(name, value, x, y, w, 48, 28, { color, weight: 700 });
  const heading = (
    value: string,
    x = 80,
    y = 180,
    w = 840,
    h = 230,
    size = 86,
    color = dark,
    serif = false,
  ) => text('HEADLINE', value, x, y, w, h, size, { color, serif, role: 'headline', min: 54 });
  const footer = (color = dark) =>
    text('BRAND', 'BudgetTrellis  /  simple systems', 80, 1385, 840, 44, 24, { color, min: 24 });
  const masthead = (color = dark) =>
    label('MASTHEAD', 'BUDGETTRELLIS   /   MONEY MADE PRACTICAL', 80, 78, 840, color);
  const note = (value: string, y = 1275, color = dark) =>
    text('NEXT_STEP', value, 80, y, 840, 90, 34, { color, weight: 500 });
  const circle = (x: number, y: number, r: number, color: string) =>
    svg(`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`);
  switch (family) {
    case 'EDITORIAL_MAGAZINE': {
      rect(610, 0, 390, 1500, dark);
      label('MASTHEAD', 'BUDGETTRELLIS / FIELD NOTES', 80, 82, 510);
      label('ISSUE', 'THE STARTER BUFFER', 80, 205, 510, brick);
      heading('A little\nmore\nbreathing\nroom.', 80, 300, 490, 540, 102, dark, true);
      text('GOAL', goal, 650, 490, 270, 145, 108, { color: cream, serif: true, min: 54 });
      text('GOAL_LABEL', 'Emergency\nbuffer goal', 650, 675, 270, 130, 40, {
        color: cream,
        weight: 500,
      });
      line(80, 930, 525, 930, brick, 7);
      text(
        'NEXT_STEP',
        'Start with a separate savings account.\nThen choose a transfer you can repeat.',
        80,
        980,
        465,
        270,
        42,
        { weight: 500 },
      );
      text('BRAND', 'budgettrellis.com', 80, 1385, 460, 44, 26, { min: 26 });
      break;
    }
    case 'CHECKLIST_UTILITY': {
      masthead();
      label('EYEBROW', 'KEEP THIS FOR PAYDAY', 80, 170, 840, brick);
      heading('Before your\nnext payday', 80, 240, 840, 235, 98, dark, true);
      const actions = [
        'Check what must be paid first',
        'Choose a repeatable transfer',
        'Move it to a separate account',
        'Review before the next payday',
      ];
      actions.forEach((a, i) => {
        const y = 530 + i * 160;
        rect(82, y + 8, 48, 48, 'transparent', `border:4px solid ${green}`);
        text('CHECK_' + i, a, 170, y, 730, 110, 46, { weight: 500 });
        line(170, y + 123, 920, y + 123, brand.panelBorder, 2);
      });
      note('A small routine beats another forgotten intention.', 1220);
      footer();
      break;
    }
    case 'STEP_SEQUENCE': {
      masthead();
      heading('Make saving\nhappen first.', 80, 170, 840, 230, 94, dark, true);
      label('CONTEXT', 'MONTHLY SAVING / ' + goal + ' ANNUAL GOAL', 80, 410);
      rect(80, 500, 155, 720, dark);
      const steps = [
        ['01', 'Choose an account', 'Keep savings separate.'],
        ['02', 'Set the amount', month + ' each month.'],
        ['03', 'Make it automatic', 'Schedule it just after payday.'],
      ];
      steps.forEach(([n, a, b], i) => {
        const y = 535 + i * 240;
        text('NUMBER_' + n, n!, 95, y, 125, 120, 82, {
          serif: true,
          color: cream,
          align: 'center',
          min: 64,
        });
        text('ACTION_' + n, a!, 285, y, 615, 85, 52);
        text('DETAIL_' + n, b!, 285, y + 100, 615, 105, 40, { weight: 500 });
        if (i < 2) {
          svg(
            `<path d="M 157 ${y + 137} L 157 ${y + 193} M 144 ${y + 180} L 157 ${y + 193} L 170 ${y + 180}" stroke="${cream}" stroke-width="4" fill="none"/>`,
          );
          line(285, y + 210, 920, y + 210, brand.panelBorder, 2);
        }
      });
      footer();
      break;
    }
    case 'DECISION_TREE': {
      masthead();
      heading('Match savings\nto payday.', 80, 170, 840, 230, 96, dark, true);
      label('CONTEXT', goal + ' GOAL / ONE YEAR', 80, 415);
      rect(230, 505, 540, 155, dark, 'border-radius:80px');
      text('QUESTION', 'When are you paid?', 265, 548, 470, 80, 44, {
        color: cream,
        align: 'center',
      });
      svg(
        `<path d="M 500 660 L 500 750 M 500 750 L 255 750 L 255 860 M 500 750 L 745 750 L 745 860" stroke="${green}" stroke-width="7" fill="none"/><path d="M 242 842 L 255 860 L 268 842 M 732 842 L 745 860 L 758 842" stroke="${green}" stroke-width="7" fill="none"/>`,
      );
      label('PATH_MONTHLY', 'MONTHLY', 80, 880, 365);
      label('PATH_BIWEEKLY', 'EVERY 2 WEEKS', 555, 880, 365);
      text('MONTHLY', month, 80, 960, 365, 135, 92, { serif: true, min: 52 });
      text('BIWEEKLY', biweek, 555, 960, 365, 135, 92, { serif: true, min: 52 });
      text('COUNT_MONTHLY', '12 transfers a year', 80, 1120, 365, 92, 34, { weight: 500 });
      text('COUNT_BIWEEKLY', '26 transfers a year', 555, 1120, 365, 92, 34, { weight: 500 });
      note('Pick the branch that matches your actual pay cycle.', 1260);
      footer();
      break;
    }
    case 'PAYCHECK_PLAN': {
      masthead();
      heading('Give every\npayday a job.', 80, 170, 840, 245, 94, dark, true);
      label('CONTEXT', 'BIWEEKLY SAVING / 26 PAYDAYS A YEAR', 80, 425);
      rect(80, 510, 355, 380, dark);
      label('PAY_STUB', 'PAYCHECK', 110, 580, 295, cream);
      text('PAYCHECK', 'Pay\narrives.', 110, 650, 285, 160, 65, { serif: true, color: cream });
      svg(
        `<path d="M 450 685 L 535 685 M 510 660 L 535 685 L 510 710" stroke="${green}" stroke-width="8" fill="none"/>`,
      );
      text('TRANSFER', biweek, 565, 565, 355, 140, 94, { serif: true, min: 52 });
      text('TRANSFER_LABEL', 'moves into savings\nevery 2 weeks', 565, 730, 355, 115, 38, {
        weight: 500,
      });
      svg(
        `<path d="M 740 865 L 740 955 M 725 935 L 740 955 L 755 935" stroke="${green}" stroke-width="6" fill="none"/>`,
      );
      rect(80, 975, 840, 345, dark);
      Array.from({ length: 26 }, (_, i) => rect(110 + i * 30, 1005, 15, 42, soft));
      label('ACCUMULATION', '26 DEPOSITS TOWARD', 115, 1080, 770, cream);
      text('DESTINATION', goal, 115, 1140, 770, 135, 104, { serif: true, color: cream, min: 64 });
      text(
        'ROUNDING',
        'Rounded transfers can finish a few cents above or below.',
        80,
        1335,
        840,
        43,
        26,
        { min: 26 },
      );
      footer();
      break;
    }
    case 'PROGRESS_JOURNEY': {
      rect(0, 0, 1000, 1500, dark);
      masthead(cream);
      heading('Your buffer.\nOne milestone\nat a time.', 80, 170, 840, 310, 88, cream, true);
      svg(
        `<path d="M 165 1160 C 180 1010 400 1120 385 925 S 715 1020 680 745 S 820 700 815 560" fill="none" stroke="${brand.panelBorder}" stroke-width="18"/>`,
      );
      [
        [165, 1160, 'START', 80, 1205],
        [385, 925, '25%', 245, 950],
        [680, 745, '50%', 730, 790],
        [815, 560, 'GOAL', 635, 480],
      ].forEach(([x, y, v, tx, ty]) => {
        circle(Number(x), Number(y), 29, soft);
        text('CHECKPOINT_' + v, String(v), Number(tx), Number(ty), 190, 65, 40, { color: cream });
      });
      label('GOAL_CONTEXT', 'EMERGENCY FUND', 80, 590, 420, cream);
      text('DESTINATION', goal, 80, 645, 330, 125, 84, { serif: true, color: cream, min: 54 });
      note('Illustrative milestones — not your current balance.', 1300, cream);
      footer(cream);
      break;
    }
    case 'COMPARISON': {
      masthead();
      heading('One goal. Two rhythms.', 80, 170, 840, 145, 78, dark, true);
      text('TARGET', goal, 80, 335, 840, 160, 124, { serif: true, align: 'center' });
      text('HORIZON', 'ANNUAL SAVINGS / CHOOSE ONE', 80, 510, 840, 60, 30, { align: 'center' });
      svg(
        `<path d="M 500 590 L 500 655 M 265 720 L 265 655 L 735 655 L 735 720" fill="none" stroke="${green}" stroke-width="5"/>`,
      );
      rect(500, 740, 500, 620, dark);
      label('MONTHLY_LABEL', 'MONTHLY', 80, 765, 360);
      label('WEEKLY_LABEL', 'WEEKLY', 560, 765, 360, soft);
      text('MONTHLY', month, 80, 855, 360, 135, 92, { serif: true, min: 54 });
      text('WEEKLY', week, 560, 855, 360, 135, 92, { serif: true, min: 54, color: cream });
      line(80, 1035, 440, 1035, green, 3);
      line(560, 1035, 920, 1035, soft, 3);
      text('MONTHLY_COUNT', '12 transfers', 80, 1075, 360, 90, 45);
      text('WEEKLY_COUNT', '52 transfers', 560, 1075, 360, 90, 45, { color: cream });
      text('CHOICE_LEFT', 'One transfer\neach month.', 80, 1200, 360, 120, 38, { weight: 500 });
      text('CHOICE_RIGHT', 'One transfer\neach week.', 560, 1200, 360, 120, 38, {
        weight: 500,
        color: cream,
      });
      footer();
      break;
    }
    case 'RECEIPT_BREAKDOWN': {
      rect(0, 0, 1000, 1500, dark);
      rect(145, 75, 710, 1310, cream);
      svg(
        `<path d="M 145 1385 ${Array.from({ length: 20 }, (_, i) => `L ${145 + i * 35.5 + 17.75} 1400 L ${145 + (i + 1) * 35.5} 1385`).join(' ')} L 855 1350 L 145 1350 Z" fill="${cream}"/>`,
      );
      label('MASTHEAD', 'BUDGETTRELLIS / SAVINGS PLAN', 200, 115, 600);
      heading('A year of bills,\nfunded.', 200, 195, 600, 200, 76, dark, true);
      label('DISCLAIMER', 'PLAN • NOT A BANK STATEMENT', 200, 390, 600);
      const months = [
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
      months.forEach((m, i) => {
        const y = 470 + i * 52;
        text('MONTH_' + i, m, 200, y, 180, 48, 30, { weight: 500 });
        text('DEPOSIT_' + i, month, 575, y, 220, 48, 32, { align: 'right' });
        line(200, y + 47, 800, y + 47, brand.panelBorder, 1);
      });
      const total = money(cents(fixture, 'MONTHLY') * 12);
      line(200, 1120, 800, 1120, dark, 4);
      label('TOTAL_LABEL', '12 MONTHLY DEPOSITS', 200, 1155, 600);
      text('TOTAL', total, 200, 1220, 600, 110, 82, { serif: true, min: 54 });
      break;
    }
    case 'EQUATION_EXPLAINER': {
      masthead();
      heading('Small deposits.\nVisible math.', 80, 170, 840, 230, 94, dark, true);
      label('CONTEXT', 'A ' + goal + ' ANNUAL SAVINGS PLAN', 80, 420);
      text('AMOUNT', month, 80, 535, 840, 185, 150, { serif: true, min: 80 });
      label('UNIT', 'EACH MONTH', 85, 735);
      text('MULTIPLIER', '× 12', 80, 830, 600, 170, 144, { serif: true, min: 96 });
      line(80, 1030, 920, 1030, dark, 5);
      const total = money(cents(fixture, 'MONTHLY') * 12);
      text('RESULT', '= ' + total, 80, 1080, 840, 165, 120, { serif: true, min: 64 });
      note(
        cents(fixture, 'MONTHLY') * 12 === fixture.goal * 100
          ? 'Twelve equal deposits reach this annual goal exactly.'
          : 'Total uses rounded cents, so the small difference is real.',
        1270,
      );
      footer();
      break;
    }
    case 'CALENDAR_PLAN': {
      masthead();
      heading('Give saving a date.', 80, 165, 840, 160, 86, dark, true);
      rect(80, 385, 840, 150, dark);
      text('MONTH', 'SEPTEMBER 2026', 110, 425, 780, 85, 58, { color: cream });
      ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].forEach((d, i) =>
        text('WEEKDAY_' + i, d, 80 + i * 120, 560, 120, 60, 26, { align: 'center', min: 26 }),
      );
      for (let row = 0; row < 5; row++) {
        line(80, 640 + row * 100, 920, 640 + row * 100, brand.panelBorder, 2);
      }
      for (let dayNumber = 1; dayNumber <= 30; dayNumber++) {
        const index = ((new Date(Date.UTC(2026, 8, 1)).getUTCDay() + 6) % 7) + dayNumber - 1;
        const x = 80 + (index % 7) * 120,
          y = 655 + Math.floor(index / 7) * 100;
        if (dayNumber === 1) rect(x + 8, y - 8, 104, 92, green, 'border-radius:16px');
        text('DAY_' + dayNumber, String(dayNumber), x, y, 120, 75, 54, {
          align: 'center',
          color: dayNumber === 1 ? cream : dark,
          weight: dayNumber === 1 ? 700 : 500,
        });
      }
      line(80, 1150, 920, 1150, dark, 4);
      text('REMINDER', month + ' on the 1st', 80, 1190, 840, 100, 66, { serif: true });
      text('RECURRENCE', 'Every month → ' + goal + ' annual bill fund', 80, 1300, 840, 65, 36, {
        weight: 500,
      });
      footer();
      break;
    }
    case 'STAT_DASHBOARD': {
      masthead();
      label('REFERENCE', 'SAVE THIS REFERENCE', 80, 170, 840, brick);
      heading('Saving, by cadence.', 80, 265, 840, 150, 78, dark, false);
      line(80, 485, 920, 485, dark, 6);
      text('TARGET_LABEL', 'ONE ANNUAL GOAL', 80, 535, 385, 70, 32);
      text('TARGET', goal, 490, 520, 430, 110, 84, { serif: true, align: 'right', min: 64 });
      label('CADENCE_HEADER', 'TRANSFER EVERY', 80, 700, 400);
      text('AMOUNT_HEADER', 'AMOUNT', 560, 700, 360, 48, 28, { align: 'right' });
      [
        [month, 'MONTH'],
        [week, 'WEEK'],
        [day, 'DAY'],
      ].forEach(([amount, cadence], i) => {
        const y = 795 + i * 145;
        line(80, y - 25, 920, y - 25, brand.panelBorder, 2);
        text('CADENCE_' + i, cadence!, 80, y + 7, 360, 95, 46, { weight: 500 });
        text('METRIC_' + i, amount!, 480, y, 440, 110, 80, {
          serif: true,
          align: 'right',
          min: 54,
        });
      });
      line(80, 1210, 920, 1210, dark, 4);
      note('Choose one row. The amounts are alternatives.', 1270);
      footer();
      break;
    }
    case 'ENVELOPE_BUDGET': {
      masthead();
      heading('Give your bills\na home.', 80, 170, 840, 230, 94, dark, true);
      label('CONTEXT', 'A DEDICATED FUND / NOT DAILY SPENDING', 80, 435);
      svg(`<ellipse cx="500" cy="1240" rx="360" ry="28" fill="${brand.panelBorder}" opacity="0.5"/>
        <path d="M 140 805 Q 130 770 170 748 L 465 568 Q 500 548 535 568 L 830 748 Q 870 770 860 805 L 860 1175 Q 860 1220 815 1220 L 185 1220 Q 140 1220 140 1175 Z" fill="${green}"/>
        <path d="M 195 735 L 805 735 L 805 1130 L 195 1130 Z" fill="${dark}" opacity="0.22"/>`);
      rect(220, 625, 560, 475, brand.panel, 'border-radius:12px');
      text('FUND_SLIP', 'ANNUAL BILLS', 265, 675, 470, 70, 40);
      text('GOAL', goal, 265, 780, 470, 130, 102, { serif: true, min: 64 });
      svg(`<path d="M 140 805 L 500 1015 L 860 805 L 860 1180 Q 860 1220 815 1220 L 185 1220 Q 140 1220 140 1180 Z" fill="${soft}"/>
        <path d="M 155 1200 L 445 970 Q 500 928 555 970 L 845 1200" fill="${brand.bgAlt}"/>
        <path d="M 165 825 L 420 975 M 835 825 L 580 975" stroke="${green}" opacity="0.45" stroke-width="3" fill="none"/>`);
      text('CONTRIBUTION', month + ' / month', 220, 1090, 560, 95, 58, {
        serif: true,
        align: 'center',
      });
      note('Keep predictable bills in their own fund.', 1280);
      footer();
      break;
    }
  }
  const math = validateCreativeMath(texts, fixture.facts);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}html,body{width:1000px;height:1500px}body{position:relative;background:${cream};color:${dark};font-family:${FONT.sans};${monochrome ? 'filter:grayscale(1);' : ''}}section{overflow:visible}</style></head><body data-composition="golden-${family}">${parts.join('')}</body></html>`;
  return {
    html,
    regions,
    texts,
    copyByRegion,
    math,
    family,
    fixture: fixture.id,
    semanticManifest: goldenSemanticManifest(family, copyByRegion),
  };
}
