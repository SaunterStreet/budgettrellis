import { esc, FONT } from '../tokens';
import {
  bodyText,
  ctaPill,
  displayHeadline,
  fittedList,
  type LayoutContext,
  type LayoutRenderer,
} from './shared';

/**
 * Families B: list-structured layouts.
 * LISTICLE, CHECKLIST, STEP_BY_STEP, MISTAKES, PROBLEM_SOLUTION — each with
 * two structurally distinct layouts. Item text is fitted so nothing ever
 * overflows the 1000×1500 canvas.
 */

// ---------------------------------------------------------------------------
// LISTICLE
// ---------------------------------------------------------------------------

export const listicleCountedRows: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const listArea = { width: width - 140, height: height * 0.56 };
  const fit = fittedList(items, listArea, { max: 38, min: 22, rowPadding: 34 });
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 100, min: 44 })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px;min-height:0;">
      ${fit.lines
        .map(
          (lines, i) => `<div style="display:flex;align-items:center;gap:36px;">
          <div style="font-family:${FONT.display};font-weight:700;font-size:${Math.round(fit.fontSize * 1.7)}px;color:${p.accentSoft};line-height:1;min-width:86px;text-align:right;">${String(i + 1).padStart(2, '0')}</div>
          <div style="flex:1;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:18px;padding:${fit.rowPadding ?? 30}px 36px;font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;">
      ${bodyText(spec.subtitle, { width: width * 0.6, height: 60 }, { max: 28, min: 20, color: p.inkSoft ? p.inkSoft : p.inkSoft, italicSerif: true })}
      ${ctaPill(p, spec.cta, { solid: false })}
    </div>
  </div>`;
};

export const listicleCardStack: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 80, height: height * 0.6 },
    { max: 36, min: 22, rowPadding: 30 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:32px;">
    <div style="display:flex;align-items:baseline;gap:28px;justify-content:center;">
      ${displayHeadline(spec.headline, { width: width * 0.9, height: height * 0.18 }, { max: 92, min: 42, align: 'center' })}
    </div>
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:22px;min-height:0;">
      ${fit.lines
        .map(
          (
            lines,
            i,
          ) => `<div style="background:${i % 2 === 0 ? p.accent : p.panel};color:${i % 2 === 0 ? p.onAccent : p.ink};border-radius:22px;padding:${26}px 40px;display:flex;align-items:center;gap:30px;">
          <div style="font-family:${FONT.display};font-weight:700;font-size:${Math.round(fit.fontSize * 1.35)}px;opacity:0.75;min-width:52px;">${i + 1}</div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${bodyText(spec.subtitle, { width, height: 56 }, { max: 28, min: 20, align: 'center', color: p.inkSoft, italicSerif: true })}</div>
  </div>`;
};

// ---------------------------------------------------------------------------
// CHECKLIST
// ---------------------------------------------------------------------------

export const checklistCard: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 220, height: height * 0.52 },
    { max: 36, min: 22, rowPadding: 30 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:34px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 88, min: 42 })}
    <div style="flex:1;background:${p.panel};border:4px solid ${p.accentDeep};border-radius:36px;padding:52px 56px;display:flex;flex-direction:column;justify-content:center;gap:28px;min-height:0;">
      ${fit.lines
        .map(
          (lines) => `<div style="display:flex;align-items:center;gap:34px;">
          <div style="width:56px;height:56px;min-width:56px;border:5px solid ${p.accent};border-radius:12px;background:${p.bg};display:flex;align-items:center;justify-content:center;">
            <svg width="30" height="24" viewBox="0 0 30 24"><path d="M2 13 L10 21 L28 3" stroke="${p.accent}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const checklistFullBleed: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 120, height: height * 0.58 },
    { max: 38, min: 22, rowPadding: 24 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:40px;">
    <div style="display:flex;align-items:center;gap:26px;">
      ${displayHeadline(spec.headline, { width: width * 0.7, height: height * 0.16 }, { max: 80, min: 40 })}
      ${spec.data.badge ? `<span style="background:${p.accentSoft};color:${p.accentDeep};font-weight:700;font-size:24px;letter-spacing:0.12em;padding:10px 22px;border-radius:999px;text-transform:uppercase;">${esc(spec.data.badge)}</span>` : ''}
    </div>
    ${bodyText(spec.subtitle, { width, height: height * 0.08 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0;">
      ${fit.lines
        .map(
          (
            lines,
            i,
          ) => `<div style="display:flex;align-items:center;gap:30px;padding:${Math.max(16, (fit.rowPadding ?? 24) / 2)}px 0;${i < fit.lines.length - 1 ? `border-bottom:2px solid ${p.panelBorder};` : ''}">
          <div style="width:44px;height:44px;min-width:44px;border:4px solid ${p.accentDeep};border-radius:10px;"></div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
  </div>`;
};

// ---------------------------------------------------------------------------
// STEP_BY_STEP
// ---------------------------------------------------------------------------

export const stepNumberedPath: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 180, height: height * 0.55 },
    { max: 34, min: 20, rowPadding: 30 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:34px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.16 }, { max: 84, min: 40 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;position:relative;display:flex;flex-direction:column;justify-content:center;gap:28px;min-height:0;">
      <div style="position:absolute;left:43px;top:20px;bottom:20px;width:5px;background:${p.accentSoft};border-radius:3px;"></div>
      ${fit.lines
        .map(
          (lines, i) => `<div style="display:flex;align-items:center;gap:38px;position:relative;">
          <div style="width:88px;height:88px;min-width:88px;border-radius:50%;background:${p.accent};color:${p.onAccent};display:flex;align-items:center;justify-content:center;font-family:${FONT.display};font-weight:700;font-size:44px;z-index:1;">${i + 1}</div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const stepZigzag: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width * 0.72, height: height * 0.55 },
    { max: 32, min: 20, rowPadding: 26 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 88, min: 42, align: 'center' })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:24px;min-height:0;">
      ${fit.lines
        .map((lines, i) => {
          const left = i % 2 === 0;
          return `<div style="display:flex;flex-direction:${left ? 'row' : 'row-reverse'};align-items:center;gap:30px;justify-content:center;">
          <div style="width:76px;height:76px;min-width:76px;border-radius:22px;background:${i % 2 === 0 ? p.accent : p.accentDeep};color:${p.onAccent};display:flex;align-items:center;justify-content:center;font-family:${FONT.display};font-weight:700;font-size:38px;">${i + 1}</div>
          <div style="flex:1;max-width:${width * 0.62}px;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:20px;padding:22px 32px;font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;${left ? '' : 'text-align:right;'}">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`;
        })
        .join('')}
    </div>
  </div>`;
};

// ---------------------------------------------------------------------------
// MISTAKES
// ---------------------------------------------------------------------------

export const mistakesCrossedRows: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 160, height: height * 0.5 },
    { max: 36, min: 22, rowPadding: 28 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:34px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 88, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:22px;min-height:0;">
      ${fit.lines
        .map(
          (
            lines,
          ) => `<div style="display:flex;align-items:center;gap:32px;background:${p.bgAlt};border-radius:20px;padding:24px 34px;">
          <div style="width:56px;height:56px;min-width:56px;border-radius:50%;background:${p.accentDeep};display:flex;align-items:center;justify-content:center;">
            <svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 4 L22 22 M22 4 L4 22" stroke="${p.onAccent}" stroke-width="5" stroke-linecap="round"/></svg>
          </div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const mistakesStrikeList: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = spec.data.items ?? [];
  const fit = fittedList(
    items,
    { width: width - 100, height: height * 0.5 },
    { max: 38, min: 22, rowPadding: 22 },
  );
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:40px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 96, min: 44 })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:20px;min-height:0;">
      ${fit.lines
        .map(
          (
            lines,
          ) => `<div style="display:flex;align-items:center;gap:26px;border-bottom:3px dashed ${p.panelBorder};padding-bottom:20px;">
          <div style="font-family:${FONT.display};font-weight:700;font-size:44px;color:${p.accentDeep};line-height:1;">✕</div>
          <div style="font-size:${fit.fontSize}px;line-height:1.25;font-weight:500;">${lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="background:${p.accent};color:${p.onAccent};border-radius:20px;padding:26px 36px;font-size:32px;font-weight:700;text-align:center;">${esc(spec.cta || 'Fix these today')}</div>
  </div>`;
};

// ---------------------------------------------------------------------------
// PROBLEM_SOLUTION
// ---------------------------------------------------------------------------

export const problemSolutionSplit: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const vs = spec.data.vs ?? {
    left: 'The problem',
    right: 'The fix',
    leftLabel: '',
    rightLabel: '',
    verdict: '',
  };
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:0;border-radius:36px;overflow:hidden;border:4px solid ${p.panelBorder};">
    <div style="flex:1;background:${p.bgAlt};padding:52px 56px;display:flex;flex-direction:column;justify-content:center;gap:22px;">
      <div style="font-size:24px;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;color:${p.inkSoft};">The problem</div>
      ${displayHeadline(vs.left, { width: width - 112, height: height * 0.2 }, { max: 64, min: 32, color: p.ink })}
      ${vs.leftLabel ? `<div style="font-size:28px;font-weight:700;color:${p.inkSoft};">${esc(vs.leftLabel)}</div>` : ''}
    </div>
    <div style="height:96px;background:${p.accentDeep};display:flex;align-items:center;justify-content:center;gap:20px;">
      <svg width="44" height="30" viewBox="0 0 44 30"><path d="M2 15 H38 M28 4 L40 15 L28 26" stroke="${p.onAccent}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <div style="flex:1;background:${p.accent};padding:52px 56px;display:flex;flex-direction:column;justify-content:center;gap:22px;">
      <div style="font-size:24px;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;color:${p.onAccent};opacity:0.85;">The fix</div>
      ${displayHeadline(vs.right, { width: width - 112, height: height * 0.2 }, { max: 64, min: 32, color: p.onAccent })}
      ${vs.rightLabel ? `<div style="font-size:28px;font-weight:700;color:${p.onAccent};">${esc(vs.rightLabel)}</div>` : ''}
    </div>
  </div>`;
};

export const problemSolutionStacked: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const vs = spec.data.vs ?? {
    left: spec.headline,
    right: spec.subtitle,
    leftLabel: '',
    rightLabel: '',
    verdict: '',
  };
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:30px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 92, min: 42 })}
    <div style="flex:1;display:flex;flex-direction:column;gap:26px;min-height:0;">
      <div style="flex:1;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:28px;padding:40px 46px;display:flex;flex-direction:column;justify-content:center;gap:16px;">
        <div style="font-size:22px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;color:${p.inkSoft};">${esc(vs.leftLabel || 'Without a system')}</div>
        ${bodyText(vs.left, { width: width - 92, height: height * 0.14 }, { max: 44, min: 28, weight: 600 })}
      </div>
      <div style="flex:1.2;background:${p.accent};border-radius:28px;padding:40px 46px;display:flex;flex-direction:column;justify-content:center;gap:16px;color:${p.onAccent};">
        <div style="font-size:22px;letter-spacing:0.18em;text-transform:uppercase;font-weight:700;opacity:0.85;">${esc(vs.rightLabel || 'With a system')}</div>
        ${bodyText(vs.right, { width: width - 92, height: height * 0.16 }, { max: 48, min: 30, weight: 700, color: p.onAccent })}
      </div>
    </div>
    ${vs.verdict ? `<div style="text-align:center;font-family:${FONT.display};font-style:italic;font-size:34px;color:${p.inkSoft};">${esc(vs.verdict)}</div>` : ''}
  </div>`;
};
