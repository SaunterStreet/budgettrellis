import { expect, it } from 'vitest';
import source from './fixtures/production-savings-challenge-source.json';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { PlaywrightRenderer } from '../renderer';
import { evaluateVisualQuality } from '../index';

it('the retained savings tracker keeps a strong measured anchor without changing its fields', async () => {
  const article = source as ArtifactArticle;
  const artifact = extractVisualArtifacts(article, { sourceOperations: true }).find(
    (a) => a.kind === 'WORKSHEET' && a.payload.worksheet?.fields[0]?.label === 'Month',
  )!;
  expect(validateArtifact(artifact, article)).toEqual([]);
  const compiled = renderArtifact(artifact, article, 'OBJECT', {
    topology: 'worksheet-fill-in-card',
  });
  const renderer = new PlaywrightRenderer();
  try {
    const result = await renderer.renderWithQA(compiled.html, { failOnQa: false });
    expect(result.qa.passed).toBe(true);
    expect(result.qa.metrics.headlineFontPx).toBeGreaterThanOrEqual(88);
    const measured = result.qa.metrics as typeof result.qa.metrics & {
      ctaFontPx?: number | null;
      heroFontPx?: number | null;
    };
    const visual = evaluateVisualQuality({
      ...measured,
      ...compiled.quality,
      ctaFontPx: measured.ctaFontPx ?? null,
      heroFontPx: measured.heroFontPx ?? null,
      concept: compiled.concept,
    });
    expect(visual.hardPassed).toBe(true);
    for (const field of artifact.payload.worksheet!.fields)
      expect(compiled.html.toLowerCase()).toContain(field.label.toLowerCase());
  } finally {
    await renderer.close();
  }
});
