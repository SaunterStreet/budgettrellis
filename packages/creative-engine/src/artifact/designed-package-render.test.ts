import { afterAll, expect, it } from 'vitest';
import {
  designCases,
  designedPackage,
} from '../../../content-engine/src/fixtures/designed-package';
import { artifactPromiseTier } from '../../../services/src/v4/reader-promise-selection';
import { PlaywrightRenderer } from '../renderer';
import { evaluateVisualQuality } from '../v4/concept/visual-profile';
import { extractVisualArtifacts } from './model';
import { renderArtifact } from './presentation';
import { compatibleTopologies } from './presentation-diversity';
import { compileDecisionMap, type DecisionMap } from '../../../content-engine/src/decision-map';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { compilePlanSelection } from '../../../content-engine/src/content-plan';
const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
it('four compiled confirmed-state branches retain complete labels and conditions at the existing font floor', async () => {
  const map: DecisionMap = {
    version: 'decision-map@1',
    inputs: ['Cost fits budget', 'Use is planned'],
    cases: [
      { answers: [false, false], choice: 'Skip' },
      { answers: [true, false], choice: 'Wait' },
      { answers: [false, true], choice: 'Borrow' },
      { answers: [true, true], choice: 'Buy' },
    ],
  };
  const block = compileDecisionMap(map);
  const f = designedPackage(
    {
      title: 'Buy, Borrow, Wait, or Skip: Household Project Decision Rule',
      pinterestIntent: 'DECISION_RULE',
      notes: 'Outcomes: Buy; Borrow; Wait; Skip',
    },
    { ...block, caption: 'Use the first matching row.' },
    undefined,
    'Household Project Decision Rule',
  );
  f.context.brief.contentPackage!.decisionMap = map;
  f.context.brief.contentPackage!.centralSource!.block = block;
  const catalog = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  expect(plan.objects).toHaveLength(1);
  const article = {
    ...f.article,
    content: {
      contentPlan: plan,
      blocks: f.article.content.blocks.map((b) =>
        'sourceObjectId' in b
          ? { ...plan.objects[0]!.block, sourceObjectId: plan.objects[0]!.id }
          : b,
      ),
    },
  };
  const artifact = extractVisualArtifacts(article)[0]!;
  expect(artifact.payload.branches).toHaveLength(4);
  expect(artifact.payload.decisionInstructions).toBe(block.caption);
  const creative = renderArtifact(artifact, article, 'OBJECT', {
    topology: 'decision-split-register',
  });
  expect((creative.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
  const rendered = await renderer.renderWithQA(creative.html, { failOnQa: false });
  expect(rendered.qa.issues).toEqual([]);
  expect(
    rendered.qa
      .fontFit!.filter((f) => /^condition/.test(f.region))
      .every((f) => f.fontPx >= 40 && f.passed),
  ).toBe(true);
}, 30000);
for (const [kind, build] of Object.entries(designCases))
  it(`complete new ${kind} representations pass actual Chromium and unchanged feed gates`, async () => {
    const f = build(),
      artifacts = extractVisualArtifacts(f.article, { sourceOperations: true }).filter(
        (a) => artifactPromiseTier(a, f.article).central,
      );
    expect(artifacts.length).toBeGreaterThan(0);
    for (const a of artifacts)
      for (const topology of compatibleTopologies(a)) {
        const c = renderArtifact(a, f.article, 'OBJECT', { topology }),
          r = await renderer.renderWithQA(c.html, { failOnQa: false });
        expect(r.qa.issues, `${kind}/${topology}`).toEqual([]);
        expect(r.qa.passed).toBe(true);
        expect((c.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
        const metrics = r.qa.metrics as typeof r.qa.metrics & {
          ctaFontPx?: number | null;
          heroFontPx?: number | null;
        };
        const q = evaluateVisualQuality({
          ...metrics,
          ...c.quality,
          ctaFontPx: metrics.ctaFontPx ?? null,
          heroFontPx: metrics.heroFontPx ?? null,
          concept: c.concept,
        });
        expect(
          q.hard.filter((g) => !g.passed),
          `${kind}/${topology}`,
        ).toEqual([]);
      }
  }, 30000);

it('retains a complete source title with sufficient line height and extent', async () => {
  const source = designCases.schedule();
  const f = designedPackage(
    { title: '4-Week Household Planning Schedule', pinterestIntent: 'SCHEDULE' },
    source.context.brief.contentPackage!.centralSource!.block,
  );
  const a = extractVisualArtifacts(f.article, { sourceOperations: true }).find(
    (artifact) => artifactPromiseTier(artifact, f.article).central,
  )!;
  const c = renderArtifact(a, f.article, 'OBJECT', { topology: compatibleTopologies(a)[0]! });
  expect((c.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
  const r = await renderer.renderWithQA(c.html, { failOnQa: false });
  expect(r.qa.issues).toEqual([]);
  expect(r.qa.passed).toBe(true);
  expect(r.qa.fontFit!.find((f) => f.region === 'headline')!.fontPx).toBeGreaterThanOrEqual(88);
}, 30000);

it('seven-term reference cards cannot allocate zero extent to a complete definition', async () => {
  const f = designedPackage(
    { title: '7 Household Record Terms Reference', pinterestIntent: 'REFERENCE' },
    {
      type: 'table',
      columns: ['Term', 'Meaning'],
      rows: [
        ['Target', 'Money assigned to a future purpose'],
        ['Saved', 'Money recorded for that purpose'],
        ['Needed', 'Money still required for that purpose'],
        ['Review date', 'Date chosen for checking the record'],
        ['Purpose', 'Reason you chose to keep the record'],
        ['Available', 'Money not already assigned elsewhere'],
        ['Committed', 'Money you have assigned to a cost'],
      ],
    },
  );
  const a = extractVisualArtifacts(f.article, { sourceOperations: true }).find(
    (a) => artifactPromiseTier(a, f.article).central,
  )!;
  const compiled = renderArtifact(a, f.article, 'OBJECT', { topology: 'category-cards' });
  expect((compiled.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
  const rendered = await renderer.renderWithQA(compiled.html, { failOnQa: false });
  expect(rendered.qa.issues).toEqual([]);
  expect(rendered.qa.fontFit!.filter((f) => /^detail/.test(f.region))).toHaveLength(7);
  expect(rendered.qa.fontFit!.every((f) => f.passed)).toBe(true);
}, 30000);

it('the retained real-provider reference exception has complete positive definition regions', async () => {
  const { default: incident } = await import('./fixtures/reproduced-reference-cards.json');
  const a = extractVisualArtifacts(incident.article, { sourceOperations: true }).find(
    (a) => a.payload.reference,
  )!;
  expect(a).toBeDefined();
  const compiled = renderArtifact(a, incident.article, 'OBJECT', { topology: 'category-cards' });
  expect((compiled.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
  const rendered = await renderer.renderWithQA(compiled.html, { failOnQa: false });
  const definitions = rendered.qa.fontFit!.filter((f) => /^detail/.test(f.region));
  expect(definitions).toHaveLength(7);
  expect(definitions.every((f) => f.height > 0)).toBe(true);
  // Complete information may still fail fit/density; no zero is forced into
  // a release, and this test does not claim human-grade approval.
  expect(incident.observedFailure.pipelineReason).toContain('detail0 has zero extent');
}, 30000);
