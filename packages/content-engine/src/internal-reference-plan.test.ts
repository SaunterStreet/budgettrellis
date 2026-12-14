import { expect, it } from 'vitest';
import retained from '../../creative-engine/src/artifact/fixtures/sinkingfund.json';
import { readContentPlan, writeArticleFromPlan, articlePlanIssues } from './content-plan';
import type { TextGenerationProvider } from '@budgettrellis/ai';
const plan = readContentPlan(retained.content.contentPlan);
const meta = {
  provider: 'offline',
  model: 'offline',
  promptVersion: 'captured-provider-reference',
  timestamp: 'now',
};
const output = (text: string) => ({
  title: plan.topicTitle,
  slug: 'reference-canary',
  excerpt: 'Build a manageable routine for predictable expenses using cost and due date.',
  seoTitle: plan.topicTitle,
  seoDescription: 'Build a manageable routine for predictable expenses using cost and due date.',
  blocks: [{ type: 'callout', variant: 'info', title: 'Sinking fund vs. emergency fund', text }],
  claims: [],
});
const provider = (text: string) =>
  ({
    generateStructured: async () => ({ data: output(text), meta }),
  }) as unknown as TextGenerationProvider;
it('the real provider reference to the sealed companion title passes normal writer/source verification without a numeric ownership exception', async () => {
  const result = await writeArticleFromPlan(
    provider(
      "Use a sinking fund for expenses you can predict. If you're building the emergency side first, How to Build a $1,000 Emergency Fund Without Feeling Broke is a good companion read.",
    ),
    plan,
  );
  expect(result.qaBlockers).toEqual([]);
  expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
  expect(JSON.stringify(result.article.blocks)).toContain(
    '[How to Build an Emergency Fund Without Feeling Broke](/article/how-to-build-a-1000-emergency-fund-without-feeling-broke)',
  );
  expect(result.content.contentPlan).toEqual(plan);
});
it('an invented or conflicting dollar operand still blocks after reference normalization', async () => {
  const result = await writeArticleFromPlan(
    provider(
      'In this illustrative plan, $1,000 divided across 10 contributions is $120.00 per month.',
    ),
    plan,
  );
  expect(result.qaBlockers.some((i) => i.startsWith('PROTECTED_FACT_CONFLICT'))).toBe(true);
});
