/** Independently designed topology contracts. No Cartesian production registry. */
import type { LayoutRecipe, Region } from './legacy-grammar';
import { FONT, palette, esc, brandMarkSvg } from '../tokens';
import type { CreativeSpec } from '../types';
export type CompositionRegion = Region & {
  name: string;
  order: number;
  treatment: 'plain' | 'ink' | 'panel' | 'rule';
};
export type CompositionRecipe = Omit<LayoutRecipe, 'regions'> & {
  compositionFamily: string;
  readingDirection: 'vertical' | 'across';
  regions: CompositionRegion[];
};
const region = (
  name: string,
  role: Region['role'],
  x: number,
  y: number,
  width: number,
  height: number,
  treatment: CompositionRegion['treatment'] = 'plain',
): CompositionRegion => ({ name, role, primitive: name, x, y, width, height, order: 0, treatment });
const title = (y: number, h: number, x = 80, w = 840) => region('TITLE', 'headline', x, y, w, h);
const main = (
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  t: CompositionRegion['treatment'] = 'plain',
) => region(name, 'dominant', x, y, w, h, t);
const proof = (y: number, h: number, x = 80, w = 840) =>
  region('PROOF', 'proof', x, y, w, h, 'rule');
const cta = (y: number, x = 80, w = 840) => region('CTA', 'cta', x, y, w, 72, 'rule');
type Family = {
  name: string;
  dominant: LayoutRecipe['dominant'];
  archetype: string;
  family: LayoutRecipe['family'];
  hook: LayoutRecipe['hook'];
  density: LayoutRecipe['density'];
  items: number;
  variants: { name: string; regions: CompositionRegion[] }[];
};
// Each variant is an authored reading path. Numbers are canvas contracts, not random offsets.
const FAMILIES: Family[] = [
  {
    name: 'NUMBER_POSTER',
    dominant: 'NUMBER',
    archetype: 'HERO_NUMBER',
    family: 'NUMBER_HOOK',
    hook: 'NUMBER',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'monument',
        regions: [
          title(170, 230),
          main('VALUE', 80, 440, 840, 470, 'ink'),
          proof(950, 200),
          cta(1220),
        ],
      },
      {
        name: 'margin-note',
        regions: [
          title(170, 300, 80, 520),
          main('VALUE', 80, 520, 840, 460),
          proof(1020, 160),
          cta(1220),
        ],
      },
      {
        name: 'bottom-anchor',
        regions: [
          title(170, 290),
          proof(510, 170),
          main('VALUE', 80, 740, 840, 440, 'ink'),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'QUESTION_POSTER',
    dominant: 'QUESTION',
    archetype: 'QUESTION_CARD',
    family: 'CURIOSITY',
    hook: 'QUESTION',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'open-question',
        regions: [
          title(170, 280),
          main('QUESTION', 80, 510, 840, 470, 'ink'),
          proof(1020, 160),
          cta(1220),
        ],
      },
      {
        name: 'answer-panel',
        regions: [
          title(170, 260),
          main('QUESTION', 80, 470, 520, 710),
          proof(470, 710, 640, 280),
          cta(1220),
        ],
      },
      {
        name: 'question-footer',
        regions: [
          proof(170, 180),
          main('QUESTION', 80, 400, 840, 450, 'panel'),
          title(900, 280),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'CHECKLIST',
    dominant: 'CHECKLIST',
    archetype: 'CHECKLIST',
    family: 'CHECKLIST',
    hook: 'LIST',
    density: 'HIGH',
    items: 4,
    variants: [
      {
        name: 'utility-rail',
        regions: [title(170, 220), main('CHECKS', 80, 430, 840, 590), proof(1060, 120), cta(1220)],
      },
      {
        name: 'two-column',
        regions: [
          title(170, 260),
          main('CHECK_GRID', 80, 470, 840, 520, 'panel'),
          proof(1030, 150),
          cta(1220),
        ],
      },
      {
        name: 'numbered-panel',
        regions: [
          title(170, 280, 80, 480),
          proof(510, 630, 80, 290),
          main('CHECKS', 410, 510, 510, 630, 'ink'),
          cta(1200),
        ],
      },
    ],
  },
  {
    name: 'STEP_SEQUENCE',
    dominant: 'STEPS',
    archetype: 'STEP_SEQUENCE',
    family: 'STEP_BY_STEP',
    hook: 'HOW_TO',
    density: 'MEDIUM',
    items: 3,
    variants: [
      {
        name: 'staircase',
        regions: [title(170, 250), main('STAIRS', 80, 460, 840, 600), proof(1100, 150), cta(1280)],
      },
      {
        name: 'three-chapters',
        regions: [
          title(170, 250),
          main('CHAPTERS', 80, 460, 840, 520),
          proof(1020, 180),
          cta(1240),
        ],
      },
      {
        name: 'side-rail',
        regions: [
          title(170, 260),
          main('STEPS', 80, 470, 540, 710, 'ink'),
          proof(470, 710, 660, 260),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'TIMELINE',
    dominant: 'TIMELINE',
    archetype: 'PROGRESS_TRACKER',
    family: 'SAVINGS_CHALLENGE',
    hook: 'CHALLENGE',
    density: 'MEDIUM',
    items: 3,
    variants: [
      {
        name: 'alternating',
        regions: [
          title(170, 240),
          main('MILESTONES', 80, 450, 840, 620),
          proof(1110, 150),
          cta(1290),
        ],
      },
      {
        name: 'horizontal',
        regions: [
          title(170, 260),
          proof(470, 170),
          main('CHAPTERS', 80, 690, 840, 480, 'panel'),
          cta(1220),
        ],
      },
      {
        name: 'chronicle',
        regions: [
          title(170, 280, 80, 480),
          main('STEPS', 80, 490, 840, 580),
          proof(1110, 150),
          cta(1290),
        ],
      },
    ],
  },
  {
    name: 'PROGRESS_TRACKER',
    dominant: 'PROGRESS',
    archetype: 'PROGRESS_METER',
    family: 'INFOGRAPHIC',
    hook: 'BENEFIT',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'ring',
        regions: [title(170, 220), main('RING', 80, 430, 840, 590), proof(1060, 120), cta(1220)],
      },
      {
        name: 'checkpoint',
        regions: [
          title(170, 270),
          main('TRACK', 80, 480, 840, 340, 'ink'),
          proof(860, 320),
          cta(1220),
        ],
      },
      {
        name: 'half-page',
        regions: [
          title(170, 260),
          main('RING', 80, 470, 520, 640),
          proof(470, 640, 640, 280),
          cta(1170),
        ],
      },
    ],
  },
  {
    name: 'GOAL_THERMOMETER',
    dominant: 'PROGRESS',
    archetype: 'PROGRESS_METER',
    family: 'INFOGRAPHIC',
    hook: 'BENEFIT',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'vertical-goal',
        regions: [
          title(170, 250),
          main('THERMOMETER', 80, 460, 360, 720, 'ink'),
          proof(460, 720, 480, 440),
          cta(1220),
        ],
      },
      {
        name: 'wide-gauge',
        regions: [
          title(170, 290),
          proof(500, 150),
          main('TRACK', 80, 690, 840, 450, 'panel'),
          cta(1200),
        ],
      },
    ],
  },
  {
    name: 'STAT_DASHBOARD',
    dominant: 'STATS',
    archetype: 'STAT_GRID',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'HIGH',
    items: 0,
    variants: [
      {
        name: 'tiles',
        regions: [
          title(170, 220),
          main('STATS_GRID', 80, 430, 840, 590),
          proof(1060, 120),
          cta(1220),
        ],
      },
      {
        name: 'ledger',
        regions: [
          title(170, 250),
          main('STATS_ROWS', 80, 460, 840, 630),
          proof(1130, 110),
          cta(1290),
        ],
      },
      {
        name: 'featured-stat',
        regions: [
          title(170, 220),
          main('STATS_FEATURE', 80, 430, 840, 650),
          proof(1120, 120),
          cta(1290),
        ],
      },
    ],
  },
  {
    name: 'COMPARISON',
    dominant: 'COMPARISON',
    archetype: 'CADENCE_COMPARISON',
    family: 'COMPARISON',
    hook: 'COMPARISON',
    density: 'MEDIUM',
    items: 2,
    variants: [
      {
        name: 'versus',
        regions: [
          title(170, 260),
          main('COMPARE_COLUMNS', 80, 470, 840, 500),
          proof(1010, 180),
          cta(1230),
        ],
      },
      {
        name: 'stacked-options',
        regions: [
          title(170, 240),
          main('COMPARE_ROWS', 80, 450, 840, 620),
          proof(1110, 150),
          cta(1290),
        ],
      },
      {
        name: 'offset-choice',
        regions: [
          title(170, 260),
          main('COMPARE_OFFSET', 80, 470, 840, 620),
          proof(1130, 110),
          cta(1290),
        ],
      },
    ],
  },
  {
    name: 'PAYCHECK_PLAN',
    dominant: 'COMPARISON',
    archetype: 'PAYCHECK_CARD',
    family: 'COMPARISON',
    hook: 'COMPARISON',
    density: 'MEDIUM',
    items: 2,
    variants: [
      {
        name: 'pay-stubs',
        regions: [
          title(170, 250),
          main('COMPARE_ROWS', 80, 460, 600, 650, 'panel'),
          proof(460, 650, 720, 200),
          cta(1180),
        ],
      },
      {
        name: 'transfer-cards',
        regions: [
          title(170, 280),
          proof(490, 170),
          main('COMPARE_COLUMNS', 80, 700, 840, 450, 'ink'),
          cta(1210),
        ],
      },
    ],
  },
  {
    name: 'EQUATION_EXPLAINER',
    dominant: 'EQUATION',
    archetype: 'CALCULATOR_CARD',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'working',
        regions: [
          title(170, 260),
          main('EQUATION', 80, 470, 840, 460, 'ink'),
          proof(970, 210),
          cta(1220),
        ],
      },
      {
        name: 'margin-proof',
        regions: [
          title(170, 300),
          main('VALUE', 80, 510, 520, 630, 'panel'),
          proof(510, 630, 640, 280),
          cta(1200),
        ],
      },
      {
        name: 'answer-first',
        regions: [
          main('VALUE', 80, 170, 840, 420, 'ink'),
          title(630, 270),
          proof(940, 240),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'DECISION_TREE',
    dominant: 'DECISION',
    archetype: 'DECISION_TREE',
    family: 'PROBLEM_SOLUTION',
    hook: 'PROBLEM',
    density: 'MEDIUM',
    items: 3,
    variants: [
      {
        name: 'fork',
        regions: [
          title(170, 240),
          main('BRANCHES', 80, 450, 840, 620),
          proof(1110, 150),
          cta(1290),
        ],
      },
      {
        name: 'decision-rail',
        regions: [
          title(170, 250),
          main('STEPS', 80, 460, 840, 620, 'panel'),
          proof(1120, 110),
          cta(1270),
        ],
      },
    ],
  },
  {
    name: 'REFERENCE_CARD',
    dominant: 'CHECKLIST',
    archetype: 'CHECKLIST',
    family: 'CHECKLIST',
    hook: 'LIST',
    density: 'HIGH',
    items: 4,
    variants: [
      {
        name: 'field-guide',
        regions: [
          title(170, 280, 80, 520),
          main('CHECK_GRID', 80, 490, 840, 580, 'ink'),
          proof(1110, 150),
          cta(1290),
        ],
      },
      {
        name: 'desk-reference',
        regions: [
          title(170, 260),
          main('CHECKS', 80, 470, 560, 680, 'panel'),
          proof(470, 680, 680, 240),
          cta(1210),
        ],
      },
      {
        name: 'index-cards',
        regions: [
          title(170, 220),
          proof(430, 150),
          main('CHECK_GRID', 80, 620, 840, 560),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'RECEIPT_BREAKDOWN',
    dominant: 'STATS',
    archetype: 'STAT_GRID',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'HIGH',
    items: 0,
    variants: [
      {
        name: 'receipt',
        regions: [
          title(170, 270, 80, 500),
          main('STATS_ROWS', 180, 480, 640, 590, 'panel'),
          proof(1110, 150),
          cta(1290),
        ],
      },
      {
        name: 'annotated-ledger',
        regions: [
          title(170, 240),
          main('STATS_ROWS', 80, 450, 530, 730),
          proof(450, 730, 650, 270),
          cta(1220),
        ],
      },
      {
        name: 'summary-slip',
        regions: [
          title(170, 230),
          proof(440, 160),
          main('STATS_FEATURE', 80, 640, 840, 540),
          cta(1220),
        ],
      },
    ],
  },
  {
    name: 'EDITORIAL_MAGAZINE',
    dominant: 'QUESTION',
    archetype: 'QUESTION_CARD',
    family: 'CURIOSITY',
    hook: 'QUESTION',
    density: 'LOW',
    items: 0,
    variants: [
      {
        name: 'opening-spread',
        regions: [
          title(170, 470, 80, 840),
          main('QUESTION', 80, 680, 540, 500, 'ink'),
          proof(680, 500, 660, 260),
          cta(1220),
        ],
      },
      {
        name: 'lead-story',
        regions: [
          main('QUESTION', 80, 170, 840, 530, 'panel'),
          title(740, 240),
          proof(1020, 160),
          cta(1220),
        ],
      },
      {
        name: 'sidebar-feature',
        regions: [
          title(170, 260),
          main('QUESTION', 380, 470, 540, 710, 'ink'),
          proof(470, 710, 80, 260),
          cta(1220),
        ],
      },
    ],
  },
];
export const COMPOSITION_FAMILIES = FAMILIES.map((f) => f.name);
export const COMPOSITION_RECIPES: CompositionRecipe[] = FAMILIES.flatMap((f) =>
  f.variants.map((v) => ({
    grammarVersion: 'layout-grammar@v4' as const,
    id: `v4.quality.${f.name.toLowerCase()}.${v.name}`,
    compositionFamily: f.name,
    dominant: f.dominant,
    archetype: f.archetype,
    family: f.family,
    hook: f.hook,
    density: f.density,
    topology: `${f.name}.${v.name}`,
    typography:
      f.dominant === 'NUMBER'
        ? ('NUMBER_DISPLAY' as const)
        : f.dominant === 'QUESTION'
          ? ('EDITORIAL_HERO' as const)
          : ('UTILITY_SANS' as const),
    readingDirection: 'vertical' as const,
    regions: v.regions.map((r, i) => ({ ...r, order: i })),
    capacity: {
      headlineChars: [10, 65] as const,
      subtitleChars: [0, 100] as const,
      items: [f.items, f.items] as const,
      requiresPhoto: false as const,
      supportsPhoto: false as const,
    },
  })),
);
export type Part = {
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  index: number;
};
export function compositionParts(r: CompositionRecipe): Part[] {
  const b = r.regions.find((x) => x.role === 'dominant')!;
  const x = b.x + 24,
    y = b.y + 24,
    w = b.width - 48,
    h = b.height - 48;
  const part = (name: string, dx: number, dy: number, pw: number, ph: number, index = 0) => ({
    name,
    x: x + dx,
    y: y + dy,
    width: pw,
    height: ph,
    index,
  });
  switch (b.name) {
    case 'CHECK_GRID':
    case 'STATS_GRID':
      return Array.from({ length: 4 }, (_, i) =>
        part(
          b.name.startsWith('STAT') ? 'stat' : 'check',
          ((i % 2) * (w + 24)) / 2,
          (Math.floor(i / 2) * (h + 24)) / 2,
          (w - 24) / 2,
          (h - 24) / 2,
          i,
        ),
      );
    case 'CHECKS':
    case 'STATS_ROWS':
      return Array.from({ length: 4 }, (_, i) =>
        part(b.name === 'CHECKS' ? 'check' : 'stat', 0, (i * h) / 4, w, h / 4 - 16, i),
      );
    case 'STATS_FEATURE':
      return [
        part('stat', 0, 0, w, h * 0.43, 0),
        ...Array.from({ length: 3 }, (_, i) =>
          part('stat', (i * (w + 18)) / 3, h * 0.49, (w - 36) / 3, h * 0.51, i + 1),
        ),
      ];
    case 'STEPS':
      return Array.from({ length: 3 }, (_, i) => part('step', 0, (i * h) / 3, w, h / 3 - 20, i));
    case 'STAIRS':
      return Array.from({ length: 3 }, (_, i) =>
        part('step', i * w * 0.12, (i * h) / 3, w * (1 - i * 0.12), h / 3 - 20, i),
      );
    case 'MILESTONES':
      return Array.from({ length: 3 }, (_, i) =>
        part('step', i % 2 ? w * 0.25 : 0, (i * h) / 3, w * 0.75, h / 3 - 20, i),
      );
    case 'CHAPTERS':
      return Array.from({ length: 3 }, (_, i) =>
        part('step', (i * (w + 24)) / 3, 0, (w - 48) / 3, h, i),
      );
    case 'COMPARE_COLUMNS':
      return [
        part('item', 0, 0, (w - 24) / 2, h),
        part('item', (w + 24) / 2, 0, (w - 24) / 2, h, 1),
      ];
    case 'COMPARE_ROWS':
      return [
        part('item', 0, 0, w, (h - 24) / 2),
        part('item', 0, (h + 24) / 2, w, (h - 24) / 2, 1),
      ];
    case 'COMPARE_OFFSET':
      return [
        part('item', 0, 0, w * 0.68, h * 0.45),
        part('item', w * 0.2, h * 0.55, w * 0.8, h * 0.45, 1),
      ];
    case 'BRANCHES':
      return [
        part('item', w * 0.15, 0, w * 0.7, h * 0.35),
        part('item', 0, h * 0.5, w * 0.46, h * 0.5, 1),
        part('item', w * 0.54, h * 0.5, w * 0.46, h * 0.5, 2),
      ];
    default:
      return [part(b.name, 0, 0, w, h)];
  }
}
export function compositionGeometry(r: CompositionRecipe): Region[] {
  return [
    ...r.regions.filter((x) => x.role !== 'dominant'),
    ...compositionParts(r).map((p) => ({ ...p, role: 'dominant' as const, primitive: p.name })),
  ];
}
function text(value: string, max: number, min: number, font = FONT.sans) {
  return `<div data-fit-max="${max}" data-fit-min="${min}" style="width:100%;height:100%;font:700 ${max}px/1.28 ${font};overflow-wrap:normal;display:flex;align-items:center">${esc(value)}</div>`;
}
export function renderComposition(r: CompositionRecipe, s: CreativeSpec): string {
  const p = palette(s.palette);
  const partHtml = (part: Part) => {
    const b = r.regions.find((x) => x.role === 'dominant')!;
    let body: string;
    if (part.name === 'stat') {
      const stat = s.data.numbers?.[part.index];
      if (!stat) throw new Error('RECIPE_CAPACITY_FAIL: missing stat');
      body = `<div style="height:60%">${text(stat.value, 64, 32, FONT.display)}</div><div style="height:35%;margin-top:5%">${text(stat.label, 30, 24)}</div>`;
    } else if (['step', 'check', 'item'].includes(part.name)) {
      const value = s.data.items?.[part.index];
      if (!value) throw new Error('RECIPE_CAPACITY_FAIL: missing item');
      body =
        part.name === 'check'
          ? text('□ ' + value, 44, 28)
          : `${part.name === 'item' ? '' : `<div style="font:700 38px/1 ${FONT.sans};height:48px">${part.name === 'check' ? '□' : String(part.index + 1).padStart(2, '0')}</div>`}<div style="height:calc(100% - ${part.name === 'item' ? 0 : 48}px)">${text(value, part.name === 'item' ? 72 : 44, 28)}</div>`;
    } else if (['RING', 'TRACK', 'THERMOMETER'].includes(part.name)) {
      const progress = s.data.progress?.[0];
      if (!progress) throw new Error('RECIPE_CAPACITY_FAIL: missing progress');
      const percent = progress.percent;
      const shape =
        part.name === 'RING'
          ? `<svg viewBox="0 0 240 240" style="width:100%;height:70%"><circle cx="120" cy="120" r="90" fill="none" stroke="${p.panelBorder}" stroke-width="24"/><circle cx="120" cy="120" r="90" fill="none" stroke="${p.accent}" stroke-width="24" stroke-dasharray="${(Math.PI * 180 * percent) / 100} ${Math.PI * 180}" transform="rotate(-90 120 120)"/></svg>`
          : part.name === 'THERMOMETER'
            ? `<div style="height:70%;width:70px;border:4px solid currentColor;border-radius:40px;position:relative;margin:auto;overflow:hidden"><div style="position:absolute;bottom:0;width:100%;height:${percent}%;background:${p.accentSoft}"></div></div>`
            : `<div style="height:28%;margin-top:15%;background:${p.panelBorder};border-radius:12px;overflow:hidden"><div style="width:${percent}%;height:100%;background:${p.accent}"></div></div><div style="height:25%"></div>`;
      body =
        shape +
        `<div style="height:25%;margin-top:5%">${text(s.data.caption ?? progress.label, 36, 28)}</div>`;
    } else if (part.name === 'QUESTION') {
      body = text(s.data.caption ?? s.headline, 76, 40, FONT.display);
    } else {
      body = `<div style="height:65%">${text(s.data.bigValue ?? '', 144, 48, FONT.display)}</div><div style="height:30%;margin-top:5%">${text(s.data.caption ?? '', 38, 28)}</div>`;
    }
    const card = ['stat', 'step', 'item'].includes(part.name);
    return `<div data-region="${esc(part.name)}-${part.index}" data-qa="body" style="position:absolute;left:${part.x - b.x}px;top:${part.y - b.y}px;width:${part.width}px;height:${part.height}px;padding:16px;${card ? `background:${b.treatment === 'ink' ? p.panel : p.accentSoft};color:${p.ink};border-radius:12px;` : part.name === 'check' ? `border-bottom:2px solid ${p.panelBorder};` : ''}">${body}</div>`;
  };
  const sections = r.regions
    .map((b) => {
      const colors =
        b.treatment === 'ink'
          ? `background:${p.accentDeep};color:${p.onAccent};border-radius:18px;`
          : b.treatment === 'panel'
            ? `background:${p.bgAlt};border-radius:18px;`
            : b.treatment === 'rule'
              ? `border-top:3px solid ${p.accent};`
              : '';
      const body =
        b.role === 'dominant'
          ? compositionParts(r).map(partHtml).join('')
          : text(
              b.role === 'headline'
                ? s.headline
                : b.role === 'proof'
                  ? s.subtitle || s.data.caption || ''
                  : s.cta,
              b.role === 'headline' ? 76 : b.role === 'proof' ? 38 : 30,
              b.role === 'headline' ? 44 : b.role === 'proof' ? 28 : 26,
              b.role === 'headline' && r.typography === 'EDITORIAL_HERO' ? FONT.display : FONT.sans,
            );
      return `<section data-region="${b.name}" data-order="${b.order}" data-qa="${b.role === 'proof' ? 'content' : b.role === 'dominant' ? 'body' : b.role}" style="position:absolute;left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px;padding:${b.role === 'dominant' ? 0 : b.role === 'cta' ? 12 : 16}px;${colors}">${body}</section>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}html,body{width:1000px;height:1500px}body{background:${p.bg};color:${p.ink};font-family:${FONT.sans}}section{overflow:visible}</style></head><body data-composition="${r.compositionFamily}"><header style="position:absolute;left:80px;top:70px;display:flex;gap:16px;align-items:center;font-size:28px">${brandMarkSvg(p, 40)}<b>BudgetTrellis</b></header>${sections}<footer style="position:absolute;left:80px;top:1390px;font-size:22px">budgettrellis.com · Simple systems</footer></body></html>`;
}
