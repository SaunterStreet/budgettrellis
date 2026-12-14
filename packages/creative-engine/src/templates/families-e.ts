import { esc, FONT } from '../tokens';
import {
  bodyText,
  ctaPill,
  displayHeadline,
  type LayoutContext,
  type LayoutRenderer,
} from './shared';

/**
 * Scroll-stopper layouts (Engine V2).
 *
 * Stronger visual hierarchy, number-led compositions, progress/timeline
 * visualization, comparison choice, and denser utility formats — the
 * compositions Pinterest actually stops for, in the same BudgetTrellis
 * design system. All figures come from the Creative Fact Sheet upstream;
 * layouts never compute money math.
 */

/** NUMBER_HOOK.hero-timeline: "$0 → $5,000" milestone path. */
export const numberHookHeroTimeline: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const numbers = spec.data.numbers ?? [];
  const total = spec.data.bigValue ?? '';
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:30px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.15 }, { max: 82, min: 44 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.08 }, { max: 30, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px;min-height:0;">
      <div style="display:flex;align-items:baseline;gap:20px;">
        <span style="font-family:${FONT.display};font-weight:700;font-size:74px;color:${p.inkSoft};">$0</span>
        <span style="font-family:${FONT.display};font-weight:400;font-size:56px;color:${p.inkSoft};">→</span>
        <span data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:150px;line-height:1;color:${p.accentDeep};">${esc(total)}</span>
      </div>
      <div style="position:relative;height:14px;background:${p.bgAlt};border-radius:7px;overflow:hidden;">
        <div style="position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(90deg,${p.accentSoft},${p.accent});border-radius:7px;"></div>
        ${[25, 50, 75].map((pct) => `<div style="position:absolute;left:${pct}%;top:-5px;width:6px;height:24px;background:${p.accentDeep};border-radius:3px;"></div>`).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;gap:18px;">
        ${numbers
          .slice(0, 4)
          .map(
            (
              n,
            ) => `<div style="flex:1;min-width:0;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:20px;padding:22px 16px;text-align:center;">
            <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:44px;line-height:1.05;color:${p.accentDeep};">${esc(n.value)}</div>
            <div style="font-size:21px;letter-spacing:0.08em;text-transform:uppercase;color:${p.inkSoft};font-weight:600;margin-top:10px;">${esc(n.label)}</div>
          </div>`,
          )
          .join('')}
      </div>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

/** NUMBER_HOOK.paycheck-hero: identity/situation + giant per-paycheck number. */
export const numberHookPaycheckHero: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:26px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.2 }, { max: 88, min: 46 })}
    <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:20px;min-height:0;">
      <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:190px;line-height:0.95;color:${p.accentDeep};letter-spacing:-0.01em;">${esc(spec.data.bigValue ?? '')}</div>
      ${bodyText(spec.subtitle, { width: width * 0.94, height: height * 0.12 }, { max: 36, min: 24, color: p.ink })}
      <div style="display:flex;gap:14px;flex-wrap:wrap;">
        ${(spec.data.items ?? [])
          .slice(0, 3)
          .map(
            (it) =>
              `<span style="background:${p.accentSoft};color:${p.accentDeep};font-weight:700;font-size:24px;padding:12px 24px;border-radius:999px;">${esc(it)}</span>`,
          )
          .join('')}
      </div>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

/** COMPARISON.cadence-table: pick-your-cadence choice board. */
export const comparisonCadenceTable: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const numbers = spec.data.numbers ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:28px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.16 }, { max: 80, min: 42 })}
    ${bodyText(spec.subtitle, { width, height: height * 0.08 }, { max: 30, min: 22, color: p.inkSoft })}
    <div style="flex:1;display:flex;gap:20px;min-height:0;">
      ${numbers
        .slice(0, 3)
        .map(
          (
            n,
            i,
          ) => `<div style="flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:16px;background:${i === 1 ? p.accent : p.panel};color:${i === 1 ? p.onAccent : p.ink};border:${i === 1 ? 'none' : `4px solid ${p.panelBorder}`};border-radius:26px;padding:30px 18px;text-align:center;">
          <div style="font-size:22px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;opacity:0.85;">${esc(n.label)}</div>
          <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:64px;line-height:1.02;">${esc(n.value)}</div>
        </div>`,
        )
        .join('')}
    </div>
    <div style="background:${p.bgAlt};border-radius:20px;padding:24px 30px;text-align:center;">
      <span style="font-family:${FONT.display};font-style:italic;font-size:32px;color:${p.ink};">${esc(spec.data.caption ?? '')}</span>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

/** CHECKLIST.utility-card: dense, genuinely useful checkbox list. */
export const checklistUtilityCard: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const items = (spec.data.items ?? []).slice(0, 6);
  const rowHeight = Math.floor((height * 0.62) / Math.max(items.length, 1));
  const font = Math.max(24, Math.min(34, Math.floor(rowHeight / 2.6)));
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:24px;">
    ${displayHeadline(spec.headline, { width, height: height * 0.16 }, { max: 78, min: 42 })}
    <div style="flex:1;display:flex;flex-direction:column;gap:16px;min-height:0;">
      ${items
        .map(
          (
            item,
            i,
          ) => `<div data-qa="card" style="flex:1;min-height:0;display:flex;align-items:center;gap:22px;background:${i % 2 === 0 ? p.panel : p.bgAlt};border:3px solid ${p.panelBorder};border-radius:20px;padding:18px 26px;">
          <svg width="46" height="46" viewBox="0 0 48 48" style="flex-shrink:0;"><rect x="5" y="5" width="38" height="38" rx="10" fill="${p.accent}"/><path d="M14 24 L21 31 L34 16" stroke="${p.onAccent}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span style="font-size:${font}px;font-weight:600;line-height:1.25;">${esc(item)}</span>
        </div>`,
        )
        .join('')}
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};

/** SAVINGS_CHALLENGE.challenge-card: bold challenge card with month grid. */
export const challengeCard: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec, p, width, height } = ctx;
  const numbers = spec.data.numbers ?? [];
  return `
  <div style="flex:1;display:flex;flex-direction:column;gap:26px;">
    <div style="background:${p.accent};color:${p.onAccent};border-radius:28px;padding:34px 36px;display:flex;flex-direction:column;gap:12px;">
      ${displayHeadline(spec.headline, { width: width - 72, height: height * 0.18 }, { max: 84, min: 44, color: p.onAccent })}
      ${bodyText(spec.subtitle, { width: width - 72, height: height * 0.07 }, { max: 30, min: 22, color: p.onAccent })}
    </div>
    <div style="flex:1;display:flex;flex-direction:column;gap:22px;min-height:0;">
      <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:14px;flex:1;">
        ${Array.from({ length: 12 }, (_, i) => {
          const done = i < 9;
          return `<div style="border-radius:16px;background:${done ? p.accent : p.bgAlt};border:3px solid ${done ? p.accentDeep : p.panelBorder};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:${done ? p.onAccent : p.inkSoft};">${done ? '✓' : esc(String(i + 1))}</div>`;
        }).join('')}
      </div>
      <div style="display:flex;gap:16px;">
        ${numbers
          .slice(0, 3)
          .map(
            (
              n,
            ) => `<div style="flex:1;min-width:0;text-align:center;background:${p.panel};border:3px solid ${p.panelBorder};border-radius:18px;padding:16px 10px;">
          <div data-qa="financial-value" style="font-family:${FONT.display};font-weight:700;font-size:40px;color:${p.accentDeep};">${esc(n.value)}</div>
          <div style="font-size:20px;color:${p.inkSoft};font-weight:600;margin-top:6px;">${esc(n.label)}</div>
        </div>`,
          )
          .join('')}
      </div>
    </div>
    <div style="text-align:center;">${ctaPill(p, spec.cta)}</div>
  </div>`;
};
