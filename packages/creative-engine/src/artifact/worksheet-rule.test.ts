import { expect, it } from 'vitest';
import source from './fixtures/production-extra-money-approved-source.json';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { PlaywrightRenderer } from '../renderer';
it('the retained Extra Money form has usable full-width rules and no empty-text overflow at feed size', async () => {
  const article = source as ArtifactArticle;
  const artifact = extractVisualArtifacts(article, { sourceOperations: true }).find(
    (a) => a.kind === 'WORKSHEET',
  )!;
  expect(validateArtifact(artifact, article)).toEqual([]);
  const compiled = renderArtifact(artifact, article, 'OBJECT', { topology: 'worksheet-form' });
  expect(compiled.html).toContain('H895');
  expect(compiled.html).not.toContain('data-region="rule0"');
  const renderer = new PlaywrightRenderer();
  try {
    const result = await renderer.renderWithQA(compiled.html, { failOnQa: false });
    expect(result.qa.issues).toEqual([]);
    expect(result.qa.passed).toBe(true);
  } finally {
    await renderer.close();
  }
});
