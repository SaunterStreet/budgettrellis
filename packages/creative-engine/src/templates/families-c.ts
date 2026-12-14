import { esc, FONT } from '../tokens';
import { fitText } from '../fitting';
import {
  bodyText,
  ctaPill,
  displayHeadline,
  jarSvg,
  type LayoutContext,
  type LayoutRenderer,
} from './shared';

/**
 * Families C: data, comparison, and illustration layouts.
 * COMPARISON, TABLE, INFOGRAPHIC, SAVINGS_CHALLENGE, ILLUSTRATION — each
 * with two structurally distinct layouts.
 */

// ---------------------------------------------------------------------------
// COMPARISON
// ---------------------------------------------------------------------------

export const comparisonVersus: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const vs = spec.data.vs ?? {
    left: 'Option A',
    right: 'Option B',
    leftLabel: '',
    rightLabel: '',
    verdict: '',
  };
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 84, min: 40, align: 'center' })}
    <div style="flex:1;position:relative;display:flex;gap:30px;min-height:0;">
      <div style="flex:1;background:${p.bgAlt};border-radius:32px;padding:48px 40px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center;">
        ${bodyText(vs.left, { width: width * 0.36, height: height * 0.22 }, { max: 56, min: 32, weight: 700, align: 'center' })}
        ${vs.leftLabel ? `<div style="font-size:26px;letter-spacing:0.12em;font-weight:700;color:${p.inkSoft};text-transform:uppercase;">${esc(vs.leftLabel)}</div>` : ''}
      </div>
      <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:120px;height:120px;border-radius:50%;background:${p.accentDeep};color:${p.onAccent};display:flex;align-items:center;justify-content:center;font-family:${FONT.display};font-weight:700;font-size:44px;border:8px solid ${p.bg};z-index:2;">VS</div>
      <div style="flex:1;background:${p.accent};color:${p.onAccent};border-radius:32px;padding:48px 40px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center;">
        ${bodyText(vs.right, { width: width * 0.36, height: height * 0.22 }, { max: 56, min: 32, weight: 700, align: 'center', color: p.onAccent })}
        ${vs.rightLabel ? `<div style="font-size:26px;letter-spacing:0.12em;font-weight:700;opacity:0.9;text-transform:uppercase;">${esc(vs.rightLabel)}</div>` : ''}
      </div>
    </div>
    ${vs.verdict ? `<div style="background:${p.panel};border:3px solid ${p.panelBorder};border-radius:999px;padding:24px 40px;text-align:center;font-family:${FONT.display};font-style:italic;font-size:34px;">${esc(vs.verdict)}</div>` : ''}
  </div>`;
};

export const comparisonBalance: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const vs = spec.data.vs ?? {
    left: 'Option A',
    right: 'Option B',
    leftLabel: '',
    rightLabel: '',
    verdict: '',
  };
  const leftFit = fitText(vs.left, {
    maxWidth: width * 0.42,
    maxHeight: 180,
    font: { family: FONT.display, weight: 700 },
    maxFontSize: 84,
    minFontSize: 36,
    lineHeight: 1.05,
  });
  if (!leftFit.fits) throw new Error('Text does not fit at a readable size');
  const rightFit = fitText(vs.right, {
    maxWidth: width * 0.42,
    maxHeight: 180,
    font: { family: FONT.display, weight: 700 },
    maxFontSize: 84,
    minFontSize: 36,
    lineHeight: 1.05,
  });
  if (!rightFit.fits) throw new Error('Text does not fit at a readable size');
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:40px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 88, min: 42 })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:30px;min-height:0;">
      <div style="display:flex;align-items:center;gap:36px;">
        <div style="flex:0 0 ${width * 0.42}px;font-family:${FONT.display};font-weight:700;font-size:${leftFit.fontSize}px;line-height:1.05;color:${p.inkSoft};text-decoration:line-through;text-decoration-thickness:5px;">${leftFit.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        <div style="flex:1;height:4px;background:${p.panelBorder};border-radius:2px;"></div>
      </div>
      <div style="display:flex;align-items:center;gap:36px;">
        <div style="flex:0 0 ${width * 0.42}px;font-family:${FONT.display};font-weight:700;font-size:${rightFit.fontSize}px;line-height:1.05;color:${p.accentDeep};">${rightFit.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
        <div style="flex:1;height:4px;background:${p.accent};border-radius:2px;"></div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px;">
      ${vs.leftLabel ? `<div style="font-size:26px;letter-spacing:0.14em;font-weight:700;color:${p.inkSoft};text-transform:uppercase;">${esc(vs.leftLabel)}</div>` : ''}
      ${vs.rightLabel ? `<div style="font-size:26px;letter-spacing:0.14em;font-weight:700;color:${p.accentDeep};text-transform:uppercase;">${esc(vs.rightLabel)}</div>` : ''}
    </div>
    ${ctaPill(p, spec.cta)}
  </div>`;
};

// ---------------------------------------------------------------------------
// TABLE
// ---------------------------------------------------------------------------

export const tableMilestones: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const rows = spec.data.rows ?? [];
  const header = ['', 'Saved'];
  const rowFit = 34;
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 84, min: 40 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;border-radius:28px;overflow:hidden;border:4px solid ${p.panelBorder};min-height:0;">
      <div style="display:flex;background:${p.accentDeep};color:${p.onAccent};padding:26px 40px;font-size:28px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;gap:20px;">
        <div style="flex:1;">${esc(header[0] ?? 'Checkpoint')}</div>
        <div style="flex:1;text-align:right;">${esc(header[1] ?? 'Total')}</div>
      </div>
      ${rows
        .map(
          (
            r,
            i,
          ) => `<div style="display:flex;flex:1;align-items:center;background:${i % 2 === 0 ? p.panel : p.bg};padding:20px 40px;gap:20px;">
          <div style="flex:1;font-size:${rowFit}px;font-weight:600;">${esc(r[0] ?? '')}</div>
          <div style="flex:1;text-align:right;font-family:${FONT.display};font-weight:700;font-size:${rowFit + 6}px;color:${p.accentDeep};">${esc(r[1] ?? '')}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta, { solid: false })}</div>
  </div>`;
};

export const tableMinimal: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const rows = spec.data.rows ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:44px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 92, min: 44, align: 'center' })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:0;min-height:0;">
      ${rows
        .map(
          (
            r,
            i,
          ) => `<div style="display:flex;align-items:center;gap:40px;padding:${Math.min(34, (height * 0.5) / Math.max(rows.length, 1))}px 8px;${i < rows.length - 1 ? `border-bottom:2px solid ${p.panelBorder};` : ''}">
          <div style="font-size:30px;letter-spacing:0.1em;font-weight:700;color:${p.inkSoft};text-transform:uppercase;white-space:nowrap;">${esc(r[0] ?? '')}</div>
          <div style="flex:1;"></div>
          <div style="font-family:${FONT.display};font-weight:700;font-size:52px;color:${p.accentDeep};white-space:nowrap;">${esc(r[1] ?? '')}</div>
        </div>`,
        )
        .join('')}
    </div>
    ${bodyText(spec.subtitle, { width, height: 60 }, { max: 28, min: 20, align: 'center', color: p.inkSoft, italicSerif: true })}
  </div>`;
};

// ---------------------------------------------------------------------------
// INFOGRAPHIC
// ---------------------------------------------------------------------------

export const infographicMilestoneBars: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const progress = spec.data.progress ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:40px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 92, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:38px;min-height:0;">
      ${progress
        .map(
          (row) => `<div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;font-size:28px;font-weight:700;">
            <span>${esc(row.label)}</span><span style="color:${p.accentDeep};">${row.percent}%</span>
          </div>
          <div style="height:44px;background:${p.bgAlt};border-radius:22px;overflow:hidden;">
            <div style="width:${Math.max(6, row.percent)}%;height:100%;background:${p.accent};border-radius:22px;"></div>
          </div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const infographicIconGrid: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = (spec.data.items ?? []).slice(0, 6);
  const cellW = (width - 44) / 2;
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 84, min: 40, align: 'center' })}
    <div style="flex:1;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:22px;min-height:0;">
      ${items
        .map(
          (
            item,
            i,
          ) => `<div style="background:${i % 3 === 0 ? p.accent : p.panel};color:${i % 3 === 0 ? p.onAccent : p.ink};border:${i % 3 === 0 ? 'none' : `3px solid ${p.panelBorder}`};border-radius:24px;padding:30px 32px;display:flex;flex-direction:column;gap:18px;justify-content:center;overflow:hidden;">
          <svg width="52" height="52" viewBox="0 0 48 48"><rect x="4" y="4" width="40" height="40" rx="10" fill="${i % 3 === 0 ? p.onAccent : p.accentSoft}"/><path d="M24 36 V18" stroke="${i % 3 === 0 ? p.accent : p.accentDeep}" stroke-width="3.5" stroke-linecap="round"/><path d="M24 24 C24 18 19 15 14 15 C14 21 18 24 24 24 Z" fill="${i % 3 === 0 ? p.accent : p.accentDeep}"/></svg>
          <div style="font-size:${Math.max(20, Math.min(30, 640 / Math.max(item.length, 14)))}px;line-height:1.25;font-weight:600;">${esc(item)}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${bodyText(spec.subtitle, { width: cellW * 2, height: 50 }, { max: 26, min: 20, align: 'center', color: p.inkSoft, italicSerif: true })}</div>
  </div>`;
};

// ---------------------------------------------------------------------------
// SAVINGS_CHALLENGE
// ---------------------------------------------------------------------------

export const challengeTracker: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const progress = spec.data.progress ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:36px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 88, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;position:relative;display:flex;flex-direction:column;justify-content:space-around;min-height:0;">
      <div style="position:absolute;left:46px;top:30px;bottom:30px;width:6px;background:${p.bgAlt};border-radius:3px;"></div>
      ${progress
        .map(
          (row, i) => `<div style="display:flex;align-items:center;gap:38px;position:relative;">
          <div style="position:relative;width:96px;height:96px;min-width:96px;z-index:1;">
            <svg width="96" height="96" viewBox="0 0 96 96">
              <circle cx="48" cy="48" r="42" fill="${p.panel}" stroke="${p.panelBorder}" stroke-width="6"/>
              <circle cx="48" cy="48" r="42" fill="none" stroke="${p.accent}" stroke-width="6" stroke-linecap="round"
                stroke-dasharray="${2 * Math.PI * 42}" stroke-dashoffset="${2 * Math.PI * 42 * (1 - row.percent / 100)}" transform="rotate(-90 48 48)"/>
            </svg>
            <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:${FONT.display};font-weight:700;font-size:30px;color:${p.accentDeep};">${esc(row.label)}</div>
          </div>
          <div data-qa="card" style="flex:1;min-width:0;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:18px;padding:24px 34px;">
            <div style="font-size:30px;font-weight:700;">Checkpoint ${i + 1}</div>
            <div style="font-size:26px;color:${p.inkSoft};margin-top:6px;">${row.percent}% of the goal banked</div>
          </div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const challengeCalendar: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const progress = spec.data.progress ?? [];
  const cells = 30;
  const filled = Math.round(((progress[progress.length - 1]?.percent ?? 100) / 100) * cells);
  const cellSize = Math.floor((width - 9 * 14) / 10);
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:38px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 90, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:34px;min-height:0;">
      <div style="display:grid;grid-template-columns:repeat(10, 1fr);gap:14px;">
        ${Array.from({ length: cells }, (_, i) => {
          const done = i < filled;
          return `<div style="aspect-ratio:1;width:${cellSize}px;height:${cellSize}px;border-radius:${Math.floor(cellSize * 0.22)}px;background:${done ? p.accent : p.bgAlt};border:3px solid ${done ? p.accentDeep : p.panelBorder};display:flex;align-items:center;justify-content:center;font-size:${Math.floor(cellSize * 0.3)}px;font-weight:700;color:${done ? p.onAccent : p.inkSoft};">${i + 1}</div>`;
        }).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:20px;">
        <div style="flex:1;height:18px;background:${p.bgAlt};border-radius:9px;overflow:hidden;">
          <div style="width:${progress[progress.length - 1]?.percent ?? 100}%;height:100%;background:${p.accent};"></div>
        </div>
        <div style="font-family:${FONT.display};font-weight:700;font-size:44px;color:${p.accentDeep};">${progress[progress.length - 1]?.percent ?? 100}%</div>
      </div>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

// ---------------------------------------------------------------------------
// ILLUSTRATION
// ---------------------------------------------------------------------------

export const illustrationGrowingJar: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:48px;text-align:center;">
    ${jarSvg(p, 62, 430)}
    ${displayHeadline(spec.headline, { width: width * 0.9, height: height * 0.22 }, { max: 92, min: 42, align: 'center' })}
    ${bodyText(spec.subtitle, { width: width * 0.8, height: height * 0.1 }, { max: 34, min: 24, align: 'center', color: p.inkSoft, italicSerif: true })}
    ${ctaPill(p, spec.cta)}
  </div>`;
};

export const illustrationSproutField: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:30px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.24 }, { max: 96, min: 44 })}
    ${bodyText(spec.subtitle, { width: width * 0.8, height: height * 0.1 }, { max: 34, min: 24, color: p.inkSoft })}
    <div style="flex:1;position:relative;min-height:0;">
      <svg width="100%" height="100%" viewBox="0 0 860 500" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg">
        <path d="M0 500 Q 215 430 430 470 T 860 440 V 500 Z" fill="${p.accentSoft}"/>
        <path d="M0 500 Q 260 460 430 490 T 860 470 V 500 Z" fill="${p.accent}" opacity="0.5"/>
        ${Array.from({ length: 7 }, (_, i) => {
          const x = 90 + i * 110;
          const scale = 0.6 + ((i * 37) % 40) / 100;
          const y = 470 - 20 * ((i * 53) % 3);
          return `<g transform="translate(${x},${y}) scale(${scale})">
            <path d="M0 0 V-90" stroke="${p.accentDeep}" stroke-width="8" stroke-linecap="round"/>
            <path d="M0 -48 C0 -84 -32 -94 -54 -94 C-54 -60 -28 -48 0 -48 Z" fill="${p.accent}"/>
            <path d="M0 -60 C0 -90 30 -98 52 -98 C52 -68 26 -60 0 -60 Z" fill="${p.accentDeep}" opacity="0.85"/>
          </g>`;
        }).join('')}
      </svg>
      <div style="position:absolute;right:0;bottom:30px;">${ctaPill(p, spec.cta, { solid: true })}</div>
    </div>
  </div>`;
};

export const infographicProgressMeter: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const progress = spec.data.progress ?? [];
  const end = progress[progress.length - 1]?.percent ?? 100;
  const markers =
    progress.length > 0
      ? progress
      : [25, 50, 75, 100].map((percent) => ({ label: `${percent}%`, percent }));
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:40px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.18 }, { max: 92, min: 44 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.1 }, { max: 34, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:44px;min-height:0;">
      <div data-qa="content" style="position:relative;height:120px;">
        <div style="position:absolute;left:0;right:0;top:44px;height:32px;background:${p.bgAlt};border-radius:16px;overflow:hidden;border:3px solid ${p.panelBorder};">
          <div style="width:${end}%;height:100%;background:linear-gradient(90deg, ${p.accent}, ${p.accentDeep});"></div>
        </div>
        ${markers
          .map(
            (
              m,
            ) => `<div style="position:absolute;top:16px;left:${Math.min(Math.max(m.percent, 5), 90)}%;transform:translateX(-50%);text-align:center;">
            <div style="width:20px;height:20px;margin:14px auto 0;background:${p.panel};border:6px solid ${p.accentDeep};border-radius:50%;"></div>
            <div style="margin-top:10px;font-family:${FONT.display};font-weight:700;font-size:30px;color:${p.accentDeep};">${esc(m.label)}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:56px;color:${p.inkSoft};">$0</div>
        <div style="font-size:28px;color:${p.inkSoft};">${esc(spec.data.caption ?? '')}</div>
        <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:64px;color:${p.accentDeep};">${esc(spec.data.bigValue ?? '')}</div>
      </div>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

export const stepLadder: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const progress = spec.data.progress ?? [];
  const markers =
    progress.length > 0
      ? progress
      : [25, 50, 75, 100].map((percent) => ({ label: `${percent}%`, percent }));
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:38px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.17 }, { max: 90, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.09 }, { max: 32, min: 22, color: p.inkSoft })}
    <div data-qa="content" style="flex:1;display:flex;align-items:flex-end;gap:22px;padding:0 10px;min-height:0;">
      ${markers
        .map(
          (
            m,
            i,
          ) => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:12px;height:100%;">
          <div style="text-align:center;font-family:${FONT.display};font-weight:700;font-size:30px;color:${p.accentDeep};">${esc(m.label)}</div>
          <div data-qa="card" style="height:${Math.max(18, (m.percent / 100) * 82)}%;min-height:120px;background:${i === markers.length - 1 ? p.accent : p.panel};border:3px solid ${i === markers.length - 1 ? p.accentDeep : p.panelBorder};border-radius:20px 20px 8px 8px;display:flex;align-items:center;justify-content:center;">
            <div style="font-size:32px;font-weight:700;color:${i === markers.length - 1 ? p.onAccent : p.inkSoft};transform:rotate(-90deg);white-space:nowrap;">STEP ${i + 1}</div>
          </div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};
