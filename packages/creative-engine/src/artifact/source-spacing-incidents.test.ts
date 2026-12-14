import { afterAll, expect, it } from 'vitest';
import retained from './fixtures/development-source-spacing-incidents.json';
import { readContentPlan, compilePlanSelection } from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { readerTaskOutline } from '../../../content-engine/src/reader-task-outline';
import {
  centralOpening,
  centralReadingIntroduction,
} from '../../../content-engine/src/narrative-guidance';
import type { Block } from '../../../content-engine/src/blocks';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { packageInformationDesignIssues } from './package-presentation';
import { PlaywrightRenderer } from '../renderer';
const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
for (const c of retained.cases)
  it(`exact ${c.id} source keeps all copy and honest density in a fresh spacing projection`, async () => {
    const old = readContentPlan(c.plan),
      before = JSON.stringify(old),
      brief = structuredClone(old.briefSnapshot);
    brief.contentPackage!.narrativeOutput = 'plain-slot@22';
    const context = {
      ...old.owner,
      topicTitle: old.topicTitle,
      readerPromise: old.readerPromise,
      internalLinks: old.internalLinks,
      brief: readerTaskOutline(
        brief as Parameters<typeof readerTaskOutline>[0],
        old.readerPromise!,
      ),
    };
    const catalog = buildPlanningCatalog(context, 7),
      p = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
        catalogSemantics: 7,
      });
    // Structural source projection, not a newly authored or approved article.
    const blocks: Block[] = [{ type: 'paragraph', text: centralOpening(p)! }];
    for (const [i, s] of p.briefSnapshot.outline.entries())
      blocks.push(
        { type: 'heading', level: 2, text: s.heading },
        {
          type: 'paragraph',
          text:
            i === 1
              ? centralReadingIntroduction(p)!
              : i === 0
                ? 'You can choose the personal situation you want to review.'
                : 'Keep a personal note about the actual context you discussed.',
        },
        ...p.objects
          .filter((o) => o.sourceSections[0] === i)
          .map((o) => ({ ...o.block, sourceObjectId: o.id })),
      );
    const article: ArtifactArticle = {
        id: p.owner.articleId,
        title: p.topicTitle,
        content: { contentPlan: p, blocks },
      },
      a = extractVisualArtifacts(article, { sourceOperations: true })[0]!;
    expect(validateArtifact(a, article)).toEqual([]);
    const r = renderArtifact(a, article, 'OBJECT', {
        topology: c.id.endsWith('40') ? 'category-cards' : 'decision-split-register',
      }),
      out = await renderer.renderWithQA(r.html, { failOnQa: false });
    expect((r.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
    expect(out.qa.issues).toEqual([]);
    expect(
      out.qa
        .fontFit!.filter((f) => /^(?:condition|detail)/.test(f.region))
        .every((f) => f.fontPx >= 40 && f.passed),
    ).toBe(true);
    expect(packageInformationDesignIssues(a, out.qa)).toEqual(
      c.id.endsWith('17') ? ['feed-reading-density'] : [],
    );
    expect(p.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(JSON.stringify(readContentPlan(c.plan))).toBe(before);
  }, 30000);
