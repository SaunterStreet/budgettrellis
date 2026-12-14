import { afterAll, expect, it } from 'vitest';
import incident from './fixtures/development-period-rail-capacity.json';
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { packageInformationDesignIssues } from './package-presentation';
import { PlaywrightRenderer } from '../renderer';

const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
it('the exact six-period zero keeps every literal action at the existing font floor by reclaiming short-label width', async () => {
  const plan = readContentPlan(incident.plan),
    before = JSON.stringify(plan);
  const article: ArtifactArticle = {
    id: plan.owner.articleId,
    title: incident.article.title,
    content: {
      contentPlan: plan,
      blocks: incident.article.blocks as ArtifactArticle['content']['blocks'],
    },
  };
  const artifact = extractVisualArtifacts(article, { sourceOperations: true }).find(
    (a) => a.kind === 'TRACKER',
  )!;
  expect(artifact.id).toBe(incident.presentationTrace[0]!.id);
  expect(validateArtifact(artifact, article)).toEqual([]);
  const rendered = renderArtifact(artifact, article, 'OBJECT', { topology: 'tracker-rail' });
  const out = await renderer.renderWithQA(rendered.html, { failOnQa: false });
  expect(out.qa.issues).toEqual([]);
  expect(packageInformationDesignIssues(artifact, out.qa)).toEqual([]);
  const actions = out.qa.fontFit!.filter((f) => /^row\d+$/.test(f.region));
  expect(actions).toHaveLength(6);
  expect(actions.every((f) => f.fontPx >= 40 && f.passed && f.width > 540)).toBe(true);
  expect(artifact.payload.tracker!.entries.map((e) => e.label)).toEqual(
    plan.objects[0]!.block.type === 'list'
      ? plan.objects[0]!.block.items.map((s) => s.replace(/^Day \d+:\s*/, ''))
      : [],
  );
  expect(JSON.stringify(readContentPlan(incident.plan))).toBe(before);
}, 30000);
