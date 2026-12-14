import { brandMarkSvg, CANVAS, esc, FONT, latticeSvg, palette, type Palette } from '../tokens';
import type { CreativeSpec } from '../types';
import { fitText, fitUniformList } from '../fitting';

/**
 * Shared creative scaffolding: page wrapper, brand header/footer, and
 * reusable fitted-type helpers. Layout functions fill the middle band.
 */

export interface LayoutContext {
  spec: CreativeSpec;
  p: Palette;
  /** Content band dimensions (between header and footer). */
  width: number;
  height: number;
}

export type LayoutRenderer = (ctx: LayoutContext) => string;

export const HEADER_HEIGHT = 130;
export const FOOTER_HEIGHT = 96;

export function renderCreativeHtml(spec: CreativeSpec, layout: LayoutRenderer): string {
  const p = paletteFor(spec);
  const ctx: LayoutContext = {
    spec,
    p,
    width: CANVAS.safeWidth,
    height: CANVAS.safeHeight - HEADER_HEIGHT - FOOTER_HEIGHT,
  };
  const dark = isDark(p.bg);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${CANVAS.width}px; height: ${CANVAS.height}px; }
  body {
    font-family: ${FONT.sans};
    background: ${p.bg};
    color: ${p.ink};
    position: relative;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  .lattice { position: absolute; top: 0; left: 0; }
  .frame {
    position: absolute;
    top: ${CANVAS.margin}px; left: ${CANVAS.margin}px;
    width: ${CANVAS.safeWidth}px; height: ${CANVAS.safeHeight}px;
    display: flex; flex-direction: column;
  }
  .brandbar {
    height: ${HEADER_HEIGHT - 34}px;
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 34px;
  }
  .wordmark {
    font-family: ${FONT.display};
    font-weight: 700; font-size: 40px; letter-spacing: 0.02em;
    color: ${dark ? p.ink : p.accentDeep};
  }
  .content { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .footer {
    height: ${FOOTER_HEIGHT - 28}px;
    display: flex; align-items: flex-end; justify-content: space-between;
    padding-top: 28px;
  }
  .foot-domain {
    font-family: ${FONT.display}; font-style: italic;
    font-size: 32px; color: ${p.inkSoft};
  }
  .foot-tag { font-size: 22px; letter-spacing: 0.18em; text-transform: uppercase; color: ${p.inkSoft}; }
  .bgphoto { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .scrim { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(16,24,18,0.62) 0%, rgba(16,24,18,0.34) 45%, rgba(16,24,18,0.66) 100%); }
  .photo .wordmark, .photo .foot-domain, .photo .foot-tag { color: #F4EFE4; }
</style>
</head>
<body class="${spec.data.backgroundImage ? 'photo' : ''}">
${spec.data.backgroundImage ? `<img class="bgphoto" src="${String(spec.data.backgroundImage)}" alt="" />` : latticeSvg(p, dark ? 0.07 : 0.045)}
${spec.data.backgroundImage ? '<div class="scrim"></div>' : ''}
<div class="frame">
  <div class="brandbar">
    <div style="display:flex;align-items:center;gap:18px;">
      ${brandMarkSvg(p, 56)}
      <span class="wordmark">BudgetTrellis</span>
    </div>
    ${spec.data.badge ? badge(p, spec.data.badge) : ''}
  </div>
  <div class="content" data-qa="content">
    ${layout(ctx)}
  </div>
  <div class="footer">
    <span class="foot-domain">budgettrellis.com</span>
    <span class="foot-tag">Simple systems</span>
  </div>
</div>
</body>
</html>`;
}

function paletteFor(spec: CreativeSpec): Palette {
  return palette(spec.palette);
}

function isDark(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

/** Small uppercase pill badge (top-right of brand bar or inline). */
export function badge(p: Palette, text: string): string {
  return `<span style="display:inline-block;background:${p.accent};color:${p.onAccent};font-weight:700;font-size:26px;letter-spacing:0.14em;padding:12px 26px;border-radius:999px;text-transform:uppercase;">${esc(text)}</span>`;
}

/** CTA pill button (visual only on Pinterest). */
export function ctaPill(p: Palette, text: string, opts: { solid?: boolean } = {}): string {
  if (!text) return '';
  const solid = opts.solid ?? true;
  const bg = solid ? p.accent : 'transparent';
  const color = solid ? p.onAccent : p.accentDeep;
  const border = solid ? 'none' : `3px solid ${p.accentDeep}`;
  return `<span data-qa="cta" style="display:inline-block;background:${bg};color:${color};border:${border};font-weight:700;font-size:30px;letter-spacing:0.1em;padding:20px 44px;border-radius:999px;text-transform:uppercase;">${esc(text)}</span>`;
}

/** Fitted display headline (serif). */
export function displayHeadline(
  text: string,
  box: { width: number; height: number },
  opts: {
    max?: number;
    min?: number;
    lineHeight?: number;
    weight?: number;
    align?: string;
    color?: string;
    uppercase?: boolean;
    shadow?: boolean;
  } = {},
): string {
  const fit = fitText(text, {
    maxWidth: box.width,
    maxHeight: box.height,
    font: { family: FONT.display, weight: opts.weight ?? 700, uppercase: opts.uppercase },
    maxFontSize: opts.max ?? 96,
    minFontSize: opts.min ?? 34,
    lineHeight: opts.lineHeight ?? 1.12,
  });
  if (!fit.fits)
    throw new Error(
      'Headline does not fit at a readable size; shorten it or choose another layout',
    );
  const shadow = opts.shadow
    ? 'text-shadow:0 2px 14px rgba(12,18,14,0.55), 0 0 2px rgba(12,18,14,0.4);'
    : '';
  return `<div data-qa="headline" style="font-family:${FONT.display};font-weight:${opts.weight ?? 700};font-size:${fit.fontSize}px;line-height:${opts.lineHeight ?? 1.12};text-align:${opts.align ?? 'left'};color:${opts.color ?? 'inherit'};${shadow}">${fit.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`;
}

/** Fitted body/subtitle text (sans). */
export function bodyText(
  text: string,
  box: { width: number; height: number },
  opts: {
    max?: number;
    min?: number;
    lineHeight?: number;
    align?: string;
    color?: string;
    weight?: number;
    italicSerif?: boolean;
  } = {},
): string {
  const family = opts.italicSerif ? FONT.display : FONT.sans;
  const fit = fitText(text, {
    maxWidth: box.width,
    maxHeight: box.height,
    font: { family, weight: opts.weight ?? 400 },
    maxFontSize: opts.max ?? 40,
    minFontSize: opts.min ?? 22,
    lineHeight: opts.lineHeight ?? 1.3,
  });
  if (!fit.fits) throw new Error('Body text does not fit; shorten it or choose another layout');
  const style = [
    `font-family:${family}`,
    opts.italicSerif ? 'font-style:italic' : '',
    `font-weight:${opts.weight ?? 400}`,
    `font-size:${fit.fontSize}px`,
    `line-height:${opts.lineHeight ?? 1.3}`,
    `text-align:${opts.align ?? 'left'}`,
    `color:${opts.color ?? 'inherit'}`,
  ]
    .filter(Boolean)
    .join(';');
  return `<div data-qa="body" style="${style};">${fit.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`;
}

/** Fitted list rows sharing one font size. */
export function fittedList(
  items: string[],
  box: { width: number; height: number },
  opts: {
    max?: number;
    min?: number;
    lineHeight?: number;
    rowPadding?: number;
    weight?: number;
  } = {},
): { fontSize: number; lines: string[][]; fits: boolean; rowPadding: number } {
  const result = fitUniformList(items, {
    maxWidth: box.width,
    maxHeight: box.height,
    font: { family: FONT.sans, weight: opts.weight ?? 500 },
    maxFontSize: opts.max ?? 36,
    minFontSize: opts.min ?? 20,
    lineHeight: opts.lineHeight ?? 1.25,
    rowPadding: opts.rowPadding ?? 28,
  });
  if (!result.fits) throw new Error('List does not fit at a readable size');
  return result;
}

/** Big stat number with label under it. */
export function statTile(
  p: Palette,
  value: string,
  label: string,
  box: { width: number; height: number },
): string {
  const valueFit = fitText(value, {
    maxWidth: box.width - 48,
    maxHeight: box.height * 0.62,
    font: { family: FONT.display, weight: 700 },
    maxFontSize: 96,
    minFontSize: 40,
    lineHeight: 1.05,
  });
  if (!valueFit.fits || valueFit.lines.length > 1) throw new Error('Stat does not fit');
  return `<div style="background:${p.panel};border:3px solid ${p.panelBorder};border-radius:24px;padding:30px 24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;height:100%;">
    <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:${valueFit.fontSize}px;line-height:1.05;color:${p.accentDeep};text-align:center;">${esc(value)}</div>
    <div style="font-size:26px;letter-spacing:0.12em;text-transform:uppercase;color:${p.inkSoft};font-weight:600;">${esc(label)}</div>
  </div>`;
}

/** Simple mason-jar-with-sprout illustration (brand motif). */
export function jarSvg(p: Palette, fillPercent: number, size = 420): string {
  const fillH = Math.round((130 * Math.min(100, Math.max(0, fillPercent))) / 100) - 20;
  return `<svg width="${size}" height="${size}" viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
  <rect x="90" y="30" width="120" height="26" rx="8" fill="${p.accentDeep}"/>
  <path d="M78 60 h144 v190 a30 30 0 0 1 -30 30 h-84 a30 30 0 0 1 -30 -30 z"
        fill="${p.panel}" stroke="${p.accentDeep}" stroke-width="7"/>
  <path d="M78 ${220 - fillH} H222 V250 Q222 280 192 280 H108 Q78 280 78 250 Z"
        fill="${p.accentSoft}" opacity="0.95"/>
  <ellipse cx="150" cy="${220 - fillH}" rx="72" ry="12" fill="${p.accent}" opacity="0.5"/>
  <path d="M150 ${220 - fillH - 6} V ${220 - fillH - 90}" stroke="${p.accentDeep}" stroke-width="8" stroke-linecap="round"/>
  <path d="M150 ${220 - fillH - 50} C150 ${220 - fillH - 86} 118 ${220 - fillH - 96} 96 ${220 - fillH - 96} C96 ${220 - fillH - 62} 122 ${220 - fillH - 50} 150 ${220 - fillH - 50} Z" fill="${p.accent}"/>
  <path d="M150 ${220 - fillH - 62} C150 ${220 - fillH - 92} 180 ${220 - fillH - 100} 202 ${220 - fillH - 100} C202 ${220 - fillH - 70} 176 ${220 - fillH - 62} 150 ${220 - fillH - 62} Z" fill="${p.accent}" opacity="0.85"/>
</svg>`;
}
