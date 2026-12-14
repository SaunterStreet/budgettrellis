import { expect, it } from 'vitest';
import incident from '../../../content-engine/src/fixtures/development-plain18-cohesive-prose.json';
import { readContentPlan, compilePlanSelection } from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { readerTaskOutline } from '../../../content-engine/src/reader-task-outline';
import { extractVisualArtifacts } from './model';
import { renderArtifact } from './presentation';
import { PlaywrightRenderer } from '../renderer';
function projection(id = 'ar2-holdout-20') {
  const c = incident.cases.find((c) => c.id === id)!,
    old = readContentPlan(c.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@19';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7),
    p = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  const article = {
    id: p.owner.articleId,
    title: p.topicTitle,
    content: { contentPlan: p, blocks: structuredClone(c.article.blocks) },
  };
  return { article, old };
}
it('exact retained comparison copy gets a headline region ending before its option headers', async () => {
  const { article, old } = projection(),
    a = extractVisualArtifacts(article as never, { sourceOperations: true })[0]!;
  const compiled = renderArtifact(a, article as never, 'OBJECT', {
    topology: 'comparison-plan-split',
  } as never);
  const h = compiled.plan.nodes.find((n) => n.role === 'headline')!,
    option = compiled.plan.nodes.find((n) => n.id === 'option1')!;
  expect(h.box.y + h.box.h).toBeLessThan(option.box.y);
  expect(h.text).toBe(old.briefSnapshot.contentPackage!.centralUtilityName);
  const renderer = new PlaywrightRenderer();
  try {
    const out = await renderer.renderWithQA(compiled.html, { failOnQa: false });
    expect(
      out.qa.issues.filter((i) => i.kind === 'text-collision' || i.kind === 'clipped-text'),
    ).toEqual([]);
    expect(out.qa.metrics.headlineFontPx! / out.qa.metrics.bodyFontPx!).toBeGreaterThanOrEqual(2);
  } finally {
    await renderer.close();
  }
  // A rendering projection is not a newly authored or human-accepted article.
  expect(readContentPlan(old)).toEqual(old);
});

it('checklist marks share the visual center of their associated intact action without overlapping reader lines', async () => {
  const { article } = projection('ar2-holdout-10');
  const a = extractVisualArtifacts(article as never, { sourceOperations: true })[0]!;
  const compiled = renderArtifact(a, article as never, 'OBJECT', {
    topology: 'rows-checklist-grid',
  } as never);
  for (let i = 0; i < 4; i++) {
    const marker = compiled.plan.nodes.find((n) => n.id === `check${i}`)!,
      copy = compiled.plan.nodes.find((n) => n.id === `item${i}`)!;
    // The bounded plan snaps coordinates to its existing normalized grid.
    expect(Math.abs(marker.box.y + marker.box.h / 2 - copy.box.y - copy.box.h / 2)).toBeLessThan(
      0.005,
    );
    expect(compiled.plan.nodes.find((n) => n.id === `checkCard${i}`)).toBeDefined();
  }
  const renderer = new PlaywrightRenderer();
  try {
    expect((await renderer.renderWithQA(compiled.html)).qa.passed).toBe(true);
  } finally {
    await renderer.close();
  }
});
