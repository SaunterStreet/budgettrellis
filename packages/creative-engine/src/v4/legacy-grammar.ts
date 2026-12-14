import { CANVAS, FONT, esc, palette, brandMarkSvg } from '../tokens';
import { fitText } from '../fitting';
import type { CreativeSpec, CreativeFamilyId, HookType } from '../types';

export const GRAMMAR_VERSION = 'layout-grammar@v4' as const;
export const DESIGN_VERSION = 'budgettrellis-tokens@v1';
export type Box = { x: number; y: number; width: number; height: number };
export type Region = Box & { role: 'headline' | 'dominant' | 'proof' | 'cta'; primitive: string };
export const DOMINANTS = [
  'NUMBER',
  'QUESTION',
  'STEPS',
  'CHECKLIST',
  'COMPARISON',
  'STATS',
  'TIMELINE',
  'PROGRESS',
  'EQUATION',
  'DECISION',
] as const;
export type Dominant = (typeof DOMINANTS)[number];
export interface LayoutRecipe {
  grammarVersion: typeof GRAMMAR_VERSION;
  id: string;
  archetype: string;
  dominant: Dominant;
  topology: string;
  density: 'LOW' | 'MEDIUM' | 'HIGH';
  typography: 'EDITORIAL_HERO' | 'UTILITY_SANS' | 'NUMBER_DISPLAY';
  family: CreativeFamilyId;
  hook: HookType;
  regions: Region[];
  capacity: {
    headlineChars: readonly [number, number];
    subtitleChars: readonly [number, number];
    items: readonly [number, number];
    requiresPhoto: false;
    supportsPhoto: false;
  };
}
const semantics: Record<Dominant, { archetype: string; family: CreativeFamilyId; hook: HookType }> =
  {
    NUMBER: { archetype: 'HERO_NUMBER', family: 'NUMBER_HOOK', hook: 'NUMBER' },
    QUESTION: { archetype: 'QUESTION_CARD', family: 'CURIOSITY', hook: 'QUESTION' },
    STEPS: { archetype: 'STEP_SEQUENCE', family: 'STEP_BY_STEP', hook: 'HOW_TO' },
    CHECKLIST: { archetype: 'CHECKLIST', family: 'CHECKLIST', hook: 'LIST' },
    COMPARISON: { archetype: 'CADENCE_COMPARISON', family: 'COMPARISON', hook: 'COMPARISON' },
    STATS: { archetype: 'STAT_GRID', family: 'CALCULATOR', hook: 'NUMBER' },
    TIMELINE: { archetype: 'PROGRESS_TRACKER', family: 'SAVINGS_CHALLENGE', hook: 'CHALLENGE' },
    PROGRESS: { archetype: 'PROGRESS_METER', family: 'INFOGRAPHIC', hook: 'BENEFIT' },
    EQUATION: { archetype: 'CALCULATOR_CARD', family: 'CALCULATOR', hook: 'NUMBER' },
    DECISION: { archetype: 'DECISION_TREE', family: 'PROBLEM_SOLUTION', hook: 'PROBLEM' },
  };
// Major region arrangements, not palette/padding permutations. Canvas coordinates.
const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
const TOPOLOGIES: Record<string, [Box, Box, Box]> = {
  poster: [box(90, 180, 820, 230), box(90, 450, 820, 560), box(90, 1050, 820, 190)],
  'proof-first': [box(90, 180, 820, 230), box(90, 730, 820, 490), box(90, 450, 820, 240)],
  'left-rail': [box(90, 180, 450, 340), box(580, 180, 330, 1060), box(90, 580, 450, 660)],
  'right-rail': [box(460, 180, 450, 340), box(90, 180, 330, 1060), box(460, 580, 450, 660)],
  'feature-left': [box(90, 180, 820, 230), box(90, 460, 480, 780), box(610, 460, 300, 780)],
  'feature-right': [box(90, 180, 820, 230), box(430, 460, 480, 780), box(90, 460, 300, 780)],
  'bottom-editorial': [box(90, 930, 820, 310), box(90, 180, 480, 690), box(610, 180, 300, 690)],
  'top-diptych': [box(90, 930, 820, 310), box(430, 180, 480, 690), box(90, 180, 300, 690)],
  'center-statement': [box(90, 580, 820, 270), box(90, 180, 820, 350), box(90, 900, 820, 340)],
  'question-sidebar': [box(90, 180, 340, 510), box(470, 180, 440, 510), box(90, 740, 820, 500)],
  'reference-footer': [box(90, 180, 820, 240), box(90, 470, 820, 340), box(90, 860, 820, 380)],
  'editorial-column': [box(90, 180, 400, 550), box(90, 780, 820, 460), box(540, 180, 370, 550)],
};
export const PRIMITIVES = [
  'BrandHeader',
  'HeroStatement',
  'HeroNumber',
  'QuestionHero',
  'StepList',
  'Checklist',
  'ComparisonColumns',
  'StatGrid',
  'MilestoneTrack',
  'ProgressRing',
  'Equation',
  'DecisionTree',
  'ProofList',
  'CTAButton',
  'Footer',
] as const;
/** Candidate registry. Certification is a separate explicit promotion step. */
export function generateRecipeCandidates(): LayoutRecipe[] {
  const out: LayoutRecipe[] = [];
  for (const dominant of DOMINANTS)
    for (const [topology, boxes] of Object.entries(TOPOLOGIES)) {
      const hero = boxes[1];
      // Multi-column data needs genuine width, not illegible miniature columns.
      if (['COMPARISON', 'STATS', 'DECISION'].includes(dominant) && hero.width < 440) continue;
      if (['STEPS', 'CHECKLIST', 'TIMELINE'].includes(dominant) && hero.height < 460) continue;
      const density = ['NUMBER', 'QUESTION', 'EQUATION', 'PROGRESS'].includes(dominant)
        ? 'LOW'
        : dominant === 'STATS' || dominant === 'CHECKLIST'
          ? 'HIGH'
          : 'MEDIUM';
      const itemCount = ['NUMBER', 'QUESTION', 'EQUATION', 'PROGRESS', 'STATS'].includes(dominant)
        ? 0
        : dominant === 'COMPARISON'
          ? 2
          : dominant === 'CHECKLIST'
            ? 4
            : 3;
      out.push({
        grammarVersion: GRAMMAR_VERSION,
        id: `v4.${dominant.toLowerCase()}.${topology}`,
        ...semantics[dominant],
        dominant,
        topology,
        density,
        typography:
          dominant === 'NUMBER'
            ? 'NUMBER_DISPLAY'
            : dominant === 'QUESTION'
              ? 'EDITORIAL_HERO'
              : 'UTILITY_SANS',
        regions: [
          { ...boxes[0], role: 'headline', primitive: 'HeroStatement' },
          { ...hero, role: 'dominant', primitive: dominant },
          { ...boxes[2], role: 'proof', primitive: 'ProofList' },
          { ...box(90, 1300, 820, 64), role: 'cta', primitive: 'CTAButton' },
        ],
        capacity: {
          headlineChars: [10, 55],
          subtitleChars: [0, 90],
          items: [itemCount, itemCount],
          requiresPhoto: false,
          supportsPhoto: false,
        },
      });
    }
  return out;
}
export const RAW_RECIPE_COMBINATIONS = DOMINANTS.length * Object.keys(TOPOLOGIES).length;
export const RECIPE_CANDIDATES = generateRecipeCandidates();
const byId = new Map(RECIPE_CANDIDATES.map((r) => [r.id, r]));
export function recipeById(id: string): LayoutRecipe {
  const recipe = byId.get(id);
  if (!recipe) throw new Error('NO_COMPATIBLE_RECIPE: unknown V4 recipe');
  return recipe;
}
/** Numeric geometry, role and primitive determine similarity; identity/color do not. */
export function recipeGeometrySimilarity(a: readonly Region[], b: readonly Region[]): number {
  const directional = (from: readonly Region[], to: readonly Region[]) => {
    let sum = 0,
      total = 0;
    for (const region of from) {
      const weight =
        region.role === 'dominant'
          ? 5 / from.filter((x) => x.role === 'dominant').length
          : region.role === 'headline'
            ? 2
            : region.role === 'proof'
              ? 1
              : 0.5;
      let best = 0;
      for (const peer of to.filter((x) => x.role === region.role)) {
        const ix = Math.max(
          0,
          Math.min(region.x + region.width, peer.x + peer.width) - Math.max(region.x, peer.x),
        );
        const iy = Math.max(
          0,
          Math.min(region.y + region.height, peer.y + peer.height) - Math.max(region.y, peer.y),
        );
        best = Math.max(
          best,
          (ix * iy) / (region.width * region.height + peer.width * peer.height - ix * iy),
        );
      }
      sum += weight * best;
      total += weight;
    }
    return total ? sum / total : 1;
  };
  return Math.round(((directional(a, b) + directional(b, a)) / 2) * 1e12) / 1e12;
}
export function validateRecipeCapacity(recipe: LayoutRecipe, spec: CreativeSpec): string[] {
  const errors: string[] = [];
  const c = recipe.capacity;
  if (spec.headline.length < c.headlineChars[0] || spec.headline.length > c.headlineChars[1])
    errors.push('headline capacity');
  if (spec.subtitle.length > c.subtitleChars[1]) errors.push('subtitle capacity');
  if (!spec.cta.trim() || spec.cta.length > 34) errors.push('CTA capacity');
  const n = spec.data.items?.length ?? 0;
  if (n < c.items[0] || n > c.items[1]) errors.push('item capacity');
  if (spec.data.backgroundImage) errors.push('unsupported photo');
  if (
    recipe.dominant === 'PROGRESS' &&
    (!spec.data.progress?.length ||
      spec.data.progress.some(
        (p) => !Number.isFinite(p.percent) || p.percent < 0 || p.percent > 100,
      ))
  )
    errors.push('verified progress checkpoint required');
  if (recipe.dominant === 'STATS' && (spec.data.numbers?.length ?? 0) !== 4)
    errors.push('four stats required');
  if (!spec.data.caption?.trim()) errors.push('dominant caption required');
  if (['NUMBER', 'EQUATION'].includes(recipe.dominant) && !spec.data.bigValue)
    errors.push('empty dominant value');
  if (spec.family !== recipe.family || spec.hookType !== recipe.hook)
    errors.push('grammar/hook mismatch');
  return errors;
}
function fitted(text: string, b: Box, max: number, min: number, font: string = FONT.sans): string {
  const fit = fitText(text, {
    maxWidth: b.width,
    maxHeight: b.height,
    font: { family: font, weight: 700 },
    maxFontSize: max,
    minFontSize: min,
    lineHeight: 1.16,
  });
  if (!fit.fits) throw new Error('RECIPE_CAPACITY_FAIL: minimum readable type does not fit');
  return `<div style="font:700 ${fit.fontSize}px/1.16 ${font}">${fit.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`;
}
interface PrimitivePart extends Box {
  content: 'value' | 'caption' | 'item' | 'stat' | 'ring' | 'step' | 'check' | 'arrow';
  index?: number;
}
/** Renderer and signature consume the SAME resolved child boxes. */
export function primitiveParts(r: LayoutRecipe): PrimitivePart[] {
  const region = r.regions.find((x) => x.role === 'dominant')!,
    w = region.width - 48,
    h = region.height - 48;
  const p = (
    content: PrimitivePart['content'],
    x: number,
    y: number,
    width: number,
    height: number,
    index?: number,
  ): PrimitivePart => ({
    content,
    x: x + region.x + 24,
    y: y + region.y + 24,
    width,
    height,
    index,
  });
  switch (r.dominant) {
    case 'NUMBER':
      return [p('value', 0, h * 0.28, w, h * 0.35), p('caption', 0, h * 0.7, w, h * 0.18)];
    case 'QUESTION':
      return [p('caption', w * 0.08, h * 0.1, w * 0.84, h * 0.8)];
    case 'EQUATION':
      return [p('caption', 0, 0, w, h * 0.38), p('value', 0, h * 0.5, w, h * 0.45)];
    case 'STEPS':
      return Array.from({ length: 3 }, (_, i) =>
        p('step', i % 2 ? w * 0.15 : 0, (i * h) / 3, w * 0.85, h / 3 - 16, i),
      );
    case 'CHECKLIST':
      return Array.from({ length: 4 }, (_, i) => p('check', 0, (i * h) / 4, w, h / 4 - 12, i));
    case 'COMPARISON':
      return [p('item', 0, 0, w * 0.47, h, 0), p('item', w * 0.53, 0, w * 0.47, h, 1)];
    case 'STATS':
      return Array.from({ length: 4 }, (_, i) =>
        p('stat', (i % 2) * w * 0.53, Math.floor(i / 2) * h * 0.53, w * 0.47, h * 0.47, i),
      );
    case 'TIMELINE':
      return Array.from({ length: 3 }, (_, i) =>
        p('step', w * (i / 3) * 0.35, h * (i / 3), w * 0.7, h / 3 - 22, i),
      );
    case 'PROGRESS': {
      const size = Math.min(w, h * 0.65);
      return [p('ring', (w - size) / 2, 0, size, size), p('caption', 0, h * 0.74, w, h * 0.26)];
    }
    case 'DECISION':
      return [
        p('item', w * 0.15, 0, w * 0.7, h * 0.3, 0),
        p('arrow', w * 0.45, h * 0.31, w * 0.1, h * 0.12),
        p('item', 0, h * 0.49, w * 0.46, h * 0.5, 1),
        p('item', w * 0.54, h * 0.49, w * 0.46, h * 0.5, 2),
      ];
  }
}
/** Includes actual card topology. Renaming a primitive or recoloring cannot add diversity. */
export function materialRegions(r: LayoutRecipe): Region[] {
  return [
    ...r.regions.filter((x) => x.role !== 'dominant'),
    ...primitiveParts(r).map((x) => ({ ...x, role: 'dominant' as const, primitive: 'geometry' })),
  ];
}
function dominantHtml(r: LayoutRecipe, s: CreativeSpec): string {
  const p = palette(s.palette),
    root = r.regions.find((x) => x.role === 'dominant')!;
  return primitiveParts(r)
    .map((part) => {
      const inner = { ...part, width: part.width - 24, height: part.height - 24 };
      let text = '';
      let body: string;
      if (part.content === 'value') text = s.data.bigValue ?? '';
      if (part.content === 'caption') text = s.data.caption ?? s.subtitle;
      if (part.content === 'item' || part.content === 'step' || part.content === 'check')
        text = s.data.items?.[part.index ?? 0] ?? '';
      if (part.content === 'step' && text) text = `${(part.index ?? 0) + 1}. ${text}`;
      if (part.content === 'check' && text) text = `□ ${text}`;
      if (part.content === 'stat') {
        const stat = s.data.numbers?.[part.index ?? 0];
        if (!stat) throw new Error('RECIPE_CAPACITY_FAIL: missing stat');
        body =
          fitted(stat.value, { ...inner, height: inner.height * 0.56 }, 52, 28) +
          `<div style="margin-top:12px">${fitted(stat.label, { ...inner, height: inner.height * 0.35 - 12 }, 28, 24)}</div>`;
      } else if (part.content === 'ring') {
        const percent = s.data.progress![Math.min(2, s.data.progress!.length - 1)]!.percent;
        body = `<svg width="${inner.width}" height="${inner.height}" viewBox="0 0 200 200"><circle cx="100" cy="100" r="80" fill="none" stroke="${p.panelBorder}" stroke-width="20"/><circle cx="100" cy="100" r="80" fill="none" stroke="${p.accent}" stroke-width="20" stroke-dasharray="${(Math.PI * 160 * percent) / 100} ${Math.PI * 160}" transform="rotate(-90 100 100)"/></svg>`;
      } else if (part.content === 'arrow') body = '<div style="font-size:32px">↓</div>';
      else if (text)
        body = fitted(
          text,
          inner,
          part.content === 'value'
            ? 126
            : part.content === 'caption'
              ? r.dominant === 'QUESTION'
                ? 70
                : 42
              : 44,
          part.content === 'value' ? 48 : 30,
          part.content === 'value' ? FONT.display : FONT.sans,
        );
      else throw new Error('RECIPE_CAPACITY_FAIL: empty dominant region');
      return `<div data-qa="${part.content === 'value' ? 'financial-value' : 'body'}" style="position:absolute;left:${part.x - root.x}px;top:${part.y - root.y}px;width:${part.width}px;height:${part.height}px;padding:12px;display:flex;flex-direction:column;justify-content:center;${part.content === 'step' ? `background:${p.accentSoft};border-left:10px solid ${p.accent};border-radius:10px;` : part.content === 'stat' ? `background:${p.accentDeep};color:${p.onAccent};border-radius:12px;` : part.content === 'item' ? `background:${p.bgAlt};border-top:10px solid ${p.accent};` : part.content === 'check' ? `border-bottom:3px solid ${p.panelBorder};` : r.dominant === 'QUESTION' ? `border-left:10px solid ${p.accent};` : ''}">${body}</div>`;
    })
    .join('');
}
/** Offline rendering also uses this exact function. Never downloads assets/fonts. */
export function renderRecipe(recipe: LayoutRecipe, spec: CreativeSpec): string {
  if (JSON.stringify(recipe) !== JSON.stringify(recipeById(recipe.id)))
    throw new Error('RECIPE_CAPACITY_FAIL: mutated recipe');
  const errors = validateRecipeCapacity(recipe, spec);
  if (errors.length) throw new Error(`RECIPE_CAPACITY_FAIL: ${errors.join(', ')}`);
  const p = palette(spec.palette);
  const regions = recipe.regions
    .map((r) => {
      const inner = { ...r, width: r.width - 48, height: r.height - 48 };
      const content =
        r.role === 'headline'
          ? fitted(
              spec.headline,
              inner,
              recipe.typography === 'EDITORIAL_HERO' ? 74 : 68,
              40,
              recipe.typography === 'EDITORIAL_HERO' ? FONT.display : FONT.sans,
            )
          : r.role === 'dominant'
            ? dominantHtml(recipe, spec)
            : r.role === 'proof'
              ? fitted(
                  spec.subtitle || spec.data.caption || 'Build a repeatable savings routine.',
                  inner,
                  38,
                  28,
                )
              : fitted(spec.cta, { ...r, width: r.width - 40, height: r.height - 12 }, 30, 26);
      return `<section data-qa="${r.role === 'dominant' ? 'body' : r.role === 'proof' ? 'content' : r.role}" style="position:absolute;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;padding:${r.role === 'cta' ? '6px 20px' : '24px'};display:flex;align-items:center;${r.role === 'dominant' ? '' : ''}${r.role === 'cta' ? `border-top:3px solid ${p.accent};` : ''}">${content}</section>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}html,body{width:${CANVAS.width}px;height:${CANVAS.height}px}body{position:relative;background:${p.bg};color:${p.ink};font-family:${FONT.sans}}section{overflow:visible}</style></head><body><header style="position:absolute;left:90px;top:80px;font-size:32px;display:flex;gap:18px;align-items:center">${brandMarkSvg(p, 48)}<b>BudgetTrellis</b></header>${regions}<footer style="position:absolute;left:90px;top:1390px;font-size:22px">budgettrellis.com · Simple systems</footer></body></html>`;
}
