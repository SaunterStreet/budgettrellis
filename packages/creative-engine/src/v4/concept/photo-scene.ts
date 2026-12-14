/** Offline/unadmitted PHOTO relationship study. Historical layouts are untouched.
 * Subject placement is an explicitly reviewed input, never an inferred claim
 * about arbitrary source images. Original bytes remain the reproducible source.
 */
import { createHash } from 'node:crypto';
import { palette } from '../../tokens';
import type { CreativeFactSheet } from '../../facts';

export const PHOTO_SCENE_VERSION = 'photo-scene-study@1';
export interface PhotoScenePlacement {
  sourceSha256: string;
  sourceWidth: number;
  sourceHeight: number;
  /** Normalized source-space region certified to contain no meaningful subject. */
  negativeSpace: { x: number; y: number; width: number; height: number };
  /** Normalized center of the owned source's savings object. */
  subject: { x: number; y: number };
}
export interface PhotoSceneInput {
  sourceBytes: Buffer;
  mime: 'image/jpeg' | 'image/png';
  placement: PhotoScenePlacement;
  facts: CreativeFactSheet;
}
const money = (n: number) =>
  `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

export function renderPhotoScene(input: PhotoSceneInput) {
  const { placement: p, facts } = input;
  const sha = createHash('sha256').update(input.sourceBytes).digest('hex');
  if (sha !== p.sourceSha256) throw new Error('PHOTO_SCENE_SOURCE_IDENTITY_MISMATCH');
  const monthly = facts.targets.find((f) => f.cadence === 'MONTHLY');
  if (
    !monthly ||
    facts.currency !== 'USD' ||
    facts.months !== 12 ||
    monthly.periods !== 12 ||
    !Number.isFinite(monthly.amount) ||
    monthly.amount <= 0 ||
    monthly.amount > 9999 ||
    Math.abs(monthly.amount * 12 - facts.goalDollars) > 0.061
  )
    throw new Error('PHOTO_SCENE_FACT_CONTRACT');
  if (
    ![
      p.sourceWidth,
      p.sourceHeight,
      p.negativeSpace.x,
      p.negativeSpace.y,
      p.negativeSpace.width,
      p.negativeSpace.height,
      p.subject.x,
      p.subject.y,
    ].every(Number.isFinite) ||
    !(p.sourceWidth > 0 && p.sourceHeight > 0) ||
    p.negativeSpace.x < 0 ||
    p.negativeSpace.y < 0 ||
    p.negativeSpace.width <= 0 ||
    p.negativeSpace.height <= 0 ||
    p.negativeSpace.x + p.negativeSpace.width > 1 ||
    p.negativeSpace.y + p.negativeSpace.height > 1
  )
    throw new Error('PHOTO_SCENE_SOURCE_GEOMETRY');
  // Cover crop anchored at top: image participates in the scene, not a 420px strip.
  const scale = Math.max(1000 / p.sourceWidth, 1200 / p.sourceHeight);
  const cropX = (p.sourceWidth * scale - 1000) / 2;
  const map = (x: number, y: number) => ({
    x: x * p.sourceWidth * scale - cropX,
    y: y * p.sourceHeight * scale,
  });
  const negative = {
    ...map(p.negativeSpace.x, p.negativeSpace.y),
    width: p.negativeSpace.width * p.sourceWidth * scale,
    height: p.negativeSpace.height * p.sourceHeight * scale,
  };
  const subject = map(p.subject.x, p.subject.y);
  const headline = { x: 70, y: 145, width: 820, height: 290 };
  if (
    negative.x > headline.x ||
    negative.y > headline.y ||
    negative.x + negative.width < headline.x + headline.width ||
    negative.y + negative.height < headline.y + headline.height ||
    subject.x < 550 ||
    subject.x > 900 ||
    subject.y < 650 ||
    subject.y > 1060
  )
    throw new Error('PHOTO_SCENE_PLACEMENT_INCOMPATIBLE');
  const t = palette('sage');
  const month = money(monthly.amount);
  const target = money(facts.goalDollars);
  const sum = (periods: number) => money(Math.round(monthly.amount * periods * 100) / 100);
  const values = [1, 6, 12].map((n) => ({ periods: n, value: sum(n) }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{width:1000px;height:1500px;overflow:hidden;background:${t.bg};color:${t.ink};font-family:Georgia,serif}.text{position:absolute}.sans{font-family:Arial,sans-serif}</style></head><body>
  <div style="position:absolute;inset:0 0 auto;height:1200px;overflow:hidden"><img alt="" src="data:${input.mime};base64,${input.sourceBytes.toString('base64')}" style="position:absolute;width:${p.sourceWidth * scale}px;height:${p.sourceHeight * scale}px;left:${-cropX}px;top:0"/></div>
  <div class="text sans" style="left:70px;top:75px;font-size:24px;font-weight:700;letter-spacing:3px">BUDGETTRELLIS</div>
  <div class="text" data-qa="headline" style="left:70px;top:145px;width:820px;font-size:76px;line-height:1.24;font-weight:700">A buffer grows<br>one transfer<br>at a time.</div>
  <div class="text sans" data-qa="body" style="left:70px;top:461px;width:820px;font-size:34px">${escape(target)} goal · one year · a repeatable habit</div>
  <svg width="1000" height="1200" style="position:absolute;top:0;left:0" aria-hidden="true"><path d="M 345 793 C 450 790, 438 870, ${subject.x - 115} ${subject.y}" fill="none" stroke="${t.ink}" stroke-width="5"/><path d="M ${subject.x - 139} ${subject.y - 14} L ${subject.x - 115} ${subject.y} L ${subject.x - 141} ${subject.y + 8}" fill="none" stroke="${t.ink}" stroke-width="5"/></svg>
  <div class="text" style="left:60px;top:700px;width:285px;padding:24px 18px;background:${t.bg};"><div class="sans" style="font-size:27px">MONTHLY TRANSFER</div><div data-qa="financial-value" style="font-size:62px;font-weight:700;line-height:1.3">${escape(month)}</div><div class="sans" style="font-size:31px">each month</div></div>
  <div style="position:absolute;left:60px;top:1080px;width:880px;height:290px;background:${t.bg};padding:27px 30px;border-top:5px solid ${t.ink}"><div class="sans" data-qa="body" style="font-size:27px">ILLUSTRATIVE DEPOSITS · NOT CURRENT BALANCE</div><div style="display:flex;justify-content:space-between;margin-top:26px">${values.map((v) => `<div style="width:240px"><div class="sans" style="font-size:28px">MONTH ${v.periods}</div><div data-qa="financial-value" style="font-size:43px;line-height:1.3;font-weight:700">${escape(v.value)}</div><div style="margin-top:18px;width:${(v.periods / 12) * 220}px;height:19px;background:${t.accent}"></div></div>`).join('')}</div></div>
  <div class="text sans" data-qa="cta" style="left:70px;top:1390px;font-size:31px;font-weight:700">Build your transfer routine →</div>
  </body></html>`;
  return {
    html,
    version: PHOTO_SCENE_VERSION,
    admitted: false as const,
    sourceSha256: sha,
    crop: { scale, x: cropX, y: 0, viewport: { width: 1000, height: 1200 } },
    subject,
    manifest: {
      cadence: 'MONTHLY',
      periods: 12,
      target: facts.goalDollars,
      deposit: monthly.amount,
      illustrative: true,
      checkpoints: values,
    },
    densityUnits: 4,
  };
}
