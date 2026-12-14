import { buildPlanningCatalog } from '../../plan-catalog';
import { compilePlanSelection, type PlanBrief, type PlanContext } from '../../content-plan';
import { deriveReaderPromise, type TopicPromiseInput } from '../../reader-promise';
export function promisedSource(
  input: TopicPromiseInput,
  points: string[],
  extra: PlanBrief['outline'] = [],
) {
  const promise = deriveReaderPromise(input);
  const context: PlanContext = {
    articleId: 'contract-source',
    projectId: 'contract-project',
    topicId: 'contract-topic',
    briefId: 'contract-brief',
    topicTitle: input.title,
    readerPromise: promise,
    internalLinks: [],
    brief: {
      angle: 'Source-authored household guidance.',
      keywords: [input.primaryKeyword ?? 'household'],
      wordTarget: 1600,
      claims: [],
      outline: [
        { heading: input.primaryKeyword ?? 'Household utility', points, blockTypes: ['list'] },
        ...extra,
      ],
      utilityPlan: { promiseId: promise.id, sourceSections: [0] },
    },
  };
  const catalog = buildPlanningCatalog(context, 5);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 5,
  });
  const article = {
    id: plan.owner.articleId,
    title: plan.topicTitle,
    content: {
      contentPlan: plan,
      blocks: plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    },
  };
  return { promise, context, catalog, plan, article };
}
