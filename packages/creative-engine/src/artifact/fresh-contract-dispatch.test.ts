import { expect, it } from 'vitest';
import { designCases } from '../../../content-engine/src/fixtures/designed-package';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { compilePlanSelection } from '../../../content-engine/src/content-plan';
import { extractVisualArtifacts } from './model';
import { renderArtifact } from './presentation';

it('the newest sealed writing contract retains the complete package capacity and reader CTA contract', () => {
  for (const output of [
    'plain-slot@9',
    'plain-slot@10',
    'plain-slot@11',
    'plain-slot@12',
    'plain-slot@13',
    'plain-slot@14',
    'plain-slot@15',
  ] as const) {
    const f = designCases.worksheet();
    f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
    f.context.brief.contentPackage!.narrativeOutput = output;
    const catalog = buildPlanningCatalog(f.context, 7);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    });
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
    // Retained development v10 renders preserve their original dispatch.
    expect(artifact.payload.sourceDesignVersion).toBe(
      output === 'plain-slot@10' ? undefined : 'package-design@4',
    );
    const rendered = renderArtifact(artifact, article, 'OBJECT', { topology: 'worksheet-form' });
    expect((rendered.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual([]);
    if (
      [
        'plain-slot@11',
        'plain-slot@12',
        'plain-slot@13',
        'plain-slot@14',
        'plain-slot@15',
      ].includes(output)
    )
      expect(rendered.html).not.toContain('COPY THIS');
  }
});
