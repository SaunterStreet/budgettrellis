import { describe, expect, it } from 'vitest';
import { evaluateCompositionQuality } from './composition-quality';
import { PlaywrightRenderer } from '../renderer';

describe('V4.5 compositional quality diagnostics', () => {
  it('rewards a dominant focal area and balanced bands', () => {
    const report = evaluateCompositionQuality({
      focalAreaShare: 0.28,
      boxiness: 0.2,
      whitespaceBalance: 0.85,
      ctaIntegration: 0.8,
      silhouetteBands: [0.32, 0.4, 0.28],
      contentCoveragePct: 38,
    });
    expect(report.focalAreaShare).toBeGreaterThan(0.9);
    expect(report.overall).toBeGreaterThan(0.7);
    expect(report.accidentalDeadSpace).toBeGreaterThan(0.8);
  });

  it('flags a tiny focal object stranded in quiet canvas', () => {
    const report = evaluateCompositionQuality({
      focalAreaShare: 0.02,
      boxiness: 0.9,
      whitespaceBalance: 0.2,
      ctaIntegration: 0.1,
      silhouetteBands: [0.05, 0.05, 0.9],
      contentCoveragePct: 8,
    });
    expect(report.focalAreaShare).toBeLessThan(0.2);
    expect(report.accidentalDeadSpace).toBeLessThan(0.3);
    expect(report.overall).toBeLessThan(0.4);
  });

  it('is deterministic and accepts intentionally asymmetric but focal layouts', () => {
    const input = {
      focalAreaShare: 0.24,
      boxiness: 0.15,
      whitespaceBalance: 0.5,
      ctaIntegration: 0.7,
      silhouetteBands: [0.6, 0.25, 0.15],
      contentCoveragePct: 24,
    };
    expect(evaluateCompositionQuality(input)).toEqual(evaluateCompositionQuality(input));
    expect(evaluateCompositionQuality(input).overall).toBeGreaterThan(0.6);
  });

  it('captures the new metrics from actual Chromium geometry', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      const html =
        '<!doctype html><html><body data-feed-gate="v44" data-hook-kind="NUMBER" data-composition="v45-test" style="width:1000px;height:1500px;position:relative;margin:0;background:#f5f1e8"><section data-region="hero" data-qa="financial-value" class="anchor content" style="position:absolute;left:70px;top:250px;width:760px;height:260px;background:#275d47"><div data-fit-max="120" data-fit-min="80" style="font-size:100px;color:white">$5,000</div></section><section data-region="body" data-qa="body" class="content" style="position:absolute;left:70px;top:650px;width:600px;height:220px"><div style="font-size:36px">One goal, one repeatable habit.</div></section><section data-region="cta" data-qa="cta" style="position:absolute;left:70px;top:1250px;width:360px;height:70px;background:#275d47"><div style="font-size:34px;color:white">See the plan</div></section></body></html>';
      const out = await renderer.renderWithQA(html, { failOnQa: false });
      expect(out.qa.metrics.focalAreaShare).toBeGreaterThan(0);
      expect(out.qa.metrics.silhouetteBands?.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
      expect(out.qa.metrics.ctaIntegration).not.toBeNull();
    } finally {
      await renderer.close();
    }
  }, 30_000);
});
