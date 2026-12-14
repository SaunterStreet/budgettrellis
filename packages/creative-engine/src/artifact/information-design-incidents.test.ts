import { afterAll, expect, it } from 'vitest';
import incident from './fixtures/development-information-design-incidents.json';
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { extractVisualArtifacts, type ArtifactArticle } from './model';
import {
  assembleArticleSkeleton,
  compileArticleSkeleton,
} from '../../../content-engine/src/article-skeleton';
import { renderArtifact } from './presentation';
import { compatibleTopologies } from './presentation-diversity';
import { packageInformationDesignIssues } from './package-presentation';
import { PlaywrightRenderer } from '../renderer';
const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
for (const c of incident.cases)
  it(`retained ${c.id} has a complete fitting central layout`, async () => {
    const article = c.article as ArtifactArticle;
    const plan = readContentPlan(article.content.contentPlan);
    expect(plan.readerPromise!.version).toBe('reader-promise@4');
    // Layout characterization with the exact retained plan and canonical
    // objects. Old provider prose includes newly rejected filler: assemble
    // minimal distinct test prose through the supported skeleton instead.
    // This is not a real-provider creative-yield acceptance claim.
    const skeleton = compileArticleSkeleton(plan);
    const paragraphs = [
      'Bring the original records that describe the household task you want to review.',
      'Read the displayed object against your own records. Keep unresolved details open for verification.',
      'You can keep a separate note of what you found in the record for a later check.',
      'Return to the original document to confirm a detail you could not verify during your review.',
      'Review your own notes when you have the missing record available to compare.',
    ];
    const blocks = assembleArticleSkeleton(
      skeleton,
      plan,
      Object.fromEntries(skeleton.slots.map((slot, i) => [slot.id, [paragraphs[i]!]])),
    );
    const current: ArtifactArticle = { ...article, content: { contentPlan: plan, blocks } };
    const a = extractVisualArtifacts(current, { sourceOperations: true }).find(
      (a) => a.payload.planSource,
    );
    expect(a).toBeDefined();
    const alternatives = compatibleTopologies(a!);
    if (c.id === 'ar2-holdout-08') expect(alternatives).toEqual(['category-grid']);
    const results = [];
    for (const topology of alternatives) {
      const compiled = renderArtifact(a!, current, 'OBJECT', { topology });
      const r = await renderer.renderWithQA(compiled.html, { failOnQa: false });
      results.push({
        topology,
        passed: r.qa.passed && !packageInformationDesignIssues(a!, r.qa).length,
        issues: r.qa.issues,
      });
      expect((compiled.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual(
        [],
      );
      if (c.id === 'ar2-holdout-32' && topology === 'worksheet-split') {
        expect(compiled.html).not.toContain('THE PLAN FIELDS');
        expect(compiled.html).not.toContain('YOUR VERSION');
        expect(r.qa.passed).toBe(true);
      }
    }
    expect(
      results.some((r) => r.passed),
      JSON.stringify(results),
    ).toBe(true);
    expect(readContentPlan(article.content.contentPlan).id).toBe(plan.id);
  }, 30000);
