import {
  FONT_FIT_PROBE,
  REGIONAL_PROBE,
  type FontFitResult,
  type RegionalRenderReport,
} from './v4/font-fit';
import { CANVAS } from './tokens';
import { dHashFromGray, layoutFingerprint } from './perceptual';

/**
 * Creative renderer: HTML -> PNG at exactly 1000×1500 (2:3).
 *
 * The Playwright adapter is the primary renderer. It is loaded dynamically
 * so this package (and the web app) work in environments without a browser
 * installed; the worker service carries the playwright dependency.
 *
 * Render QA v2 runs BEFORE the screenshot: element-level geometry (nothing
 * outside the canvas, nothing important past the safe margins, no
 * clipped/overlapping marked elements, no broken images, no tiny text) plus
 * deterministic design metrics (headline scale, hierarchy ratio, safe-area
 * usage) returned alongside the PNG for operator review.
 *
 * The QA probe is a plain-JS source STRING evaluated in the page — immune to
 * transpiler helper injection (esbuild's __name leaked into function
 * callbacks under tsx and crashed page.evaluate in production).
 */

export interface RenderedCreative {
  png: Buffer;
  width: number;
  height: number;
}

export interface RenderQaIssue {
  kind:
    | 'out-of-canvas'
    | 'past-safe-edge'
    | 'clipped-text'
    | 'text-collision'
    | 'tiny-text'
    | 'broken-image'
    | 'zero-size'
    | 'marked-overlap'
    | 'empty-significant-container'
    | 'repeated-identical-panels';
  detail: string;
}

export interface RenderQaMetrics {
  minFontPx: number;
  headlineFontPx: number | null;
  bodyFontPx: number | null;
  hierarchyRatio: number | null;
  /** Share of the safe area covered by content elements (whitespace balance). */
  contentCoveragePct: number;
  headlineChars: number;
  headlineLines: number;
  /** V4.5 actual-render compositional diagnostics (advisory only). */
  focalAreaShare?: number;
  boxiness?: number;
  whitespaceBalance?: number;
  ctaIntegration?: number | null;
  silhouetteBands?: [number, number, number];
  emptySignificantContainers?: number;
  decorativeDeadMassShare?: number;
  identicalPanelGroups?: number;
  usefulUnits?: number;
  feedProofUnits?: number;
}

export interface RenderQaReport {
  fontFit?: FontFitResult[];
  regional?: RegionalRenderReport;
  passed: boolean;
  issues: RenderQaIssue[];
  metrics: RenderQaMetrics;
  /** V3 perceptual fingerprints from the actual render (when captured). */
  perceptual?: {
    dHash: string;
    layoutFingerprint: {
      grid: string;
      textAreaRatio: number;
      imageAreaRatio: number;
      occupancyRatio: number;
    };
  };
}

export interface CreativeRenderer {
  readonly kind: string;
  render(html: string): Promise<RenderedCreative>;
  close(): Promise<void>;
}

/** Font size below which text is unreadable at Pinterest feed scale. */
export const MIN_FONT_PX = 20;

type PlaywrightBrowser = import('playwright').Browser;
type PlaywrightPage = import('playwright').Page;

export class PlaywrightRenderer implements CreativeRenderer {
  readonly kind = 'playwright';
  private browser: PlaywrightBrowser | null = null;
  private launching: Promise<PlaywrightBrowser> | null = null;

  private async launch(): Promise<PlaywrightBrowser> {
    if (this.browser) return this.browser;
    if (this.launching) return this.launching;
    this.launching = (async () => {
      // Indirect specifier + webpackIgnore keeps bundlers (Next.js web build)
      // from tracing playwright; only the worker actually loads it.
      const moduleName = 'playwright';
      const { chromium } = (await import(
        /* webpackIgnore: true */ moduleName
      )) as typeof import('playwright');
      const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
      this.browser = browser;
      return this.browser;
    })();
    try {
      return await this.launching;
    } catch (error) {
      this.launching = null;
      throw error;
    }
  }

  async render(html: string): Promise<RenderedCreative> {
    const { png } = await this.renderWithQA(html, { failOnQa: true });
    return { png, width: CANVAS.width, height: CANVAS.height };
  }

  /**
   * Render with structured layout QA. `failOnQa: false` returns the report
   * with the screenshot so callers can persist RENDER_BLOCKED details.
   */
  async renderWithQA(
    html: string,
    opts: { failOnQa?: boolean } = {},
  ): Promise<{ png: Buffer; width: number; height: number; qa: RenderQaReport }> {
    const browser = await this.launch();
    const context = await browser.newContext({
      viewport: { width: CANVAS.width, height: CANVAS.height },
      deviceScaleFactor: 1,
    });
    try {
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      // Let webfonts/layout settle (local file fonts only; still cheap).
      await page.evaluate('document.fonts.ready');
      const fontFit = await page.evaluate<FontFitResult[]>(FONT_FIT_PROBE);
      const qa = await collectQa(page);
      if (fontFit.length) {
        qa.fontFit = fontFit;
        qa.regional = await page.evaluate<RegionalRenderReport>(REGIONAL_PROBE);
      }
      for (const fit of fontFit.filter((f) => !f.passed))
        qa.issues.push({
          kind: 'clipped-text',
          detail: 'REGION_OVERFLOW: ' + fit.region + ' at minimum font size',
        });
      qa.passed = qa.issues.length === 0;
      const png = await page.screenshot({
        clip: { x: 0, y: 0, width: CANVAS.width, height: CANVAS.height },
        type: 'png',
      });
      // V3 perceptual fingerprints from the ACTUAL render: dHash via an
      // in-page canvas downscale of the screenshot, and the DOM-box layout
      // fingerprint (geometry only — words are abstracted away).
      const perceptual = await collectPerceptual(page, png).catch(() => null);
      if (perceptual) qa.perceptual = perceptual;
      await page.close();
      const width = png.readUInt32BE(16),
        height = png.readUInt32BE(20);
      if (
        png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        width !== CANVAS.width ||
        height !== CANVAS.height
      )
        throw new Error('Invalid PNG dimensions');
      if (opts.failOnQa !== false && !qa.passed)
        throw new Error(
          `Render QA failed: ${qa.issues.map((i) => `${i.kind}: ${i.detail}`).join('; ')}`,
        );
      return { png, width, height, qa };
    } finally {
      await context.close();
    }
  }

  /** Owned PNG → bounded JPEG review payload. Not persisted or logged. */
  async reviewImage(png: Buffer): Promise<Buffer> {
    if (
      png.length > 8_000_000 ||
      png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(16) !== 1000 ||
      png.readUInt32BE(20) !== 1500
    )
      throw new Error('Invalid owned creative review asset');
    const browser = await this.launch();
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const uri = JSON.stringify('data:image/png;base64,' + png.toString('base64'));
      const jpeg = await page.evaluate<string>(
        `(async()=>{const i=new Image();i.src=${uri};await i.decode();const c=document.createElement('canvas');c.width=800;c.height=1200;c.getContext('2d').drawImage(i,0,0,800,1200);return c.toDataURL('image/jpeg',0.85).split(',')[1]})()`,
      );
      const bytes = Buffer.from(jpeg, 'base64');
      if (bytes.length > 1_000_000) throw new Error('Review payload too large');
      return bytes;
    } finally {
      await context.close();
    }
  }

  async close(): Promise<void> {
    await this.browser?.close();
    this.browser = null;
    this.launching = null;
  }
}

/**
 * Capture the 9×8 grayscale matrix (for dHash) plus the quantized DOM-box
 * grid inside the page: the screenshot is drawn to a tiny canvas and read
 * back. Implemented as a plain-JS STRING (like the QA probe) so transpiler
 * helpers (esbuild __name) can never leak into the page context.
 */
async function collectPerceptual(
  page: PlaywrightPage,
  png: Buffer,
): Promise<NonNullable<RenderQaReport['perceptual']>> {
  const dataUrl = JSON.stringify(`data:image/png;base64,${png.toString('base64')}`);
  const expr = [
    '(async () => {',
    '  const img = new Image();',
    '  img.src = ' + dataUrl + ';',
    '  await img.decode();',
    '  const cols = 8, rows = 9;',
    '  const canvas = document.createElement("canvas");',
    '  canvas.width = cols; canvas.height = rows;',
    '  const ctx = canvas.getContext("2d");',
    '  ctx.drawImage(img, 0, 0, cols, rows);',
    '  const d = ctx.getImageData(0, 0, cols, rows).data;',
    '  const gray = [];',
    '  for (let r = 0; r < rows; r++) {',
    '    const row = [];',
    '    for (let c = 0; c < cols; c++) {',
    '      const i = (r * cols + c) * 4;',
    '      row.push(Math.round(0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2]));',
    '    }',
    '    gray.push(row);',
    '  }',
    '  const boxes = [];',
    '  const walk = (el) => {',
    '    const kind = el.getAttribute && el.getAttribute("data-qa");',
    '    if (kind && kind !== "content") { const r = el.getBoundingClientRect(); boxes.push({ x: r.left, y: r.top, width: r.width, height: r.height, kind }); }',
    '    for (const child of (el.children || [])) walk(child);',
    '  };',
    '  walk(document.body);',
    '  document.querySelectorAll("img").forEach((el) => {',
    '    const r = el.getBoundingClientRect();',
    '    if (r.width > 200 && r.height > 200) boxes.push({ x: r.left, y: r.top, width: r.width, height: r.height, kind: "image" });',
    '  });',
    '  return { gray, boxes };',
    '})()',
  ].join('\n');
  const result = await page.evaluate<{
    gray: number[][];
    boxes: { x: number; y: number; width: number; height: number; kind: string }[];
  }>(expr);
  return {
    dHash: dHashFromGray(result.gray),
    layoutFingerprint: layoutFingerprint(result.boxes, {
      width: CANVAS.width,
      height: CANVAS.height,
    }),
  };
}

interface ProbeResult {
  issues: { kind: string; detail: string }[];
  metrics: {
    minFontPx: number;
    headlineFontPx: number | null;
    bodyFontPx: number | null;
    contentCoveragePct: number;
    headlineChars: number;
    headlineLines: number;
    ctaFontPx?: number | null;
    heroFontPx?: number | null;
    focalAreaShare?: number;
    boxiness?: number;
    whitespaceBalance?: number;
    ctaIntegration?: number | null;
    silhouetteBands?: [number, number, number];
  };
}

/** Element-level layout QA + design metrics, executed inside the page. */
async function collectQa(page: PlaywrightPage): Promise<RenderQaReport> {
  const probe: ProbeResult = await page.evaluate(buildProbeScript());
  const metrics: RenderQaMetrics = {
    ...probe.metrics,
    hierarchyRatio:
      probe.metrics.headlineFontPx && probe.metrics.bodyFontPx
        ? Math.round((probe.metrics.headlineFontPx / probe.metrics.bodyFontPx) * 10) / 10
        : null,
  };
  return {
    passed: probe.issues.length === 0,
    issues: probe.issues as RenderQaIssue[],
    metrics,
  };
}

/**
 * The in-page probe as plain JS source (single-quoted lines only; no template
 * literals) so no transpiler helper can leak into the evaluated code.
 */
function buildProbeScript(): string {
  return [
    '(() => {',
    'const W = 1000, H = 1500, M = 70;',
    'const feedGate = document.body.dataset.feedGate === "v44";',
    'const hookKind = document.body.dataset.hookKind || "STATEMENT";',
    'let ctaFontPx = null;',
    'let heroPxProbe = null;',
    // The canvas anchor is the largest .anchor-marked element (hero number, giant KPI, receipt total, equation result, final step).',
    'for (const ael of Array.from(document.querySelectorAll(".anchor"))) { const fs = parseFloat(getComputedStyle(ael).fontSize); if (Number.isFinite(fs)) heroPxProbe = Math.max(heroPxProbe || 0, fs); }',
    'const safeRight = W - M + 1, safeLeft = M - 1, safeBottom = H - M + 1, safeTop = M - 1;',
    'const minFont = ' + MIN_FONT_PX + ';',
    'const issues = [];',
    'let minFontPx = Infinity, headlineFontPx = null, bodyFontPx = null, headlineChars = 0;',
    'for (const img of Array.from(document.images)) {',
    '  if (!img.complete || img.naturalWidth === 0) issues.push({ kind: "broken-image", detail: "image failed to load: " + String(img.src || "").slice(0, 60) });',
    '}',
    'const marked = [];',
    'const contentBoxes = [];',
    'for (const el of Array.from(document.body.querySelectorAll("*"))) {',
    '  if (el.closest("svg,script,style")) continue;',
    '  const r = el.getBoundingClientRect();',
    '  if (r.width === 0 && r.height === 0) {',
    '    if (el.hasAttribute("data-qa")) issues.push({ kind: "zero-size", detail: "marked element " + el.getAttribute("data-qa") + " has zero size" });',
    '    continue;',
    '  }',
    '  if (r.right > W + 0.5 || r.left < -0.5 || r.bottom > H + 0.5 || r.top < -0.5) {',
    '    issues.push({ kind: "out-of-canvas", detail: "<" + el.tagName.toLowerCase() + "> " + Math.round(r.left) + "," + Math.round(r.top) + " to " + Math.round(r.right) + "," + Math.round(r.bottom) + " " + String(el.textContent || "").trim().slice(0, 30) });',
    '  }',
    '  const qaAttr = el.getAttribute("data-qa");',
    '  if (qaAttr) {',
    '    marked.push({ qa: qaAttr, rect: r });',
    '    if (qaAttr === "content" || qaAttr === "body") contentBoxes.push(r);',
    '    if ((qaAttr === "headline" || qaAttr === "cta" || qaAttr === "financial-value") && (r.right > safeRight || r.left < safeLeft || r.bottom > safeBottom || r.top < safeTop)) {',
    '      issues.push({ kind: "past-safe-edge", detail: qaAttr + " outside safe margins (" + Math.round(r.left) + "," + Math.round(r.top) + " to " + Math.round(r.right) + "," + Math.round(r.bottom) + ")" });',
    '    }',
    '  } else if (r.right > safeRight + 2 || r.left < safeLeft - 2) {',
    '    const text = String(el.textContent || "").trim();',
    '    if (text && el.children.length === 0) issues.push({ kind: "past-safe-edge", detail: "text \\"" + text.slice(0, 30) + "\\" crosses the safe edge (right=" + Math.round(r.right) + ", left=" + Math.round(r.left) + ")" });',
    '  }',
    '  if (qaAttr === "content" || el.classList.contains("content")) contentBoxes.push(r);',
    '}',
    'const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);',
    'const boxes = [];',
    'while (walker.nextNode()) {',
    '  const node = walker.currentNode;',
    '  if (!node.textContent || !node.textContent.trim() || (node.parentElement && node.parentElement.closest("svg,script,style"))) continue;',
    '  const range = document.createRange(); range.selectNodeContents(node);',
    '  const parentStyle = node.parentElement ? getComputedStyle(node.parentElement) : null;',
    '  const font = parentStyle ? parseFloat(parentStyle.fontSize) : NaN;',
    '  if (Number.isFinite(font)) {',
    '    minFontPx = Math.min(minFontPx, font);',
    '    const holder = node.parentElement ? node.parentElement.closest("[data-qa]") : null;',
    '    const qaAttr = holder ? holder.getAttribute("data-qa") : null;',
    '    if (qaAttr === "headline") { headlineFontPx = Math.max(headlineFontPx || 0, font); headlineChars += node.textContent.trim().length; }',
    '    else if (qaAttr === "cta") { ctaFontPx = Math.max(ctaFontPx || 0, font); }',
    '    else if (qaAttr === "body" || qaAttr === "content") { const anchorSkip = node.parentElement && node.parentElement.closest(".anchor"); if (!anchorSkip) bodyFontPx = Math.max(bodyFontPx || 0, font); }',
    '  }',
    '  for (const rect of Array.from(range.getClientRects())) {',
    '    if (!rect.width || !rect.height) continue;',
    '    const text = node.textContent.trim().slice(0, 55);',
    '    if (rect.left < safeLeft || rect.right > safeRight || rect.top < safeTop || rect.bottom > safeBottom) issues.push({ kind: "past-safe-edge", detail: "Outside safe margins: " + text });',
    '    if (Number.isFinite(font) && font < minFont) issues.push({ kind: "tiny-text", detail: font + "px \\"" + text.slice(0, 30) + "\\" (min " + minFont + "px)" });',
    '    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {',
    '      const style = getComputedStyle(parent);',
    '      const bounds = parent.getBoundingClientRect();',
    '      if ((style.overflow === "hidden" || style.overflow === "clip") && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)) issues.push({ kind: "clipped-text", detail: "Clipped text: " + text });',
    '    }',
    '    const pr = node.parentElement.getBoundingClientRect();',
    '    boxes.push({ text: text, rect: { left: rect.left, top: Math.max(rect.top, pr.top), right: rect.right, bottom: Math.min(rect.bottom, pr.bottom) } });',
    '  }',
    '}',
    'for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {',
    '  const a = boxes[i], b = boxes[j];',
    '  const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);',
    '  const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);',
    '  if (ox > 2 && oy > 2) issues.push({ kind: "text-collision", detail: a.text + " / " + b.text });',
    '}',
    'const important = marked.filter((m) => m.qa === "headline" || m.qa === "cta" || m.qa === "financial-value");',
    'for (let i = 0; i < important.length; i++) for (let j = i + 1; j < important.length; j++) {',
    '  const a = important[i], b = important[j];',
    '  if (a.qa === b.qa) continue;',
    '  const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);',
    '  const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);',
    '  if (ox > 2 && oy > 2) issues.push({ kind: "marked-overlap", detail: a.qa + " overlaps " + b.qa });',
    '}',
    'if (feedGate) {',
    '  const hookMin = 58, heroMin = 96, ctaMin = 30, minText = 26;',
    '  if (headlineFontPx !== null && headlineFontPx < hookMin) issues.push({ kind: "feed-hook", detail: "hook " + headlineFontPx + "px is unreadable at feed size (min " + hookMin + "px)" });',
    '  const heroNode = document.querySelector("[data-region=\\"heroNumber\\"] > div, .giant-kpi > div:first-child > div:first-child, .receipt-total > span:last-child");',
    '  if (heroNode) heroPxProbe = parseFloat(getComputedStyle(heroNode).fontSize);',
    '  if (hookKind === "NUMBER" && (heroPxProbe === null || heroPxProbe < heroMin)) issues.push({ kind: "feed-hero", detail: "hero number " + (heroPxProbe || 0) + "px is unreadable at feed size (min " + heroMin + "px)" });',
    '  if (ctaFontPx !== null && ctaFontPx < ctaMin) issues.push({ kind: "feed-cta", detail: "CTA " + ctaFontPx + "px is unreadable at feed size (min " + ctaMin + "px)" });',
    '  if (Number.isFinite(minFontPx) && minFontPx < minText) issues.push({ kind: "feed-min-text", detail: "smallest text " + minFontPx + "px vanishes at feed size (min " + minText + "px)" });',
    // The hierarchy anchor is the canvas's dominant element — hook OR hero —
    // matching the visual-profile anchor definition (a statement hook with a
    // dominant number beside it is not a flat hierarchy).
    '  var hookPx = Math.max(headlineFontPx || 0, heroPxProbe || 0);',
    '  if (hookPx && bodyFontPx && hookPx / bodyFontPx < 2.0) issues.push({ kind: "feed-hierarchy", detail: "hook " + hookPx + "px / body " + bodyFontPx + "px ratio " + (hookPx / bodyFontPx).toFixed(2) + " is flat (min 2.0)" });',
    '}',
    'const headlineLines = document.querySelectorAll("[data-qa=\\"headline\\"] > div").length || (headlineChars > 0 ? 1 : 0);',
    'const safeArea = (W - 2 * M) * (H - 2 * M);',
    'let covered = 0;',
    'const coverageRects = [];',
    // V4.5 compositional diagnostics use semantic boxes already collected by QA.
    // They are advisory: no existing hard gate is weakened or replaced.
    'const area = (r) => Math.max(0, r.width) * Math.max(0, r.height);',
    'const qaBox = (name) => marked.find((m) => m.qa === name)?.rect || null;',
    'const focalRect = qaBox("financial-value") || document.querySelector(".anchor, [data-region=\\"TARGET\\"], [data-region=\\"DESTINATION\\"], [data-region=\\"RESULT\\"], [data-region=\\"QUESTION\\"]")?.getBoundingClientRect() || null;',
    'const ctaRect = qaBox("cta") || document.querySelector("[data-region=\\"NEXT_STEP\\"]")?.getBoundingClientRect() || null;',
    'const contentArea = contentBoxes.reduce((sum, r) => sum + area(r), 0);',
    'const focalAreaShare = focalRect ? Math.round((area(focalRect) / Math.max(1, safeArea)) * 1000) / 1000 : 0;',
    'const boxCandidates = Array.from(document.querySelectorAll("section[data-v45-node], [data-qa=\\"content\\"]"));',
    'const genericKinds = new Set(["PANEL", "CARD", "TABLE", "GRID", "STACK", "CALENDAR", "PAPER_REGION", "RECEIPT_REGION", "SPREADSHEET_REGION"]);',
    'const panelCount = boxCandidates.filter((el) => genericKinds.has(el.getAttribute("data-v45-node") || "")).length;',
    'const boxiness = Math.round(Math.min(1, panelCount / Math.max(1, boxCandidates.length)) * 1000) / 1000;',
    'const significant = boxCandidates.filter((el) => { const r = el.getBoundingClientRect(); return area(r) / safeArea >= 0.035 && genericKinds.has(el.getAttribute("data-v45-node") || ""); });',
    'const inkFor = (el) => Array.from(el.querySelectorAll("*:not(script):not(style),img,svg")).some((child) => { const r = child.getBoundingClientRect(); return area(r) > 16 && (child.textContent || "").trim().length > 0 || child.tagName === "IMG" || child.tagName === "SVG"; });',
    'const emptySignificant = significant.filter((el) => !inkFor(el) && !el.hasAttribute("data-v45-intentional"));',
    'for (const el of emptySignificant) issues.push({ kind: "empty-significant-container", detail: (el.getAttribute("data-region") || el.getAttribute("data-v45-node") || "container") + " has significant bounds but no visible ink/content" });',
    'const decorativeNodes = Array.from(document.querySelectorAll("*")).filter((el) => el.getAttribute("data-v45-role") === "decor");',
    'const deadMass = decorativeNodes.reduce((sum, el) => { const r = el.getBoundingClientRect(); const hasInk = inkFor(el); const intentional = el.hasAttribute("data-v45-intentional") || ["PAPER_REGION", "RECEIPT_REGION", "SPREADSHEET_REGION"].includes(el.getAttribute("data-v45-node") || ""); return sum + (!intentional && !hasInk && area(r) / safeArea >= 0.05 ? area(r) : 0); }, 0);',
    'const decorativeDeadMassShare = Math.round((deadMass / safeArea) * 1000) / 1000;',
    'const panelSectionKinds = new Set(["CARD", "GRID", "STACK", "PANEL"]);',
    'const panelRects = boxCandidates.filter((el) => panelSectionKinds.has(el.getAttribute("data-v45-node") || "")).map((el) => el.getBoundingClientRect());',
    'let identicalPanelGroups = 0;',
    'for (const a of panelRects) {',
    '  const twins = panelRects.filter((b) => b !== a && Math.abs(a.width - b.width) <= 2 && Math.abs(a.height - b.height) <= 2).length;',
    '  if (twins >= 3) identicalPanelGroups++;',
    '}',
    'if (identicalPanelGroups > 0) issues.push({ kind: "repeated-identical-panels", detail: identicalPanelGroups + " panel section(s) repeat an identical box 4+ times — dashboard/document rhythm" });',
    // V5 information-value: distinct useful units a viewer actually learns —
    // fact-bearing text (money/percent/count) at readable size, outside the
    // hook and CTA. Under-informative and over-complete pins fail here.
    'const unitSeen = new Set();',
    'let usefulUnits = 0;',
    'let feedProofUnits = 0;',
    // Article-artifact renderer marks only canonical source-bound semantic nodes.
    // This recognizes nonnumeric alternatives/actions without inventing numeric proof.
    'for (const el of Array.from(document.querySelectorAll("[data-artifact-claim]"))) {',
    '  const key = el.getAttribute("data-artifact-claim"); if (unitSeen.has(key)) continue; unitSeen.add(key);',
    '  const text = String(el.textContent || "").trim();',
    '  const children = Array.from(el.querySelectorAll("*"));',
    '  const font = Math.min(...children.filter(c => c.textContent.trim()).map(c => parseFloat(getComputedStyle(c).fontSize)));',
    '  const rect = el.getBoundingClientRect();',
    '  if (text && rect.width > 0 && rect.height > 0 && font >= 26) { usefulUnits++; if (font >= 34) feedProofUnits++; }',
    '}',
    'const unitWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);',
    'while (unitWalker.nextNode()) {',
    '  const un = unitWalker.currentNode;',
    '  const ut = String(un.textContent || "").trim();',
    '  if (!ut || !/[$%]|\\d/.test(ut)) continue;',
    '  const uParent = un.parentElement;',
    '  if (uParent && uParent.closest("[data-artifact-claim]")) continue;',
    '  const uHolder = uParent ? uParent.closest("[data-qa]") : null;',
    '  const uQa = uHolder ? uHolder.getAttribute("data-qa") : null;',
    '  if (uQa === "headline" || uQa === "cta") continue;',
    '  const uFont = uParent ? parseFloat(getComputedStyle(uParent).fontSize) : NaN;',
    '  if (!Number.isFinite(uFont) || uFont < 26) continue;',
    '  const uSection = uParent ? uParent.closest("section[data-v45-node]") : null;',
    '  const uKey = (uSection ? uSection.getAttribute("data-region") : "root") + "|" + ut.slice(0, 20);',
    '  if (unitSeen.has(uKey)) continue;',
    '  unitSeen.add(uKey);',
    '  usefulUnits++;',
    '  if (uFont >= 34) feedProofUnits++;',
    '}',
    'const bandTotals = [0, 0, 0];',
    'for (const r of contentBoxes) { const mid = (r.top + r.bottom) / 2; const band = mid < H / 3 ? 0 : mid < (H * 2) / 3 ? 1 : 2; bandTotals[band] += area(r); }',
    'const bandSum = Math.max(1, bandTotals[0] + bandTotals[1] + bandTotals[2]);',
    'const silhouetteBands = bandTotals.map((n) => Math.round((n / bandSum) * 1000) / 1000);',
    'const bandSpread = Math.max(...silhouetteBands) - Math.min(...silhouetteBands);',
    'const whitespaceBalance = Math.round(Math.max(0, 1 - bandSpread) * 1000) / 1000;',
    'const nearestContent = ctaRect ? contentBoxes.reduce((best, r) => { const d = Math.abs(ctaRect.top - r.bottom); return d < best ? d : best; }, H) : null;',
    'const ctaIntegration = nearestContent === null ? null : Math.round(Math.max(0, 1 - nearestContent / H) * 1000) / 1000;',
    'const sorted = contentBoxes.slice().sort((a, b) => b.width * b.height - a.width * a.height);',
    'for (const r of sorted) {',
    '  const x1 = Math.max(r.left, M), y1 = Math.max(r.top, M), x2 = Math.min(r.right, W - M), y2 = Math.min(r.bottom, H - M);',
    '  if (x2 <= x1 || y2 <= y1) continue;',
    '  const overlaps = coverageRects.some((c) => Math.min(x2, c.right) - Math.max(x1, c.left) > 0 && Math.min(y2, c.bottom) - Math.max(y1, c.top) > 0);',
    '  if (!overlaps) { covered += (x2 - x1) * (y2 - y1); coverageRects.push({ left: x1, top: y1, right: x2, bottom: y2 }); }',
    '}',
    'const seen = new Set();',
    'const dedup = issues.filter((i) => { const k = i.kind + "|" + i.detail; if (seen.has(k)) return false; seen.add(k); return true; });',
    'return { issues: dedup.slice(0, 40), metrics: { minFontPx: Number.isFinite(minFontPx) ? minFontPx : 0, headlineFontPx: headlineFontPx, bodyFontPx: bodyFontPx, contentCoveragePct: Math.round((covered / safeArea) * 100), headlineChars: headlineChars, headlineLines: headlineLines, ctaFontPx: ctaFontPx, heroFontPx: heroPxProbe, focalAreaShare: focalAreaShare, boxiness: boxiness, whitespaceBalance: whitespaceBalance, ctaIntegration: ctaIntegration, silhouetteBands: silhouetteBands, emptySignificantContainers: emptySignificant.length, decorativeDeadMassShare: decorativeDeadMassShare, identicalPanelGroups: identicalPanelGroups, usefulUnits: usefulUnits, feedProofUnits: feedProofUnits } };',
    '})()',
  ].join('\n');
}
