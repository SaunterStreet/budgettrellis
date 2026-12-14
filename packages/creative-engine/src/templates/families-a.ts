import { esc, FONT } from '../tokens';
import { fitText } from '../fitting';
import {
  badge,
  bodyText,
  ctaPill,
  displayHeadline,
  statTile,
  type LayoutContext,
  type LayoutRenderer,
} from './shared';

/**
 * Families A: typographic & stat layouts.
 * NUMBER_HOOK, CALCULATOR, CURIOSITY, MINIMAL_TYPOGRAPHY, EDITORIAL — each
 * with two structurally distinct layouts.
 */

// ---------------------------------------------------------------------------
// NUMBER_HOOK
// ---------------------------------------------------------------------------

export const numberHookGiant: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const big = spec.data.bigValue ?? spec.headline;
  const bigFit = fitText(big, {
    maxWidth: width,
    maxHeight: height * 0.4,
    font: { family: FONT.display, weight: 700 },
    maxFontSize: 280,
    minFontSize: 90,
    lineHeight: 1.0,
  });
  if (!bigFit.fits) throw new Error('Text does not fit at a readable size');
  return `
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;text-align:center;">
    ${displayHeadline(spec.subtitle, { width: width * 0.92, height: height * 0.16 }, { max: 44, min: 26, lineHeight: 1.25, align: 'center', color: p.inkSoft, weight: 400 })}
    <div style="width:100%;">
      ${bigFit.lines.map((l) => `<div style="font-family:${FONT.display};font-weight:700;font-size:${bigFit.fontSize}px;line-height:1.0;color:${p.accentDeep};">${esc(l)}</div>`).join('')}
    </div>
    <div style="display:flex;flex-direction:column;align-items:center;gap:34px;">
      ${spec.data.caption ? bodyText(spec.data.caption, { width: width * 0.8, height: height * 0.1 }, { max: 36, min: 24, align: 'center', color: p.ink, italicSerif: true }) : ''}
      ${ctaPill(p, spec.cta)}
    </div>
  </div>`;
};

export const numberHookSplitStat: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const stats = spec.data.numbers ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:30px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.24 }, { max: 110, min: 48, color: p.ink })}
    ${bodyText(spec.subtitle, { width, height: height * 0.12 }, { max: 36, min: 24, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;gap:22px;justify-content:center;min-height:0;">
      ${stats
        .map((s) => {
          const rowFit = fitText(s.value, {
            maxWidth: width * 0.5,
            maxHeight: 110,
            font: { family: FONT.display, weight: 700 },
            maxFontSize: 96,
            minFontSize: 44,
            lineHeight: 1.0,
          });
          if (!rowFit.fits) throw new Error('Text does not fit at a readable size');
          return `<div style="display:flex;align-items:center;justify-content:space-between;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:20px;padding:24px 40px;">
            <div style="font-family:${FONT.display};font-weight:700;font-size:${rowFit.fontSize}px;color:${p.accentDeep};">${esc(s.value)}</div>
            <div style="font-size:30px;letter-spacing:0.1em;text-transform:uppercase;color:${p.inkSoft};font-weight:600;">${esc(s.label)}</div>
          </div>`;
        })
        .join('')}
    </div>
    ${ctaPill(p, spec.cta, { solid: false })}
  </div>`;
};

// ---------------------------------------------------------------------------
// CALCULATOR
// ---------------------------------------------------------------------------

export const calculatorStatGrid: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const stats = (spec.data.numbers ?? []).slice(0, 4);
  const cell = { width: (width - 30) / 2, height: (height * 0.5 - 30) / 2 };
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:32px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 84, min: 40 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.1 }, { max: 34, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:30px;min-height:0;">
      ${stats.map((s) => statTile(p, s.value, s.label, cell)).join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const calculatorEquation: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const big = spec.data.bigValue ?? spec.headline;
  const bigFit = fitText(big, {
    maxWidth: width,
    maxHeight: height * 0.3,
    font: { family: FONT.display, weight: 700 },
    maxFontSize: 200,
    minFontSize: 64,
    lineHeight: 1.0,
  });
  if (!bigFit.fits) throw new Error('Text does not fit at a readable size');
  return `
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;text-align:center;">
    ${displayHeadline(spec.headline, { width: width * 0.92, height: height * 0.16 }, { max: 64, min: 34, align: 'center' })}
    <div style="width:100%;">
      ${bigFit.lines.map((l) => `<div style="font-family:${FONT.display};font-weight:700;font-size:${bigFit.fontSize}px;line-height:1.0;color:${p.accent};">${esc(l)}</div>`).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:18px;align-items:center;">
      ${spec.data.caption ? bodyText(spec.data.caption, { width: width * 0.85, height: height * 0.1 }, { max: 40, min: 26, align: 'center', italicSerif: true }) : ''}
      ${spec.subtitle ? bodyText(spec.subtitle, { width: width * 0.85, height: height * 0.1 }, { max: 32, min: 22, align: 'center', color: p.inkSoft }) : ''}
    </div>
    ${ctaPill(p, spec.cta)}
  </div>`;
};

// ---------------------------------------------------------------------------
// CURIOSITY
// ---------------------------------------------------------------------------

export const curiosityQuestionCard: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:44px;">
    <div style="position:relative;background:${p.panel};border:4px solid ${p.accentDeep};border-radius:36px;padding:70px 60px;box-shadow:0 24px 60px rgba(0,0,0,0.10);">
      <div style="position:relative;align-self:flex-end;font-family:${FONT.display};font-weight:700;font-size:100px;line-height:1;color:${p.accentSoft};user-select:none;">?</div>
      ${displayHeadline(spec.headline, { width: width - 120, height: height * 0.34 }, { max: 100, min: 44 })}
    </div>
    ${bodyText(spec.subtitle, { width, height: height * 0.14 }, { max: 40, min: 26, italicSerif: true })}
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const curiosityOpenLoop: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:48px;">
    <div style="width:120px;height:10px;background:${p.accent};border-radius:5px;"></div>
    ${displayHeadline(spec.headline, { width, height: height * 0.36 }, { max: 120, min: 52 })}
    <div style="background:${p.accent};color:${p.onAccent};border-radius:20px;padding:28px 36px;display:inline-block;align-self:flex-start;">
      ${bodyText(spec.subtitle, { width: width - 300, height: height * 0.12 }, { max: 36, min: 24, color: p.onAccent, weight: 600 })}
    </div>
    <div style="display:flex;align-items:center;gap:24px;">
      ${ctaPill(p, spec.cta, { solid: false })}
      ${spec.data.caption ? bodyText(spec.data.caption, { width: width * 0.5, height: 80 }, { max: 26, min: 20, color: p.inkSoft }) : ''}
    </div>
  </div>`;
};

// ---------------------------------------------------------------------------
// MINIMAL_TYPOGRAPHY
// ---------------------------------------------------------------------------

export const minimalCentered: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:56px;text-align:center;">
    <div style="width:64px;height:64px;border-radius:50%;border:5px solid ${p.accent};"></div>
    ${displayHeadline(spec.headline, { width: width * 0.94, height: height * 0.4 }, { max: 150, min: 56, align: 'center' })}
    <div style="display:flex;align-items:center;gap:26px;width:70%;">
      <div style="flex:1;height:2px;background:${p.panelBorder};"></div>
      <div style="font-size:24px;letter-spacing:0.22em;text-transform:uppercase;color:${p.inkSoft};white-space:nowrap;">${esc(spec.subtitle)}</div>
      <div style="flex:1;height:2px;background:${p.panelBorder};"></div>
    </div>
  </div>`;
};

export const minimalSplitLeft: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;gap:50px;align-items:stretch;">
    <div style="flex:1.4;display:flex;flex-direction:column;justify-content:center;gap:44px;">
      ${displayHeadline(spec.headline, { width: width * 0.62, height: height * 0.42 }, { max: 120, min: 48 })}
      <div style="width:110px;height:8px;background:${p.accent};border-radius:4px;"></div>
      ${bodyText(spec.subtitle, { width: width * 0.6, height: height * 0.12 }, { max: 34, min: 24, color: p.inkSoft })}
    </div>
    <div style="flex:0.5;background:${p.accentSoft};border-radius:32px;display:flex;align-items:center;justify-content:center;">
      ${badge(p, 'Save')}
    </div>
  </div>`;
};

// ---------------------------------------------------------------------------
// EDITORIAL
// ---------------------------------------------------------------------------

export const editorialMagazine: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    <div style="display:flex;align-items:center;gap:24px;">
      <div style="height:3px;flex:1;background:${p.accent};"></div>
      <div style="font-size:26px;letter-spacing:0.2em;text-transform:uppercase;color:${p.accentDeep};font-weight:700;white-space:nowrap;">${esc(spec.data.badge ?? 'Guide')}</div>
      <div style="height:3px;flex:1;background:${p.accent};"></div>
    </div>
    ${displayHeadline(spec.headline, { width, height: height * 0.42 }, { max: 110, min: 46 })}
    <div style="width:100%;height:2px;background:${p.panelBorder};"></div>
    <div style="display:flex;gap:40px;align-items:flex-end;justify-content:space-between;">
      ${bodyText(spec.subtitle, { width: width * 0.66, height: height * 0.14 }, { max: 38, min: 26, italicSerif: true, color: p.inkSoft })}
      <div style="font-family:${FONT.display};font-style:italic;font-size:30px;color:${p.inkSoft};white-space:nowrap;">budgettrellis.com</div>
    </div>
  </div>`;
};

export const editorialSplit: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;border-radius:36px;overflow:hidden;border:4px solid ${p.panelBorder};">
    <div style="flex:0.9;background:${p.accent};color:${p.onAccent};display:flex;flex-direction:column;justify-content:center;padding:56px 44px;gap:30px;">
      <div style="font-size:24px;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;opacity:0.85;">${esc(spec.data.badge ?? 'Guide')}</div>
      ${displayHeadline(spec.headline, { width: width * 0.36, height: height * 0.4 }, { max: 92, min: 40, color: p.onAccent })}
    </div>
    <div style="flex:1.1;background:${p.panel};display:flex;flex-direction:column;justify-content:center;padding:56px 48px;gap:34px;">
      ${bodyText(spec.subtitle, { width: width * 0.42, height: height * 0.22 }, { max: 38, min: 26, italicSerif: true })}
      <div style="display:flex;flex-direction:column;gap:16px;color:${p.inkSoft};">
        ${['Simple', 'Practical', 'Judgment-free'].map((t) => `<div style="display:flex;align-items:center;gap:16px;font-size:28px;font-weight:600;"><span style="width:14px;height:14px;border-radius:50%;background:${p.accent};display:inline-block;"></span>${t}</div>`).join('')}
      </div>
    </div>
  </div>`;
};
