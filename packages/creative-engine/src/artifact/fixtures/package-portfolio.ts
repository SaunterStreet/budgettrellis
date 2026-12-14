/** Generic source-role fixture; never part of the frozen authoring corpus. */
import { designCases } from '../../../../content-engine/src/fixtures/designed-package';
import { buildPlanningCatalog } from '../../../../content-engine/src/plan-catalog';
import { compilePlanSelection } from '../../../../content-engine/src/content-plan';
import type { Block } from '../../../../content-engine/src/blocks';

export function packagePortfolioFixture() {
  const initial = designCases.checklist();
  const context = structuredClone(initial.context);
  const pkg = context.brief.contentPackage!;
  pkg.articleWriting = 'WHOLE_ARTICLE';
  const companions: { heading: string; block: Block }[] = [
    {
      heading: 'Household review worksheet',
      block: {
        type: 'table',
        columns: ['Field', 'Your entry'],
        rows: [
          ['Record to check', ''],
          ['Missing information', ''],
          ['Next review date', ''],
        ],
      },
    },
    {
      heading: 'Prepare your records',
      block: {
        type: 'list',
        ordered: true,
        items: [
          'Gather the records you want to review.',
          'Open the account record you need.',
          'Write down questions to check later.',
        ],
      },
    },
  ];
  pkg.secondarySources = companions.map((source, i) => ({
    sectionIndex: i + 1,
    block: source.block as never,
  }));
  for (const [i, source] of companions.entries()) {
    context.brief.outline.push({
      heading: source.heading,
      points: ['Explain how to use this companion with your records.'],
      blockTypes: [],
    });
    pkg.articleSections.push({
      sectionIndex: i + 1,
      role: 'SECONDARY',
      explanationGoal: 'Explain how to use this complete companion with your records.',
    });
  }
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: 'Use this household reference with your own records before deciding what action to take.',
    },
  ];
  for (const [index, section] of context.brief.outline.entries())
    blocks.push(
      { type: 'heading', level: 2, text: section.heading },
      {
        type: 'paragraph',
        text: 'Check these entries against your records and leave uncertain information open for review.',
      },
      ...plan.objects
        .filter((o) => o.sourceSections.includes(index))
        .map((o) => ({ ...o.block, sourceObjectId: o.id })),
    );
  return {
    context,
    plan,
    promise: initial.promise,
    article: {
      id: plan.owner.articleId,
      title: plan.topicTitle,
      content: { contentPlan: plan, blocks },
    },
  };
}
