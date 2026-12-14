import { expect, it } from 'vitest';
import { designedPackage } from '../../../content-engine/src/fixtures/designed-package';
import { compilePlanSelection } from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { extractVisualArtifacts } from './model';
import { drawPackageUtility } from './package-design';
it.each([
  [160, 800],
  [800, 800],
])('percentage source owns input roles even for equal operands (%s/%s)', (value, total) => {
  const f = designedPackage(
    {
      title: 'Calculate the Saved Share of a Household Goal',
      pinterestIntent: 'CALCULATOR',
      notes: `Use percent with value=${value}, total=${total}.`,
    },
    undefined,
    [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value, total },
        labels: { value: 'Amount saved', total: 'Goal amount', percent: 'Saved share' },
      },
    ],
  );
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@2';
  const c = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  const article = {
    ...f.article,
    content: {
      contentPlan: plan,
      blocks: f.article.content.blocks.map((b) =>
        b.sourceObjectId ? { ...plan.objects[0]!.block, sourceObjectId: plan.objects[0]!.id } : b,
      ),
    },
  };
  const a = extractVisualArtifacts(article)[0]!;
  expect(a.payload.calculationLabels).toEqual({
    value: 'Amount saved',
    total: 'Goal amount',
    percent: 'Saved share',
  });
  const copy: string[] = [];
  drawPackageUtility(a, 'Household Goal Saved Share', 'calculation-equation', {
    text: (_id, s) => {
      copy.push(s);
    },
    paper: () => {},
  });
  expect(copy).toEqual(expect.arrayContaining(['Amount saved', 'Goal amount', 'Saved share']));
  expect(copy.join(' ')).not.toContain('Value as a percentage of Total');
});
