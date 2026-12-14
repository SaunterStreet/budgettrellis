import { afterAll, expect, it } from 'vitest';
import retained from './fixtures/practical-capacity-incident20.json';
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { extractVisualArtifacts, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { portfolioTopologies } from './presentation-diversity';
import { packageInformationDesignIssues } from './package-presentation';
import { PlaywrightRenderer } from '../renderer';

const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
for (const c of retained.cases)
  it(`retained ${c.id} keeps its complete central copy and probes existing geometry at the readable floor`, async () => {
    const plan = readContentPlan(c.plan);
    const article = {
      id: plan.owner.articleId,
      title: c.article.title,
      content: { contentPlan: plan, blocks: c.article.blocks },
    } as ArtifactArticle;
    const before = JSON.stringify(plan);
    const primary = extractVisualArtifacts(article).filter((a) =>
      a.payload.planSource?.objectIds.some((id) =>
        plan.objects
          .find((o) => o.id === id)
          ?.sourceSections.includes(plan.briefSnapshot.contentPackage!.centralSource!.sectionIndex),
      ),
    );
    expect(primary.length).toBeGreaterThan(0);
    if (['package-dev-07', 'package-dev-17'].includes(c.id)) {
      expect(primary.some((a) => a.payload.worksheet)).toBe(true);
      const fields = primary.find((a) => a.payload.worksheet)!.payload.worksheet!.fields;
      const source = plan.briefSnapshot.contentPackage!.centralSource!.block;
      expect(source.type).toBe('table');
      expect(fields.map((f) => f.label)).toEqual(
        source.type === 'table' ? source.rows.map((r) => r[0]) : [],
      );
    }
    const attempts = [];
    for (const artifact of primary)
      for (const topology of portfolioTopologies(artifact)) {
        const creative = renderArtifact(artifact, article, 'OBJECT', { topology });
        const result = await renderer.renderWithQA(creative.html, { failOnQa: false });
        const density = packageInformationDesignIssues(artifact, result.qa);
        attempts.push({
          topology,
          passed: result.qa.passed && density.length === 0,
          issues: result.qa.issues,
          density,
          copy: result.qa.fontFit?.filter((f) => /^(category|item|fieldLabel)/.test(f.region)),
        });
        if (result.qa.passed)
          expect(
            result.qa.fontFit
              ?.filter((f) => /^(category|item|fieldLabel)/.test(f.region))
              .every((f) => f.fontPx >= 40),
          ).toBe(true);
      }
    // Diagnostics retain honest zeros; focused browser evidence must not be
    // relabeled a successful real-provider article or a human publish verdict.
    expect(
      attempts.some((a) => a.passed),
      JSON.stringify(attempts),
    ).toBe(true);
    expect(JSON.stringify(readContentPlan(c.plan))).toBe(before);
  }, 30000);
