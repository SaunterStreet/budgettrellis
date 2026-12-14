import { afterAll, expect, it } from 'vitest';
import retained from './fixtures/development-portfolio-capacity.json';
import { readContentPlan, articlePlanIssues } from '../../../content-engine/src/content-plan';
import { designCases } from '../../../content-engine/src/fixtures/designed-package';
import { PlaywrightRenderer, type RenderQaReport } from '../renderer';
import { evaluateVisualQuality } from '../v4/concept/visual-profile';
import { renderDesignPlan } from '../v4/concept/renderer';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { packageCapacityIssues } from './package-capacity';
import { packageInformationDesignIssues } from './package-presentation';
import { compatibleTopologies, portfolioTopologies } from './presentation-diversity';
import { buildArtifactSpec } from './spec';
import { portfolioIdentity } from './portfolio';

const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
const feedMetrics = (qa: RenderQaReport) => {
  const metrics = qa.metrics as RenderQaReport['metrics'] & {
    ctaFontPx?: number | null;
    heroFontPx?: number | null;
  };
  return {
    ...metrics,
    ctaFontPx: metrics.ctaFontPx ?? null,
    heroFontPx: metrics.heroFontPx ?? null,
  };
};
const source = (id: string) => {
  const row = retained.cases.find((r) => r.id === id)!;
  const plan = readContentPlan(row.plan);
  const article = {
    id: plan.owner.articleId,
    title: row.article.title,
    content: { ...row.article, contentPlan: plan },
  } as ArtifactArticle;
  return { row, plan, article, artifact: extractVisualArtifacts(article)[0]! };
};

for (const [id, topologies] of [
  ['ar2-holdout-01', ['category-numbered-rail']],
  ['ar2-holdout-02', ['category-numbered-rail']],
  ['ar2-holdout-16', ['decision-branch-flow']],
  ['ar2-holdout-20', ['comparison-record-cards', 'comparison-dimension-ledger']],
] as const)
  it(`retained ${id} complete source gains material portfolio geometry without changing legacy selection`, async () => {
    const { row, plan, article, artifact } = source(id);
    expect(articlePlanIssues(article)).toEqual([]);
    expect(validateArtifact(artifact, article)).toEqual([]);
    const oldTopologies = compatibleTopologies(artifact);
    const original = JSON.stringify(artifact);
    const identities = [];
    for (const topology of topologies) {
      expect(oldTopologies).not.toContain(topology);
      expect(portfolioTopologies(artifact)).toContain(topology);
      const c = renderArtifact(artifact, article, 'OBJECT', { topology });
      expect((c.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
      const out = await renderer.renderWithQA(c.html, { failOnQa: false });
      expect(out.qa.issues).toEqual([]);
      expect(packageInformationDesignIssues(artifact, out.qa)).toEqual([]);
      expect(
        out.qa
          .fontFit!.filter((f) => /^(category|condition|outcome|value|option)/.test(f.region))
          .every((f) => f.passed && f.fontPx >= 40),
      ).toBe(true);
      const quality = evaluateVisualQuality({
        ...feedMetrics(out.qa),
        ...c.quality,
        concept: c.concept,
      });
      expect(quality.hard.filter((gate) => !gate.passed)).toEqual([]);
      const identity = portfolioIdentity(
        buildArtifactSpec(artifact, article, 'OBJECT', { topology }),
      );
      expect(identity).not.toBeNull();
      identities.push(identity!);
    }
    expect(new Set(identities.map((i) => i.materialKey)).size).toBe(identities.length);
    expect(JSON.stringify(artifact)).toBe(original);
    expect(readContentPlan(row.plan)).toEqual(plan);
    expect(compatibleTopologies(artifact)).toEqual(oldTopologies);
  }, 30000);

it('new geometry capacity stays bounded and does not slice an oversized useful object', () => {
  const category = source('ar2-holdout-02').artifact;
  category.payload.items!.push(
    ...Array.from({ length: 3 }, () => ({ label: 'Extra exact source member', detail: '' })),
  );
  expect(packageCapacityIssues(category, 'category-numbered-rail').length).toBeGreaterThan(0);
  expect(portfolioTopologies(category)).not.toContain('category-numbered-rail');
  expect(category.payload.items).toHaveLength(9);
  const decision = source('ar2-holdout-16').artifact;
  decision.payload.branches!.push({ ...decision.payload.branches![0]! });
  expect(packageCapacityIssues(decision, 'decision-branch-flow').length).toBeGreaterThan(0);
  expect(portfolioTopologies(decision)).not.toContain('decision-branch-flow');
  const comparison = source('ar2-holdout-20').artifact;
  comparison.payload.rows!.push([...comparison.payload.rows![0]!]);
  for (const topology of ['comparison-record-cards', 'comparison-dimension-ledger'] as const)
    expect(portfolioTopologies(comparison)).not.toContain(topology);
  const legacy = extractVisualArtifacts(designCases.categories().article)[0]!;
  delete legacy.payload.sourceDesign;
  expect(portfolioTopologies(legacy)).toEqual(compatibleTopologies(legacy));
});

it('numeric-led checked calculations fit the entire purpose title and retain all original feed gates', async () => {
  const { article, artifact } = source('ar2-holdout-34');
  for (const topology of [
    'calculation-equation',
    'calculation-ledger',
    'calculation-result-first',
  ] as const) {
    const c = renderArtifact(artifact, article, 'OBJECT', { topology });
    expect(c.plan.nodes.find((n) => n.role === 'headline')!.text).toBe(
      readContentPlan(article.content.contentPlan).briefSnapshot.contentPackage!.centralUtilityName,
    );
    const out = await renderer.renderWithQA(c.html, { failOnQa: false });
    expect(out.qa.issues).toEqual([]);
    expect(out.qa.fontFit!.find((f) => f.region === 'headline')!.fontPx).toBeGreaterThanOrEqual(72);
    expect(
      evaluateVisualQuality({
        ...feedMetrics(out.qa),
        ...c.quality,
        concept: c.concept,
      }).hard.filter((gate) => !gate.passed),
    ).toEqual([]);
    const old = structuredClone(c.plan);
    old.nodes.find((n) => n.role === 'headline')!.fitMin = 80;
    const oldOut = await renderer.renderWithQA(
      renderDesignPlan(old, artifact.payload.facts ?? null, 'sage', []).html,
      { failOnQa: false },
    );
    expect(
      oldOut.qa.issues.some(
        (issue) => issue.kind === 'clipped-text' && issue.detail.includes('headline'),
      ),
    ).toBe(true);
  }
}, 30000);

it('a shorter checked title still chooses the same fitted font as the previous floor', async () => {
  const { article, artifact } = source('ar2-holdout-33');
  const c = renderArtifact(artifact, article, 'OBJECT', { topology: 'calculation-ledger' });
  const original = structuredClone(c.plan);
  original.nodes.find((n) => n.role === 'headline')!.fitMin = 80;
  const current = await renderer.renderWithQA(c.html, { failOnQa: false });
  const previous = await renderer.renderWithQA(
    renderDesignPlan(original, artifact.payload.facts ?? null, 'sage', []).html,
    {
      failOnQa: false,
    },
  );
  expect(current.png.equals(previous.png)).toBe(true);
  expect(current.qa.fontFit!.find((f) => f.region === 'headline')!.fontPx).toBe(
    previous.qa.fontFit!.find((f) => f.region === 'headline')!.fontPx,
  );
}, 30000);
