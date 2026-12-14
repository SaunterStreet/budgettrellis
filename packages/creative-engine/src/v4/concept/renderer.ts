import { renderRelationshipScene } from './relational-scene';
/**
 * V4.3/V4.4 DESIGN PLAN RENDERER (deterministic).
 *
 * V4.3: turns a validated DesignPlan + certified palette into the standalone
 * 1000×1500 HTML page the Chromium renderer screenshot-QAs. Geometry comes
 * from the plan; fonts from the typography profile; colors from the palette.
 *
 * V4.4 Pinterest-native visual quality (additive):
 *  - MATERIALITY: sticky notes really fold and rotate, receipts really tear,
 *    spreadsheets really have tabs and a highlighted insight cell, dashboards
 *    lead with one giant KPI. The concept name is visually TRUE (checked by
 *    the materiality fidelity markers emitted here).
 *  - MODERN TOKENS: soft/paper/float shadows, radius family, hairlines —
 *    thin bordered rectangles are gone.
 *  - FEED-FIRST: body carries data-feed-gate/data-hook-kind; the render QA
 *    probe enforces feed-size hard gates (hook/hero/CTA readability, min
 *    text, hierarchy ratio). Every fixed font floor is 26px; anchors are
 *    marked .anchor for the probe and the critic.
 *  - QUALITY COUNTERS: border/label/row counts + fidelity are emitted for
 *    the deterministic click-intent critic.
 */
import { esc } from '../../tokens';
import { PALETTES } from '../../tokens';
import {
  factView,
  resolveCopy,
  typeProfileFor,
  compileConceptToPlan,
  type SemanticEntry,
  type FactView,
} from './compiler';
import { SHADOW, RADIUS, materialityFor } from './visual-profile';
import type { DesignNode, DesignPlan } from './design-plan';
import type { CreativeFactSheet } from '../../facts';
import type { Region } from '../grammar';
import type { SemanticManifest } from '../semantic-model';
import { parseConceptPlan, type ConceptPlan } from './schema';
import { deterministicArtDirection } from './art-direction';

export interface ConceptRender {
  html: string;
  regions: Region[];
  texts: string[];
  manifest: SemanticManifest;
  plan: DesignPlan;
  /** Deterministic style counters for the visual-quality critic. */
  quality: {
    borderCount: number;
    labelCount: number;
    tableRowCount: number;
    materialityFidelity: boolean;
  };
}

const px = (v: number, canvas: number) => Math.round(v * canvas);

interface Palette {
  bg: string;
  bgAlt: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accentDeep: string;
  accentSoft: string;
  panel: string;
  panelBorder: string;
  onAccent: string;
}

function paletteFor(id: string | undefined): Palette {
  const p = (id && PALETTES[id as keyof typeof PALETTES]) || PALETTES.sage!;
  return {
    bg: p.bg,
    bgAlt: p.bgAlt,
    ink: p.ink,
    inkSoft: p.inkSoft,
    accent: p.accent,
    accentDeep: p.accentDeep,
    accentSoft: p.accentSoft,
    panel: p.panel,
    panelBorder: p.panelBorder,
    onAccent: p.onAccent,
  };
}

const colorOf = (role: string | undefined, p: Palette): string | undefined => {
  if (!role) return undefined;
  const map: Record<string, string> = {
    bg: p.bg,
    bgAlt: p.bgAlt,
    ink: p.ink,
    inkSoft: p.inkSoft,
    accent: p.accent,
    accentDeep: p.accentDeep,
    accentSoft: p.accentSoft,
    panel: p.panel,
    panelBorder: p.panelBorder,
    onAccent: p.onAccent,
  };
  return map[role];
};

function qaMark(node: DesignNode): string {
  if (node.role === 'headline') return 'headline';
  if (node.role === 'cta') return 'cta';
  if (node.kind === 'NUMBER') return 'financial-value';
  if (node.role === 'dominant' || node.role === 'proof' || node.role === 'context') return 'body';
  return '';
}

function fontFamilyFor(
  typographyRole: string | undefined,
  type: ReturnType<typeof typeProfileFor>,
): string {
  switch (typographyRole) {
    case 'reader':
      return type.body;
    case 'numeric':
      return type.numeric;
    case 'label':
      return type.label;
    case 'mono':
      return "'Courier New','Liberation Mono',monospace";
    case 'annotation':
      return type.annotation;
    default:
      return type.display;
  }
}

const DEFAULT_FIT: Record<string, [number, number]> = {
  reader: [44, 40],
  display: [72, 32],
  numeric: [96, 40],
  label: [30, 26],
  body: [38, 26],
  mono: [34, 26],
  annotation: [34, 26],
};

export function renderDesignPlan(
  plan: DesignPlan,
  facts: CreativeFactSheet | null,
  paletteId: string | undefined,
  semantic: SemanticEntry[],
  concept?: ConceptPlan,
): ConceptRender {
  plan = concept ? deterministicArtDirection(plan) : plan;
  const p = paletteFor(paletteId);
  const type = typeProfileFor(plan.typography);
  // Nonnumeric source-bound artifacts have no financial context. Unbound tokens still throw.
  const view: FactView = facts
    ? factView(facts)
    : { display: {} as FactView['display'], value: {} };
  const parts: string[] = [];
  const regions: Region[] = [];
  const texts: string[] = [];
  const counters = { borderCount: 0, labelCount: 0, tableRowCount: 0 };
  const hookKind = concept?.primaryHookKind ?? 'STATEMENT';

  const background =
    plan.texture === 'DOT_MATRIX'
      ? `background:${p.bg};background-image:radial-gradient(${p.panelBorder} 1.4px, transparent 1.4px);background-size:26px 26px;`
      : `background:${p.bg};`;

  if (plan.texture === 'PAPER_RULED')
    parts.push(
      `<div aria-hidden="true" style="position:absolute;inset:0;background:repeating-linear-gradient(to bottom, transparent 0 46px, ${p.panelBorder} 46px 48px);opacity:.55"></div>`,
    );

  const sorted = [...plan.nodes].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  for (const nodeEntry of sorted) {
    if (
      nodeEntry.id === 'heroNumber' &&
      concept &&
      ['COMPARISON', 'DECISION'].includes(concept.topology)
    )
      continue;
    let node: DesignNode = nodeEntry;
    // The hero anchor must respect its column width; for NUMBER-led hooks the
    // feed gate enforces >=96px, so narrow columns are a planning problem.
    if (node.id === 'heroNumber' && hookKind !== 'NUMBER') {
      const estChars = Math.max(
        3,
        (node.text ?? '$0').replace(/\{fact:[a-z_]+\}/g, '$000.00').length,
      );
      const heroWidthFeasible = Math.max(56, Math.floor(px(node.box.w, 1000) / (estChars * 0.62)));
      const heroFitMax = Math.min(node.fitMax ?? 96, heroWidthFeasible);
      node = { ...node, fitMax: heroFitMax, fitMin: Math.min(node.fitMin ?? 40, heroFitMax) };
    }
    const x = px(node.box.x, 1000),
      y = px(node.box.y, 1500),
      w = px(node.box.w, 1000),
      h = px(node.box.h, 1500);
    const bg = colorOf(node.bgRole, p);
    const fg = colorOf(node.fgRole, p) ?? p.ink;
    const mark = qaMark(node);
    const border =
      node.border === 'thin'
        ? (counters.borderCount++, `box-shadow:${SHADOW.soft};`)
        : node.border === 'thick'
          ? (counters.borderCount++, `box-shadow:${SHADOW.paper};`)
          : node.border === 'dashed'
            ? (counters.borderCount++, `outline:2px dashed ${p.inkSoft};outline-offset:6px;`)
            : '';
    const rotate = node.rotate ? `transform:rotate(${node.rotate}deg);` : '';
    const vertical =
      node.variant === 'vertical' ? 'writing-mode:vertical-rl;letter-spacing:.3em;' : '';
    const fit = DEFAULT_FIT[node.typographyRole ?? 'body'] ?? DEFAULT_FIT.body!;
    // Wrap-capable copy is fitted by the in-browser probe WITH wrapping; the
    // nowrap CTA pill is width-clamped here. Height bound: one line of the
    // declared size must fit the box.
    const nowrap =
      node.role === 'cta' && node.variant && !['TEXT_LINE', 'ARROW_LED'].includes(node.variant);
    const longestLine = Math.max(1, ...(node.text ?? '').split('\n').map((line) => line.length));
    const widthClamp = nowrap
      ? Math.max(26, Math.floor((w - 90) / Math.max(1, longestLine * 0.62)))
      : Number.MAX_SAFE_INTEGER;
    const heightClamp = Math.max(26, Math.floor(h / 1.15));
    const fitMax = Math.min(node.fitMax ?? fit[0], widthClamp, heightClamp);
    const fitMin = Math.min(node.fitMin ?? fit[1], fitMax);
    const tracking = node.tracking ? `letter-spacing:${node.tracking}em;` : '';
    const textTransform = node.caseTransform === 'upper' ? 'text-transform:uppercase;' : '';
    const lineHeight = node.lineHeight ? `line-height:${node.lineHeight};` : '';
    const italic =
      node.typographyRole === 'annotation' &&
      node.role !== 'cta' &&
      [
        'MINIMAL_HEADLINE',
        'WORKSHEET_HIERARCHY',
        'OVERSIZED_QUESTION',
        'MAGAZINE_HIERARCHY',
        'EDITORIAL_SERIF',
      ].includes(plan.typography)
        ? 'font-style:italic;'
        : '';

    if (node.kind === 'RULE') {
      parts.push(
        `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${Math.max(h, 3)}px;background:${bg ?? p.accent};${rotate}"></div>`,
      );
      continue;
    }
    if (node.kind === 'STICKY_NOTE') {
      parts.push(
        `<div class="note-fold" aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${bg ?? p.accentSoft};border-radius:4px;box-shadow:${SHADOW.paper};${rotate}"><span style="position:absolute;right:0;bottom:0;width:0;height:0;border-style:solid;border-width:0 0 18px 18px;border-color:transparent transparent rgba(20,28,24,.16) transparent"></span></div>`,
      );
      continue;
    }
    if (node.kind === 'PANEL' && node.variant === 'dot-matrix') continue;
    if (node.kind === 'PANEL') {
      parts.push(
        `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${bg ?? p.bgAlt};${border}${rotate}"></div>`,
      );
      continue;
    }
    if (node.kind === 'PAPER_REGION') {
      const sheet =
        node.variant === 'worksheet'
          ? `background:${bg ?? p.bgAlt};border-radius:${RADIUS.md};box-shadow:${SHADOW.paper};`
          : `background:${bg ?? p.bgAlt};border-radius:${RADIUS.lg};box-shadow:${SHADOW.paper};`;
      if (!node.items?.length) {
        parts.push(
          `<div aria-hidden="true" data-v45-node="${node.kind}" data-v45-role="${node.role}" data-v45-intentional="material-background" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${sheet}${rotate}"></div>`,
        );
        continue;
      }
      const items = node.items;
      const n = Math.max(1, items?.length ?? 1);
      const rowH = Math.floor(h / n);
      const maxLen = Math.max(
        4,
        ...(items ?? []).map((it) => Math.max((it.label ?? '').length, (it.value ?? '').length)),
      );
      const colW = Math.floor((w - 20) / n);
      // Three field treatments, narrowest-safe first: horizontal columns when
      // each column holds the widest field; stacked two-line rows when the
      // per-row budget fits 26px twice; otherwise single-line form rows.
      const compact = h < n * 92 && colW >= maxLen * 17 + 26;
      const stacked = !compact && rowH >= 88;
      const rowInner = Math.max(30, rowH - 14);
      const itemFont = Math.max(36, Math.min(46, Math.floor(Math.min(w / 4.5, rowInner * 0.5))));
      const labelSize = Math.max(26, Math.min(30, Math.floor(rowInner * 0.32)));
      const itemRows = items
        ?.map((item) =>
          compact
            ? `<div style="display:inline-block;vertical-align:top;width:${Math.floor(100 / n)}%;height:100%;padding:8px 10px;border-right:2px solid ${p.panelBorder};font-family:${fontFamilyFor(node.typographyRole, type)};white-space:nowrap"><span style="display:block;font-size:26px;line-height:1.05;letter-spacing:.05em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="display:block;margin-top:5px;font-size:36px;line-height:1.05;font-weight:700;color:${p.ink}">${esc(resolveCopy(item.value ?? '', view))}</span></div>`
            : stacked
              ? `<div style="display:flex;flex-direction:column;justify-content:center;gap:6px;height:${rowH}px;padding:6px 14px;border-bottom:2px solid ${p.panelBorder};font-family:${fontFamilyFor(node.typographyRole, type)}"><span style="font-size:${labelSize}px;line-height:1.2;letter-spacing:.08em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="font-size:${itemFont}px;line-height:1.2;font-weight:700;color:${p.ink}">${esc(resolveCopy(item.value ?? '', view))}</span></div>`
              : `<div style="display:flex;justify-content:space-between;align-items:center;height:${rowH}px;padding:0 14px;border-bottom:2px solid ${p.panelBorder};font-family:${fontFamilyFor(node.typographyRole, type)};white-space:nowrap"><span style="font-size:26px;line-height:1.05;letter-spacing:.08em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="font-size:36px;line-height:1.05;font-weight:700;color:${p.ink}">${esc(resolveCopy(item.value ?? '', view))}</span></div>`,
        )
        .join('');
      parts.push(
        `<section data-region="${node.id}" data-v45-node="${node.kind}" data-v45-role="${node.role}" data-qa="body" class="content" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${sheet}${rotate}padding:8px 10px;overflow:hidden;display:flex;flex-direction:${compact ? 'row' : 'column'};${compact ? 'align-items:stretch;' : 'justify-content:center;'}">${itemRows}</section>`,
      );
      continue;
    }
    if (node.kind === 'RECEIPT_REGION') {
      const paper = bg ?? p.bg;
      parts.push(
        `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px">` +
          `<div class="tear-bottom" style="position:absolute;inset:0;background:linear-gradient(to bottom,${paper},${paper} 96%);box-shadow:${SHADOW.paper};clip-path:polygon(0 0,100% 0,100% calc(100% - 12px),96% 100%,92% calc(100% - 12px),88% 100%,84% calc(100% - 12px),80% 100%,76% calc(100% - 12px),72% 100%,68% calc(100% - 12px),64% 100%,60% calc(100% - 12px),56% 100%,52% calc(100% - 12px),48% 100%,44% calc(100% - 12px),40% 100%,36% calc(100% - 12px),32% 100%,28% calc(100% - 12px),24% 100%,20% calc(100% - 12px),16% 100%,12% calc(100% - 12px),8% 100%,4% calc(100% - 12px),0 100%)"></div>` +
          `<div style="position:absolute;left:0;right:0;top:-10px;height:10px;background:radial-gradient(circle at 10px 10px, transparent 9px, ${paper} 10px);background-size:36px 10px"></div></div>`,
      );
      continue;
    }
    if (node.kind === 'SPREADSHEET_REGION') {
      const topMasthead = false; // V6: the tabs ARE the material — always show them.
      const tabs = ['A', 'B', 'C', 'D']
        .map(
          (t, i) =>
            `<div class="sheet-tab" style="display:flex;align-items:center;justify-content:center;width:64px;height:40px;margin-right:6px;border-radius:10px 10px 0 0;background:${i === 0 ? p.accentSoft : p.bgAlt};border:2px solid ${p.panelBorder};border-bottom:none;box-shadow:${SHADOW.soft};font-family:${type.label};font-weight:700;font-size:26px;color:${i === 0 ? p.accentDeep : p.inkSoft}">${t}</div>`,
        )
        .join('');
      parts.push(
        `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px">` +
          (topMasthead
            ? ''
            : `<div style="position:absolute;left:0;right:0;top:26px;z-index:12;display:flex;justify-content:flex-end;padding-right:${Math.round(w * 0.08)}px">${tabs}</div>`) +
          `<div class="sheet-grid" style="position:absolute;inset:0;background:${p.bgAlt};border-radius:${RADIUS.md};box-shadow:${SHADOW.paper};overflow:hidden">` +
          `<div style="position:absolute;inset:0;background-image:linear-gradient(to right,${p.panelBorder} 1px,transparent 1px),linear-gradient(to bottom,${p.panelBorder} 1px,transparent 1px);background-size:${Math.round(w / 5)}px ${Math.round(h / 14)}px;opacity:.55"></div></div></div>`,
      );
      continue;
    }
    if (node.kind === 'COLLAGE_REGION') {
      parts.push(
        `<div aria-hidden="true" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${p.bgAlt};box-shadow:0 12px 40px rgba(0,0,0,.10);${rotate}"></div>`,
      );
      const tape = (tx: number, ty: number, r: number) =>
        `<div aria-hidden="true" style="position:absolute;left:${tx}px;top:${ty}px;width:96px;height:30px;background:${p.accentSoft};opacity:.9;transform:rotate(${r}deg)"></div>`;
      if (node.variant === 'four-tape')
        parts.push(tape(x + w / 2 - 48, y - 12, -3), tape(x + w / 2 - 48, y + h - 16, 2));
      else parts.push(tape(x + 40, y - 14, -4), tape(x + w - 150, y + h - 14, 3));
      continue;
    }

    // Text-bearing primitives
    const font = fontFamilyFor(node.typographyRole, type);
    const weight =
      node.typographyRole === 'label'
        ? 700
        : node.typographyRole === 'display'
          ? type.displayWeight
          : ['annotation', 'reader'].includes(node.typographyRole ?? '')
            ? 400
            : 700;
    const contentStyle = `width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;font-family:${font};font-weight:${weight};color:${fg};text-align:${node.align ?? 'left'};${tracking}${textTransform}${lineHeight}${italic}${node.fgRole ? '' : node.emphasis === 3 ? `color:${p.accentDeep};` : node.emphasis !== undefined && node.emphasis <= 1 ? `color:${p.inkSoft};` : ''}`;
    const openSection = `<section data-region="${node.id}" data-v45-node="${node.kind}" data-v45-role="${node.role}"${mark ? ` data-qa="${mark}"` : ''} class="${(node.role === 'context' || node.role === 'proof' ? 'content ' : '') + (node.id === 'heroNumber' || node.variant === 'scene-anchor' || node.variant === 'scene-total' ? 'anchor' : '')}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${border}${rotate}${vertical}${bg ? `background:${bg};` : ''}z-index:${10 + (node.z ?? 0)}">`;
    const fitDiv = (text: string, max: number, min: number, extra = '') =>
      // Pre-composed semantic line breaks (headline A-or-B integrity) render
      // as real breaks; copy without \n wraps naturally as before.
      `<div data-fit-max="${max}" data-fit-min="${min}" style="${contentStyle}${text.includes('\n') ? 'white-space:pre-line;' : ''}${extra}">${esc(resolveCopy(text, view))}</div>`;

    // V6 markup layer: the one number that matters gets the hand-drawn
    // underline — the signature move of strong finance creators.
    const heroUnderline =
      node.id === 'heroNumber'
        ? `<svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none" style="position:absolute;${node.align === 'right' ? 'right:2%' : node.align === 'center' ? 'left:50%;transform:translateX(-50%)' : 'left:2%'};width:72%;bottom:${Math.round(h * 0.02)}px;height:${Math.max(10, Math.round(h * 0.028))}px;overflow:visible"><path d="M 2 6 C 26 9, 52 3, 74 5 C 86 6, 94 4, 98 5" fill="none" stroke="${p.accent}" stroke-width="4.5" stroke-linecap="round" opacity="0.85"/></svg>`
        : '';
    if (node.text && !node.items?.length && node.kind !== 'QUOTE') {
      const resolvedText = resolveCopy(node.text, view);
      texts.push(resolvedText);
      regions.push({
        x,
        y,
        width: w,
        height: h,
        role: node.role === 'headline' ? 'headline' : node.role === 'cta' ? 'cta' : 'dominant',
        primitive: node.id,
      });
      if (
        node.role === 'cta' &&
        node.variant &&
        !['TEXT_LINE', 'ARROW_LED'].includes(node.variant)
      ) {
        // CTA as the single high-contrast action element: filled accent pill.
        counters.labelCount++;
        const pillFont = Math.max(
          30,
          Math.min(fitMax, Math.floor((w - 150) / Math.max(5, resolvedText.length * 0.62))),
        );
        parts.push(
          openSection +
            `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:12px;background:${node.variant === 'CORNER_TAB' ? p.ink : p.accent};border-radius:${RADIUS.pill};box-shadow:${SHADOW.float};padding:0 30px">` +
            `<span style="font-family:${type.label};font-weight:700;font-size:${pillFont}px;line-height:1.05;letter-spacing:.06em;text-transform:uppercase;color:${p.onAccent};white-space:nowrap">${esc(resolvedText)}</span>` +
            `<span aria-hidden="true" style="font-family:${type.label};font-weight:700;font-size:${Math.max(28, pillFont - 2)}px;color:${p.onAccent}">→</span></div></section>`,
        );
        continue;
      }
      if (node.role === 'cta') counters.labelCount++;
      if (node.typographyRole === 'label') counters.labelCount++;
      let headlineMarkup: string | null = null;
      if (
        node.role === 'headline' &&
        concept?.angle === 'MYTH_FACT' &&
        node.text.startsWith('Myth:')
      ) {
        // V6 markup layer: the myth phrase gets struck through — the visual
        // debunk the concept promises but never delivered.
        const rest = node.text.slice('Myth:'.length);
        const fitAttrs = `data-fit-max="${fitMax}" data-fit-min="${fitMin}"`;
        headlineMarkup = `<div ${fitAttrs} style="${contentStyle}"><span>Myth:&nbsp;</span><span style="text-decoration:line-through;text-decoration-color:${p.accent};text-decoration-thickness:0.14em">${esc(rest)}</span></div>`;
      }
      const fitted = headlineMarkup ?? fitDiv(node.text, fitMax, fitMin);
      const visibleAnchor =
        node.variant === 'scene-anchor'
          ? fitted.replace('<div ', '<div class="anchor" data-scene-number="true" ')
          : fitted;
      parts.push(openSection + visibleAnchor + heroUnderline + '</section>');
      continue;
    }

    // Source-bound artifact prose uses bounded chunks to preserve complete numeric sentences.
    if (node.kind === 'NUMBER' && node.variant === 'artifact-source-copy') {
      const value = resolveCopy((node.items ?? []).map((item) => item.value ?? '').join(''), view);
      texts.push(value);
      parts.push(openSection + fitDiv(value, fitMax, fitMin) + '</section>');
      regions.push({
        x,
        y,
        width: w,
        height: h,
        role: node.role === 'dominant' ? 'dominant' : 'proof',
        primitive: node.id,
      });
      continue;
    }
    if (node.kind === 'NUMBER' && node.variant === 'scene-total' && node.items?.length === 1) {
      const value = resolveCopy(node.items[0]!.value ?? '', view);
      texts.push(value);
      parts.push(
        openSection +
          fitDiv(value, fitMax, fitMin).replace(
            '<div ',
            '<div class="anchor" data-scene-number="true" ',
          ) +
          '</section>',
      );
      regions.push({ x, y, width: w, height: h, role: 'dominant', primitive: node.id });
      continue;
    }
    const items = node.items ?? [];
    const inner: string[] = [];
    const pushText = (value: string) => {
      const resolved = resolveCopy(value, view);
      texts.push(resolved);
      return resolved;
    };

    switch (node.kind) {
      case 'TABLE': {
        counters.tableRowCount = items.length;
        const totalIndex = items.findIndex((it) => it.semanticRole === 'TOTAL');
        const bodyItems = totalIndex >= 0 ? items.slice(0, totalIndex) : items;
        const previewItems =
          node.variant === 'receipt-preview' && bodyItems.length === 1
            ? ['JAN', 'APR', 'JUL', 'OCT'].map((label) => ({ ...bodyItems[0]!, label }))
            : bodyItems;
        const total = totalIndex >= 0 ? items[totalIndex] : null;
        const rowH = Math.max(
          26,
          Math.floor(
            (h - (total ? Math.min(120, h * 0.34) : 0)) / Math.max(1, previewItems.length),
          ),
        );
        const fontSize = Math.max(26, Math.min(30, rowH - 4));
        const rows = previewItems.map((item) => {
          const value = pushText(item.value ?? '');
          // V5.2 feed ladder: the row value IS the proof (>=36px => ~8.5px at
          // feed); the label is metadata and stays at the 26px floor.
          const proofSize = Math.max(
            36,
            Math.min(46, Math.floor((w * 0.55) / Math.max(4, value.length * 0.62)), rowH - 6),
          );
          return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;height:${rowH}px;border-bottom:2px dotted ${p.inkSoft};opacity:.92"><span style="font-family:${font};font-size:${fontSize}px;font-weight:400;letter-spacing:.04em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="font-family:${font};font-size:${proofSize}px;font-weight:700;white-space:nowrap">${esc(value)}</span></div>`;
        });
        if (total) {
          const totalValue = pushText(total.value ?? '');
          const totalSize = Math.max(
            44,
            Math.min(110, Math.floor((w - 60) / Math.max(3, totalValue.length * 0.62))),
          );
          rows.push(
            `<div class="receipt-total anchor" style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:14px;padding-top:10px;border-top:3px solid ${p.ink}"><span style="font-family:${font};font-size:34px;font-weight:700;letter-spacing:.1em;text-transform:uppercase">Total</span><span style="font-family:${font};font-size:${totalSize}px;font-weight:700;line-height:1;white-space:nowrap">${esc(totalValue)}</span></div>`,
          );
        }
        inner.push(...rows);
        break;
      }
      case 'CARD': {
        const cells = items.map((item) => {
          const value = pushText(item.value ?? '');
          const periods =
            item.cadence === 'MONTHLY'
              ? view.display['monthly_periods']
              : view.display['biweekly_periods'];
          const colW = Math.max(140, Math.floor(w / 2) - 40);
          const valueSize = Math.max(
            34,
            Math.min(
              hookKind === 'NUMBER' ? 64 : 40,
              Math.floor(colW / Math.max(4, value.length * 0.62)),
            ),
          );
          return `<div class="branch-panel" style="flex:1;display:flex;flex-direction:column;gap:10px;justify-content:center;align-items:center;background:${item.cadence === 'BIWEEKLY' ? p.accentSoft : p.panel};border-radius:${RADIUS.lg};box-shadow:${SHADOW.soft};padding:24px 16px"><div style="font-family:${type.label};font-weight:700;font-size:26px;text-transform:uppercase;letter-spacing:.12em;color:${p.accentDeep}">${esc(item.label ?? '')}</div><div style="font-family:${type.numeric};font-weight:700;font-size:${valueSize}px;line-height:1;letter-spacing:-.02em">${esc(value)}</div><div style="font-family:${type.body};font-weight:400;font-size:26px;color:${p.inkSoft}">${esc(periods ?? '')} transfers a year</div></div>`;
        });
        inner.push(
          `<div style="display:flex;gap:16px;width:100%;height:100%;align-items:stretch">${cells.join(`<div style="align-self:center;font-family:${type.display};font-weight:700;font-size:40px;color:${p.inkSoft}">vs</div>`)}</div>`,
        );
        break;
      }
      case 'GRID': {
        if (node.variant === 'giant-kpi') {
          const [hero, ...chips] = items;
          const heroValue = hero ? pushText(hero.value ?? '') : '';
          const heroSize = Math.max(
            96,
            Math.min(152, Math.floor((w - 40) / Math.max(3, heroValue.length * 0.62))),
          );
          const chipHtml = chips
            .map((item) => {
              const value = pushText(item.value ?? '');
              const chipValueSize = Math.max(
                40,
                Math.min(60, Math.floor((w - 80) / Math.max(4, value.length * 0.62))),
              );
              return `<div style="display:flex;align-items:baseline;gap:14px;padding:10px 0"><span style="font-family:${type.label};font-weight:700;font-size:28px;letter-spacing:.1em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="font-family:${type.numeric};font-weight:700;font-size:${chipValueSize}px;line-height:1;white-space:nowrap">${esc(value)}</span></div>`;
            })
            .join('');
          inner.push(
            `<div class="giant-kpi anchor" style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;gap:18px">` +
              (hero
                ? `<div><div style="font-family:${type.numeric};font-weight:700;font-size:${heroSize}px;line-height:.98;letter-spacing:-.02em">${esc(heroValue)}</div><div style="font-family:${type.label};font-weight:700;font-size:30px;letter-spacing:.14em;text-transform:uppercase;color:${p.accentDeep};margin-top:8px">${esc(hero.label ?? '')}</div></div>`
                : '') +
              `<div style="border-top:2px solid ${p.panelBorder};padding-top:6px">${chipHtml}</div></div>`,
          );
          break;
        }
        // V6 artifact ownership: when the material is a spreadsheet, the
        // values live IN cells — hairline grid borders, square corners, one
        // accent-highlighted insight cell — not in floating cards.
        const gridMaterial = plan.texture === 'SPREADSHEET_GRID';
        const cells = items.map((item, i) => {
          const value = pushText(item.value ?? '');
          const valueSize = Math.max(
            34,
            Math.min(64, Math.floor((w - 60) / Math.max(4, value.length * 0.62))),
          );
          const highlight = i === 0;
          const material = gridMaterial
            ? `background:${highlight ? p.accentSoft : p.panel};border:2px solid ${p.panelBorder};border-radius:0;`
            : `background:${highlight ? p.accentSoft : p.panel};border-radius:${RADIUS.md};box-shadow:${SHADOW.soft};`;
          return `<div class="${highlight ? 'insight-cell' : ''}" style="flex:1;display:flex;flex-direction:column;gap:10px;justify-content:center;${material}padding:24px 20px"><div style="font-family:${type.label};font-weight:700;font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:${highlight ? p.accentDeep : p.inkSoft}">${esc(item.label ?? '')}</div><div style="font-family:${type.numeric};font-weight:700;font-size:${valueSize}px;line-height:1">${esc(value)}</div></div>`;
        });
        inner.push(
          `<div style="display:flex;flex-direction:column;gap:14px;width:100%;height:100%;justify-content:center">${cells.join('')}</div>`,
        );
        break;
      }
      case 'CHECKLIST': {
        const rowH = Math.max(34, Math.floor(h / Math.max(1, items.length)));
        // Narrow columns wrap long items — the font must come from the WIDTH
        // budget (at the 26px floor) and rows must grow to their wrapped
        // height, or adjacent rows collide.
        const checklistTextW = Math.max(120, w - 48);
        const checklistMaxLen = Math.max(8, ...items.map((i) => (i.label ?? '').length));
        const widthFit = Math.floor(checklistTextW / (checklistMaxLen * 0.62));
        // V5.2 feed ladder: checklist items are the mechanism — proof tier.
        const labelSize = Math.max(36, Math.min(40, rowH - 8, widthFit));
        const sticky = plan.texture === 'STICKY_NOTES';
        const rows = items.map((item, i) => {
          const label = pushText(item.label ?? '');
          if (sticky) {
            // Rotation makes wrapped-line client rects overlap in narrow rails
            // — only tilt rows whose text fits on one line.
            const narrowRail = w < 0.3 * 1000;
            const rotation = narrowRail ? 0 : [-2.5, 1.8, -1.2, 2.2, -1.8][i % 5]!;
            const noteW = Math.max(0.86, Math.min(1, 0.94 - (i % 2) * 0.08));
            return `<div class="note-fold" style="position:relative;width:${Math.round(noteW * 100)}%;min-height:${Math.min(rowH, Math.max(56, labelSize * 1.6))}px;background:${i % 2 ? p.accentSoft : p.panel};border-radius:6px;box-shadow:${SHADOW.paper};transform:rotate(${rotation}deg);margin:${i % 2 ? '0 0 0 auto' : '0 auto 0 0'};padding:0 22px 0 18px;display:flex;align-items:center;gap:14px"><span aria-hidden="true" style="position:absolute;right:0;bottom:0;width:0;height:0;border-style:solid;border-width:0 0 16px 16px;border-color:transparent transparent rgba(20,28,24,.14) transparent"></span><span style="flex:none;width:30px;height:30px;border-radius:999px;background:transparent;box-shadow:inset 0 0 0 3px ${p.accent};display:flex;align-items:center;justify-content:center;color:${p.onAccent};font-family:${type.label};font-weight:700;font-size:26px">${i + 1}</span><span style="font-family:${type.body};font-weight:500;font-size:${labelSize}px;line-height:1.3">${esc(label)}</span></div>`;
          }
          return `<div style="display:flex;align-items:center;gap:16px;min-height:${Math.min(rowH, Math.max(56, labelSize * 1.6))}px"><span style="flex:none;width:32px;height:32px;border-radius:999px;box-shadow:inset 0 0 0 3px ${p.accent};background:transparent;display:flex;align-items:center;justify-content:center;color:${p.onAccent};font-family:${type.label};font-weight:700;font-size:26px">${i + 1}</span><span style="font-family:${type.body};font-weight:400;font-size:${labelSize}px;line-height:1.2">${esc(label)}</span></div>`;
        });
        inner.push(
          `<div style="display:flex;flex-direction:column;justify-content:space-evenly;width:100%;height:100%">${rows.join('')}</div>`,
        );
        break;
      }
      case 'STEP': {
        const rows = items.map((item, i) => {
          const label = pushText(item.label ?? '');
          const value = pushText(item.value ?? '');
          const last = i === items.length - 1;
          const rowH = Math.max(56, Math.floor(h / Math.max(1, items.length)));
          const columnW = w - 110;
          // label + sub (line-height 1.12) must fit the row with margin.
          const rowFontBudget = Math.floor((rowH - 14) / 2.1);
          // 0.66 glyphs/px estimate: wrapping here overflows the fixed row.
          const labelSize = Math.max(
            26,
            Math.min(34, rowFontBudget, Math.floor(columnW / Math.max(5, label.length * 0.66))),
          );
          const subSize = Math.max(
            34,
            Math.min(
              42,
              labelSize + 12,
              rowFontBudget,
              Math.floor(columnW / Math.max(5, value.length * 0.66)),
            ),
          );
          const lastSize = Math.max(
            labelSize,
            Math.min(64, Math.floor(columnW / Math.max(4, value.length * 0.62))),
          );
          // V5.2 feed hierarchy: when a row cannot host label + value at the
          // floors, the label (metadata) disappears — the numbered badge and
          // the fact value carry the step at feed size.
          const compactStep = rowH < 34 * 1.2 + 26 * 1.2 + 14;
          const stepBody = compactStep
            ? `<span class="${last ? 'anchor' : ''}" style="display:block;font-family:${type.annotation};font-weight:${last ? 700 : 400};font-size:${Math.max(34, Math.min(last ? 64 : 42, Math.floor(columnW / Math.max(4, value.length * 0.66))))}px;line-height:1.2;${last ? `color:${p.accentDeep};white-space:nowrap;` : `color:${p.ink};font-weight:700;`}">${esc(value)}</span>`
            : `<span style="flex:1"><span style="display:block;font-family:${type.body};font-weight:700;font-size:${labelSize}px;line-height:1.2;color:${p.ink}">${esc(label)}</span><span class="${last ? 'anchor' : ''}" style="display:block;font-family:${type.annotation};font-weight:${last ? 700 : 400};font-size:${last ? lastSize : subSize}px;line-height:1.2;${last ? `color:${p.accentDeep};white-space:nowrap;` : `color:${p.inkSoft};`}${last ? 'white-space:nowrap;' : ''}">${esc(value)}</span></span>`;
          return `<div class="step-badge" style="display:flex;align-items:center;gap:20px;height:${rowH}px;${node.variant === 'diagonal' ? `margin-left:${i * 26}px;` : ''}"><span style="flex:none;width:64px;height:64px;border-radius:999px;background:${last ? p.accent : p.ink};color:${p.onAccent};box-shadow:${SHADOW.soft};display:flex;align-items:center;justify-content:center;font-family:${type.numeric};font-weight:700;font-size:32px">${String(i + 1).padStart(2, '0')}</span>${compactStep ? `<span style="flex:1">${stepBody}</span>` : stepBody}</div>`;
        });
        inner.push(...rows);
        break;
      }
      case 'TIMELINE': {
        const valueH = Math.floor(h * 0.34),
          dotH = 18,
          labelH = Math.floor(h * 0.26);
        const colW = Math.floor(w / Math.max(1, items.length)) - 14;
        const marks = items.map((item, i) => {
          const label = pushText(item.label ?? '');
          const value = pushText(item.value ?? '');
          const last = i === items.length - 1;
          const labelFont = Math.max(
            24,
            Math.min(26, Math.floor(colW / Math.max(4, label.length * 0.68))),
          );
          return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;overflow:hidden"><span class="${last ? 'anchor' : ''}" style="height:${valueH}px;display:flex;align-items:flex-end;font-family:${type.numeric};font-weight:700;font-size:${last ? 44 : 34}px;line-height:1;${last ? `color:${p.accentDeep};` : ''}white-space:nowrap">${esc(value)}</span><span style="height:${dotH + 10}px;display:flex;align-items:center"><span style="width:${dotH}px;height:${dotH}px;border-radius:999px;background:${last ? p.accent : p.ink}"></span></span><span style="height:${labelH}px;display:flex;align-items:flex-start;font-family:${type.label};font-weight:700;font-size:${labelFont}px;letter-spacing:.04em;text-transform:uppercase;color:${p.inkSoft};line-height:1.1;white-space:nowrap">${esc(label)}</span></div>`;
        });
        inner.push(
          `<div class="timeline-spine" style="display:flex;width:100%;height:100%;align-items:flex-end;gap:12px;position:relative"><div aria-hidden="true" style="position:absolute;left:4%;right:4%;bottom:58px;height:6px;border-radius:3px;background:${p.accent};opacity:.85"></div>${marks.join('')}</div>`,
        );
        break;
      }
      case 'CALENDAR': {
        counters.tableRowCount = items.length;
        const cells = items
          .filter((i) => i.semanticRole === 'LEDGER_ROW')
          .map((item) => {
            pushText(item.value ?? '');
            const cellValue = item.value
              ? `<span style="font-family:${type.numeric};font-weight:700;font-size:34px;line-height:1;color:${p.ink}">${esc(pushText(item.value))}</span>`
              : '';
            return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:${p.panel};border-radius:10px;box-shadow:${SHADOW.soft};min-height:0;padding:8px 4px"><span style="font-family:${type.label};font-weight:700;font-size:26px;letter-spacing:.06em;color:${p.inkSoft}">${esc(item.label ?? '')} <span style="color:${p.accentDeep}">✓</span></span>${cellValue}</div>`;
          });
        const total = items.find((i) => i.semanticRole === 'TOTAL');
        if (total) pushText(total.value ?? '');
        const totalValue = total?.value ?? '';
        const totalSize = Math.max(
          56,
          Math.min(110, Math.floor((w - 80) / Math.max(3, totalValue.length * 0.62))),
        );
        inner.push(
          `<div style="display:flex;flex-direction:column;width:100%;height:100%">` +
            `<div style="display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:1fr;gap:10px;width:100%;flex:1">${cells.join('')}</div>` +
            (total
              ? `<div class="receipt-total anchor" style="display:flex;justify-content:space-between;align-items:baseline;padding-top:12px;border-top:3px double ${p.ink};margin-top:8px"><span style="font-family:${type.label};font-weight:700;font-size:28px;letter-spacing:.12em;text-transform:uppercase">Year total</span><span style="font-family:${type.numeric};font-weight:700;font-size:${totalSize}px;line-height:1;white-space:nowrap">${esc(totalValue)}</span></div>`
              : '') +
            `</div>`,
        );
        break;
      }
      case 'RING':
      case 'BAR': {
        const pct = items.find((i) => /%$/.test(i.value ?? ''))?.value ?? '33%';
        const goal = items.find((i) => i.factRef === 'annual_goal');
        if (goal) pushText(goal.value ?? '');
        const fraction = Math.max(0, Math.min(1, Number(pct.replace('%', '')) / 100));
        const pctSize = hookKind === 'NUMBER' ? 54 : 42;
        if (node.kind === 'RING')
          inner.push(
            `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px">` +
              `<div style="position:relative;width:280px;height:280px;border-radius:999px;background:${p.accentSoft};overflow:hidden"><div style="position:absolute;left:0;bottom:0;right:0;height:${Math.round(fraction * 100)}%;background:${p.accent}"></div></div>` +
              `<div class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${pctSize}px">${esc(pct)}</div>` +
              (goal
                ? `<div style="font-family:${type.label};font-weight:700;font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:${p.inkSoft}">goal ${esc(goal.value ?? '')}</div>`
                : '') +
              `</div>`,
          );
        else
          inner.push(
            `<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;gap:16px">` +
              `<div style="height:64px;background:${p.accentSoft};position:relative"><div style="position:absolute;left:0;top:0;bottom:0;width:${Math.round(fraction * 100)}%;background:${p.accent}"></div></div>` +
              `<div style="display:flex;justify-content:space-between;align-items:baseline"><span class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${pctSize}px">${esc(pct)}</span>${goal ? `<span style="font-family:${type.label};font-weight:700;font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:${p.inkSoft}">goal ${esc(goal.value ?? '')}</span>` : ''}</div></div>`,
          );
        break;
      }
      case 'QUOTE': {
        const value = pushText(node.text ?? '');
        inner.push(
          `<div class="anchor" data-fit-max="${fitMax}" data-fit-min="${fitMin}" style="${contentStyle}font-size:${fitMax}px;white-space:pre-line"><span style="font-family:${type.display};font-weight:700;font-style:italic">“${esc(value)}”</span></div>`,
        );
        break;
      }
      default: {
        if (items.length && node.variant === 'equation') {
          // V5.2 feed ladder: the equation IS the hero (>=96px per the feed
          // gate). One line when it fits; otherwise stacked — operands above,
          // '= result' below — each line at hero scale.
          const gaps = (items.length - 1) * 26 + 44 * (items.length - 1);
          const resultChars = Math.max(
            3,
            (items.find((it) => it.semanticRole === 'RESULT')?.value ?? '$0').length,
          );
          const otherChars = items
            .filter((it) => it.semanticRole !== 'RESULT')
            .reduce((sum, it) => sum + Math.max(3, (it.value ?? '').length), 0);
          const spans = items.map((item) => {
            const value = pushText(item.value ?? '');
            const isResult = item.semanticRole === 'RESULT';
            return { value, isResult };
          });
          const oneLine = Math.floor(
            (w - 60 - gaps) / Math.max(8, (resultChars + otherChars) * 0.62),
          );
          const stackOperand = Math.min(
            112,
            Math.floor((w - 60 - 26) / Math.max(6, otherChars * 0.62)),
            Math.floor(h * 0.34),
          );
          const stackResult = Math.min(
            132,
            Math.floor((w - 60 - 26) / Math.max(6, (resultChars + 1) * 0.62)),
            Math.floor(h * 0.4),
          );
          const oneLineFits = oneLine >= 96;
          const stackMode = !oneLineFits && stackOperand >= 96 && stackResult >= 96;
          const operandSize = oneLineFits
            ? Math.max(40, Math.min(120, oneLine, Math.floor(h * 0.3)))
            : Math.max(96, stackOperand);
          const resultSize = oneLineFits ? operandSize : Math.max(96, stackResult);
          const operandLine = spans
            .filter((sp) => !sp.isResult)
            .map(
              (sp) =>
                `<span class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${operandSize}px;line-height:1;white-space:nowrap;color:${p.ink}">${esc(sp.value)}</span>`,
            )
            .join('');
          const resultSpan = spans
            .filter((sp) => sp.isResult)
            .map(
              (sp) =>
                `<span style="position:relative;display:inline-block;padding:0 ${Math.round(resultSize * 0.18)}px"><svg aria-hidden="true" viewBox="0 0 100 44" preserveAspectRatio="none" style="position:absolute;left:-6%;top:-16%;width:112%;height:132%;overflow:visible"><path d="M 50 3 C 86 0, 99 12, 98 22 C 97 34, 76 42, 50 41 C 26 40, 8 33, 8 21 C 8 10, 24 2, 46 3" fill="none" stroke="${p.accent}" stroke-width="2.4" stroke-linecap="round"/></svg><span class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${resultSize}px;line-height:1;white-space:nowrap;color:${p.accentDeep}">${esc(sp.value)}</span></span>`,
            )
            .join('');
          if (!stackMode) {
            const rowHtml = spans
              .map((sp, i) => {
                const separator =
                  i > 0 && items[i - 1]?.semanticRole === 'RESULT'
                    ? `<span style="font-family:${type.label};font-weight:700;font-size:44px;color:${p.inkSoft}">=</span>`
                    : '';
                const span = sp.isResult
                  ? `<span class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${resultSize}px;line-height:1;white-space:nowrap;color:${p.accentDeep}">${esc(sp.value)}</span>`
                  : `<span class="anchor" style="font-family:${type.numeric};font-weight:700;font-size:${operandSize}px;line-height:1;white-space:nowrap;color:${p.ink}">${esc(sp.value)}</span>`;
                return separator + span;
              })
              .join('');
            inner.push(
              `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:26px">${rowHtml}</div>`,
            );
          } else {
            inner.push(
              `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px">` +
                `<div style="display:flex;align-items:baseline;justify-content:center;gap:26px">${operandLine}</div>` +
                `<div style="position:relative;display:flex;align-items:baseline;justify-content:center;gap:26px"><svg aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none" style="position:absolute;left:-4%;top:-12%;width:108%;height:124%;overflow:visible"><ellipse cx="50" cy="20" rx="49" ry="17" fill="none" stroke="${p.accent}" stroke-width="2.2" transform="rotate(-1.6 50 20)"/></svg><span class="anchor" aria-hidden="true" style="font-family:${type.label};font-weight:700;font-size:${Math.round(resultSize * 0.55)}px;color:${p.inkSoft}">=</span>${resultSpan}</div>` +
                `</div>`,
            );
          }
        } else if (items.length) {
          const rowItems = items.map((item) => {
            const value = pushText(item.value ?? '');
            return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:10px 0;border-bottom:2px dotted ${p.inkSoft}"><span style="font-family:${type.label};font-weight:700;font-size:26px;letter-spacing:.1em;text-transform:uppercase;color:${p.inkSoft}">${esc(item.label ?? '')}</span><span style="font-family:${type.numeric};font-weight:700;font-size:40px">${esc(value)}</span></div>`;
          });
          inner.push(...rowItems);
        } else if (node.text) {
          texts.push(resolveCopy(node.text, view));
          inner.push(fitDiv(node.text, fitMax, fitMin));
        }
        break;
      }
    }
    regions.push({
      x,
      y,
      width: w,
      height: h,
      role: node.role === 'headline' ? 'headline' : node.role === 'cta' ? 'cta' : 'dominant',
      primitive: node.id,
    });
    parts.push(openSection + inner.join('') + '</section>');
  }

  const manifest: SemanticManifest = {
    version: 'concept-semantic@1',
    family: `concept:${plan.conceptId}` as never,
    nodes: semantic.map((entry) => ({
      role: entry.role as never,
      regions: [entry.role],
      text: entry.text,
      factId: entry.factId,
      value: entry.value,
      cadence: entry.cadence as never,
      specificity: entry.factId ? 'FACT_BOUND' : 'ARTICLE_ACTION_BOUND',
    })),
    cadences: [...new Set(semantic.flatMap((e) => (e.cadence ? [e.cadence as never] : [])))],
  };

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0}div{box-sizing:border-box}</style></head><body data-feed-gate="v44" data-hook-kind="${hookKind}" data-composition="${esc(plan.composition)}" style="width:1000px;height:1500px;margin:0;overflow:hidden;position:relative;${background}font-family:${type.display};font-size:28px">${parts.join('')}</body></html>`;
  const materiality = materialityFor(
    concept ?? ({ texture: plan.texture, topology: 'PROCESS' } as never),
  );
  const fidelity = materiality.fidelityCheck(html);
  return {
    html,
    regions,
    texts,
    manifest,
    plan,
    quality: { ...counters, materialityFidelity: fidelity },
  };
}

/**
 * Production adapter: a CreativeSpec carrying a V4.3/V4.4 concept payload
 * renders through the design renderer.
 */
export function renderConceptSpec(spec: import('../../types').CreativeSpec): ConceptRender {
  const payload = (spec.data ?? {}) as {
    concept?: unknown;
    facts?: CreativeFactSheet;
    conceptSalt?: string;
    relationshipScene?: unknown;
  };
  const concept = parseConceptPlan(payload.concept);
  if (!payload.facts) throw new Error('CONCEPT_RENDER_INVALID: spec carries no fact snapshot');
  if (payload.relationshipScene !== undefined && spec.data.topology !== concept.topology)
    throw new Error('RELATIONSHIP_TOPOLOGY_MISMATCH');
  if (payload.relationshipScene !== undefined)
    return renderRelationshipScene(concept, payload.facts, spec.palette, payload.relationshipScene);
  const compiled = compileConceptToPlan(concept, payload.facts, payload.conceptSalt ?? spec.layout);
  return renderDesignPlan(compiled.plan, payload.facts, spec.palette, compiled.semantic, concept);
}
