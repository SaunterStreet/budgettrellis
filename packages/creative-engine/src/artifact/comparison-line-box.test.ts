import { afterAll, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import incident from './fixtures/development-comparison-line-box.json';
const retained = { cases: [incident] };
import {
  readContentPlan,
  compilePlanSelection,
  articlePlanIssues,
} from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { compatibleTopologies } from './presentation-diversity';
import { packageCapacityIssues } from './package-capacity';
import { packageInformationDesignIssues } from './package-presentation';
import { PlaywrightRenderer } from '../renderer';
const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
for (const c of retained.cases)
  it(`retained ${c.id} comparison labels receive complete line boxes without smaller fonts`, async () => {
    const old = readContentPlan(c.plan);
    const oldIdentity = old.id;
    const originalArticle = {
      id: old.owner.articleId,
      title: c.article.title,
      content: {
        contentPlan: old,
        blocks: c.article.blocks as ArtifactArticle['content']['blocks'],
      },
    };
    const original = extractVisualArtifacts(originalArticle, { sourceOperations: true }).find(
      (x) => x.payload.planSource,
    )!;
    const before = renderArtifact(original, originalArticle, 'OBJECT', {
      topology: compatibleTopologies(original)[0],
    });
    const failed = await renderer.renderWithQA(before.html, { failOnQa: false });
    expect(failed.qa.issues.filter((i) => i.detail?.includes('dimension')).length).toBe(4);
    const context = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief: structuredClone(old.briefSnapshot),
    };
    context.brief.contentPackage!.narrativeOutput = 'plain-slot@5';
    const catalog = buildPlanningCatalog(context, 7);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    const article: ArtifactArticle = {
      id: plan.owner.articleId,
      title: c.article.title,
      content: {
        contentPlan: plan,
        // Isolate the renderer contract from rejected old narrative. Source copy stays exact; this is not authoring acceptance.
        blocks: (c.article.blocks as ArtifactArticle['content']['blocks'])
          .filter((b) => b.type !== 'paragraph' || !/\breader-owned\b/.test(String(b.text)))
          .map((b) => {
            if (!('sourceObjectId' in b)) return b;
            const index = old.objects.findIndex((o) => o.id === b.sourceObjectId);
            if (index < 0) throw Error('Unknown retained source binding');
            const o = plan.objects[index]!;
            return { ...o.block, sourceObjectId: o.id };
          }),
      },
    };
    expect(articlePlanIssues(article)).toEqual([]);
    const a = extractVisualArtifacts(article, { sourceOperations: true }).find(
      (x) => x.payload.planSource,
    )!;
    expect(a.payload.sourceDesignVersion).toBe('package-design@4');
    expect(validateArtifact(a, article)).toEqual([]);
    expect(
      validateArtifact(
        { ...a, payload: { ...a.payload, sourceDesignVersion: undefined } },
        article,
      ),
    ).toContain('UNBOUND_CONTENT_PLAN');
    const alternatives = compatibleTopologies(a);
    expect(packageCapacityIssues(a, alternatives[0]!)).toEqual([]);
    const excessive = structuredClone(a);
    excessive.payload.rows![0]![0] = 'A complete dimension label beyond the single-line capacity';
    expect(packageCapacityIssues(excessive, alternatives[0]!).join(' ')).toContain('36 characters');
    expect(validateArtifact(excessive, article)).not.toEqual([]);
    const results = [];
    for (const topology of alternatives) {
      const creative = renderArtifact(a, article, 'OBJECT', { topology });
      expect((creative.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual(
        [],
      );
      const r = await renderer.renderWithQA(creative.html, { failOnQa: false });
      if (r.qa.passed && process.env.CAPACITY_RENDER_OUT) {
        mkdirSync(process.env.CAPACITY_RENDER_OUT, { recursive: true });
        writeFileSync(join(process.env.CAPACITY_RENDER_OUT, `${c.id}-${topology}.png`), r.png);
      }
      results.push({
        topology,
        passed: r.qa.passed && !packageInformationDesignIssues(a, r.qa).length,
        issues: r.qa.issues,
      });
      if (r.qa.passed)
        expect(
          r.qa
            .fontFit!.filter((f) => /^(?:dimension|value|option)/.test(f.region))
            .every((f) => f.fontPx >= 40 && f.passed),
        ).toBe(true);
      expect(creative.html).not.toContain('Read the notes behind these examples');
      expect(creative.html).not.toContain('Read the explanation of these choices');
    }
    expect(
      results.some((r) => r.passed),
      JSON.stringify(results),
    ).toBe(true);
    expect(readContentPlan(c.plan).id).toBe(oldIdentity);
    expect(readContentPlan(plan)).toEqual(plan);
  }, 30000);
