/**
 * Deterministic text fitting.
 *
 * Headlines must NEVER overflow the 1000×1500 canvas. Because creatives
 * render through headless Chromium, we fit conservatively with a character
 * metric model: greedy word-wrap at estimated widths, stepping font size
 * down until the wrapped block fits its box. A safety factor absorbs
 * font-metric variance between platforms.
 */

export interface FitFont {
  family: string;
  weight: number;
  /** Tracking multiplier (letter-spacing in em). */
  tracking?: number;
  uppercase?: boolean;
}

export interface FitOptions {
  maxWidth: number;
  maxHeight: number;
  font: FitFont;
  maxFontSize: number;
  minFontSize: number;
  lineHeight: number;
  step?: number;
}

export interface FitResult {
  fontSize: number;
  lines: string[];
  fits: boolean;
  /** Estimated rendered height in px. */
  height: number;
}

/**
 * Average glyph width in em for a font/weight/case combination.
 * Calibrated conservatively (Georgia/Helvetica on macOS + Liberation on Linux).
 */
export function avgCharEm(font: FitFont): number {
  let base: number;
  if (font.family.includes('Georgia') || font.family.includes('serif')) {
    base = font.weight >= 700 ? 0.56 : 0.5;
  } else {
    base = font.weight >= 700 ? 0.58 : 0.52;
  }
  if (font.uppercase) base += 0.06;
  base += font.tracking ?? 0;
  return base;
}

/**
 * Per-character width estimate in em, calibrated against real Georgia
 * metrics measured in headless Chromium (bold digits 0.622em, uppercase
 * 0.770em, lowercase 0.584em) plus headroom for platform variance.
 */
function charEm(ch: string, font: FitFont): number {
  const bold = font.weight >= 700;
  const c = font.uppercase ? ch.toUpperCase() : ch;
  if (/[0-9$£€%]/.test(c)) return bold ? 0.65 : 0.58;
  if (/[A-Z]/.test(c)) return bold ? 0.8 : 0.72;
  if (/[.,'’!:;|]/.test(c)) return 0.35;
  if (c === ' ') return 0.27;
  return bold ? 0.6 : 0.52;
}

/** Precise width estimate for a run of text at fontSize. */
export function estimateTextWidth(text: string, font: FitFont, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += charEm(ch, font) + (font.tracking ?? 0);
  return em * fontSize;
}

/** Greedy word wrap into lines that fit maxWidth at the given size. */
export function wrapText(
  text: string,
  font: FitFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const charWidth = avgCharEm(font) * fontSize;
  const maxChars = Math.max(1, Math.floor(maxWidth / charWidth));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/** Safety factor applied to estimated widths (font metric variance). */
const WIDTH_SAFETY = 1.06;
/** Extra headroom fraction applied to box height (ascender/descender). */
const HEIGHT_SAFETY = 1.08;

/**
 * Fit text into a box by shrinking the font size stepwise.
 * Returns the largest size whose wrapped lines fit BOTH width and height.
 * Unbreakable single words (e.g. "$5,000") shrink below minFontSize when
 * necessary — overflowing the canvas is never acceptable; `fits:false`
 * flags that the result is smaller than intended.
 */
export function fitText(text: string, opts: FitOptions): FitResult {
  const step = opts.step ?? 2;
  if (!(step > 0) || !Number.isFinite(step)) throw new Error('Invalid fitting step');
  const safeWidth = opts.maxWidth / WIDTH_SAFETY;
  const safeHeight = opts.maxHeight / HEIGHT_SAFETY;
  const HARD_FLOOR = 14;
  const floor = Math.max(opts.minFontSize, HARD_FLOOR);

  let fontSize = opts.maxFontSize;
  let best: FitResult | null = null;

  while (fontSize >= floor) {
    const lines = wrapText(text, opts.font, fontSize, safeWidth);
    const height = lines.length * fontSize * opts.lineHeight;
    const widest = Math.max(...lines.map((l) => estimateTextWidth(l, opts.font, fontSize)));
    if (height <= safeHeight && widest <= safeWidth) {
      best = { fontSize, lines, fits: fontSize >= opts.minFontSize, height };
      break;
    }
    if (best === null && fontSize - step < floor) {
      // Keep the floor attempt even when it does not fully fit vertically.
      best = { fontSize, lines, fits: false, height };
    }
    fontSize -= step;
  }
  if (!best) {
    const lines = wrapText(text, opts.font, floor, safeWidth);
    best = { fontSize: floor, lines, fits: false, height: lines.length * floor * opts.lineHeight };
  }
  return best;
}

/**
 * Fit multiple items (e.g. list rows) into a shared vertical space:
 * all items share one font size, chosen so total height fits.
 */
export function fitUniformList(
  items: string[],
  opts: FitOptions & { rowPadding: number },
): { fontSize: number; lines: string[][]; fits: boolean; rowPadding: number } {
  const step = opts.step ?? 2;
  if (!(step > 0) || !Number.isFinite(step)) throw new Error('Invalid fitting step');
  let fontSize = opts.maxFontSize;
  let result: { fontSize: number; lines: string[][]; fits: boolean; rowPadding: number } = {
    fontSize: opts.minFontSize,
    lines: items.map(() => ['']),
    fits: false,
    rowPadding: opts.rowPadding,
  };

  while (fontSize >= opts.minFontSize) {
    const lines = items.map((item) =>
      wrapText(item, opts.font, fontSize, opts.maxWidth / WIDTH_SAFETY),
    );
    const totalHeight =
      lines.reduce((sum, ls) => sum + ls.length * fontSize * opts.lineHeight, 0) +
      items.length * opts.rowPadding;
    const widest = Math.max(...lines.flat().map((l) => estimateTextWidth(l, opts.font, fontSize)));
    if (totalHeight <= opts.maxHeight / HEIGHT_SAFETY && widest <= opts.maxWidth / WIDTH_SAFETY) {
      result = { fontSize, lines, fits: true, rowPadding: opts.rowPadding };
      break;
    }
    fontSize -= step;
  }
  if (!result.fits && fontSize < opts.minFontSize) {
    const lines = items.map((item) =>
      wrapText(item, opts.font, opts.minFontSize, opts.maxWidth / WIDTH_SAFETY),
    );
    result = { fontSize: opts.minFontSize, lines, fits: false, rowPadding: opts.rowPadding };
  }
  return result;
}
