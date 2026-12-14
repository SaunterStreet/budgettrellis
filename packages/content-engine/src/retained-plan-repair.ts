/** Explicit operator repair: exact retained blocks enter the normal catalog/seal.
 * Never called by automatic generation, repair, selection or publishing. */
import {
  articlePlanIssues,
  compilePlanSelection,
  readContentPlan,
  planHash,
  ContentPlanError,
  type PlanContext,
} from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import type { Block } from './blocks';
import { allowedQuantitativeFacts } from './plan-quantities';

export function prepareRetainedPlanRepair(
  article: { id: string; content: { blocks: Block[]; contentPlan: unknown } },
  expectedPlanId: string,
  sources: { blockIndex: number; block: Block }[],
) {
  const old = readContentPlan(article.content.contentPlan);
  if (
    old.owner.articleId !== article.id ||
    old.id !== expectedPlanId ||
    old.selection?.catalogVersion === 3 ||
    articlePlanIssues(article).length
  )
    throw new ContentPlanError('STALE_OR_INVALID_REPAIR_SOURCE');
  const brief = structuredClone(old.briefSnapshot);
  const retainedSources = sources.map(({ blockIndex, block }) => {
    if (
      JSON.stringify(article.content.blocks[blockIndex]) !== JSON.stringify(block) ||
      block.sourceObjectId ||
      block.type !== 'list'
    )
      throw new ContentPlanError('FORGED_OR_CHANGED_REPAIR_SOURCE');
    const sectionIndex = brief.outline.length;
    brief.outline.push({
      heading: `Retained source block ${blockIndex}`,
      points: [...block.items],
      blockTypes: ['list'],
    });
    return {
      articleId: article.id,
      blockIndex,
      blockHash: planHash(block),
      sectionIndex,
      block: structuredClone(block),
    };
  });
  brief.retainedSources = retainedSources;
  const context: PlanContext = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief,
    internalLinks: old.internalLinks,
  };
  const catalog = buildPlanningCatalog(context, 3);
  const oldEntries = old.objects.map((o) => {
    const e = catalog.entries.find(
      (e) =>
        e.name === o.name &&
        planHash(e.block) === planHash(o.block) &&
        planHash(e.sourceSections) === planHash(o.sourceSections),
    );
    if (!e) throw new ContentPlanError('EXISTING_OBJECT_NOT_RECONSTRUCTABLE');
    return e;
  });
  const addedEntries = retainedSources.map((r) =>
    catalog.entries.find((e) => e.sourcePath === `retainedSources.${r.blockIndex}`)!,
  );
  const plan = compilePlanSelection(
    { objectIds: [...oldEntries, ...addedEntries].map((e) => e.id) },
    context,
    { catalogSemantics: 3 },
  );
  const blocks = structuredClone(article.content.blocks);
  const metadataRebindings: { blockIndex: number; oldFactId: string; newFactId: string }[] = [];
  const oldFacts = allowedQuantitativeFacts(old),
    newFacts = allowedQuantitativeFacts(plan);
  blocks.forEach((b, i) => {
    if (b.type !== 'paragraph' || !b.quantitativeFactId) return;
    const previous = oldFacts.find((f) => f.id === b.quantitativeFactId && f.text === b.text);
    const next =
      previous &&
      newFacts.find(
        (f) => f.sourceObjectId === previous.sourceObjectId && f.text === previous.text,
      );
    if (!previous || !next) throw new ContentPlanError('VERIFIED_FACT_NOT_RECONSTRUCTABLE');
    metadataRebindings.push({ blockIndex: i, oldFactId: b.quantitativeFactId, newFactId: next.id });
    b.quantitativeFactId = next.id;
  });
  const additions = retainedSources.map((r) => {
    const object = plan.objects.find((o) => planHash(o.block) === r.blockHash)!;
    if (!object) throw new ContentPlanError('REPAIRED_OBJECT_NOT_RECONSTRUCTABLE');
    blocks[r.blockIndex] = { ...blocks[r.blockIndex]!, sourceObjectId: object.id } as Block;
    return {
      objectId: object.id,
      blockIndex: r.blockIndex,
      blockHash: r.blockHash,
      sourceSections: object.sourceSections,
      block: object.block,
    };
  });
  if (
    old.objects.some((o) => planHash(plan.objects.find((p) => p.id === o.id)) !== planHash(o)) ||
    planHash(plan.claims) !== planHash(old.claims)
  )
    throw new ContentPlanError('EXISTING_VERIFIED_INFORMATION_CHANGED');
  const content = { ...article.content, blocks, contentPlan: plan };
  const issues = articlePlanIssues({ id: article.id, content });
  if (issues.length) throw new ContentPlanError(issues.join('; '));
  readContentPlan(plan);
  return {
    content,
    delta: {
      articleId: article.id,
      oldPlanId: old.id,
      newPlanId: plan.id,
      oldObjects: old.objects.map((o) => o.id),
      addedObjects: additions,
      metadataRebindings,
      proseChanged: false,
      claimsChanged: false,
    },
  };
}
