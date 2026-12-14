import type { LayoutContext, LayoutRenderer } from './shared';
import { displayHeadline, bodyText, ctaPill } from './shared';
import { esc } from '../tokens';

/**
 * AI-ASSISTED layouts (F-series): a Runway-generated photograph sits behind
 * a deterministic overlay. The AI image NEVER contains text (see
 * visual-prompts.ts); headline, numbers, CTA and branding come from here.
 * Cream-on-scrim text guarantees readability over variable imagery (F14).
 */

const CREAM = '#F4EFE4';

export const editorialPhotoCover: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:26px;">
    ${displayHeadline(spec.headline, { width: ctx.width, height: ctx.height * 0.42 }, { max: 96, min: 44, align: 'left', color: CREAM, shadow: true })}
    ${spec.subtitle ? bodyText(spec.subtitle, { width: ctx.width * 0.92, height: ctx.height * 0.14 }, { max: 34, min: 22, color: 'rgba(244,239,228,0.92)' }) : ''}
    ${ctaPill(ctx.p, spec.cta, { solid: true })}
  </div>`;
};

export const editorialPhotoSplit: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec } = ctx;
  const photo =
    typeof spec.data.backgroundImage === 'string' ? String(spec.data.backgroundImage) : '';
  return `
  <div style="flex:1;display:flex;gap:0;">
    <div style="width:46%;position:relative;overflow:hidden;border-radius:24px;">
      ${photo ? `<img src="${esc(photo)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />` : ''}
    </div>
    <div style="width:54%;display:flex;flex-direction:column;justify-content:center;gap:24px;padding-left:38px;">
      ${displayHeadline(spec.headline, { width: ctx.width * 0.5, height: ctx.height * 0.5 }, { max: 72, min: 36, align: 'left', color: CREAM, shadow: true })}
      ${spec.subtitle ? bodyText(spec.subtitle, { width: ctx.width * 0.5, height: ctx.height * 0.18 }, { max: 30, min: 20, color: 'rgba(244,239,228,0.9)' }) : ''}
      ${ctaPill(ctx.p, spec.cta)}
    </div>
  </div>`;
};

export const illustrationPhotoScene: LayoutRenderer = (ctx: LayoutContext) => {
  const { spec } = ctx;
  return `
  <div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
    ${displayHeadline(spec.headline, { width: ctx.width, height: ctx.height * 0.34 }, { max: 78, min: 38, align: 'center', color: CREAM, shadow: true })}
    <div style="display:flex;flex-direction:column;align-items:center;gap:18px;">
      ${spec.data.caption ? bodyText(spec.data.caption, { width: ctx.width * 0.8, height: ctx.height * 0.12 }, { max: 30, min: 20, align: 'center', color: 'rgba(244,239,228,0.92)' }) : ''}
      ${ctaPill(ctx.p, spec.cta, { solid: true })}
    </div>
  </div>`;
};
