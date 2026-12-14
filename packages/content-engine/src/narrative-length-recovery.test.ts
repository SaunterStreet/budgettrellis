import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/underlength-source-article.json';
import { derivePackageReaderPromise } from './reader-promise';
import { readerTaskOutline } from './reader-task-outline';
import { readContentPlan, compilePlanSelection, type PlanContext } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { assembleArticleSkeleton, compileArticleSkeleton } from './article-skeleton';
import { blocksToPlainText } from './blocks';

it('the retained 294-word incident repairs only its application paragraph within lifetime limits', async () => {
  const old = readContentPlan(incident.plan);
  const promise = derivePackageReaderPromise(incident.topic);
  const brief = structuredClone(old.briefSnapshot);
  brief.utilityPlan!.promiseId = promise.id;
  brief.contentPackage!.promiseId = promise.id;
  brief.contentPackage!.topicInputHash = promise.inputHash;
  const context: PlanContext = {
    articleId: old.owner.articleId,
    projectId: old.owner.projectId,
    topicId: old.owner.topicId,
    briefId: old.owner.briefId,
    topicTitle: old.topicTitle,
    readerPromise: promise,
    internalLinks: old.internalLinks,
    brief: readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, promise),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const copy = incident.article.blocks.filter((b) => b.type === 'paragraph').map((b) => b.text!);
  expect(copy).toHaveLength(4);
  expect(
    blocksToPlainText(incident.article.blocks as never)
      .split(/\s+/)
      .filter(Boolean),
  ).toHaveLength(294);
  const initial = { opening: [copy[0]!], 'section-0': [copy[1]!], 'section-2': [copy[3]!] };
  const initialBlocks = assembleArticleSkeleton(compileArticleSkeleton(plan), plan, initial);
  expect(blocksToPlainText(initialBlocks).split(/\s+/).filter(Boolean).length).toBeLessThan(300);
  const requests: TextGenerationRequest[] = [];
  const provider = {
    name: 'incident-regression',
    configured: true,
    generateStructured: async (req: TextGenerationRequest) => {
      requests.push(req);
      const data =
        req.task === 'article.source-review'
          ? { issues: (JSON.parse(req.prompt).candidates as unknown[]).map(() => null) }
          : {
              prose:
                requests.length === 1
                  ? [copy[0], copy[1], copy[3]]
                  : [
                      copy[3] +
                        ' Keep the related note beside that entry while you check the original record.',
                    ],
            };
      return {
        data,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: req.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as TextGenerationProvider;
  const result = await generateSkeletonNarrative(provider, plan);
  const writes = requests.filter((r) => r.task === 'article.from-plan');
  expect(writes).toHaveLength(2);
  expect(writes[1]!.variables!.slots).toHaveLength(1);
  expect(
    (writes[1]!.variables!.slots as { id: string; previousFailure: string[] }[])[0],
  ).toMatchObject({ id: 'section-2' });
  expect(JSON.stringify(writes[1]!.variables!.slots)).toContain('minimum 300');
  expect(result.narrative.opening).toEqual([copy[0]]);
  expect(result.narrative['section-0']).toEqual([copy[1]]);
  expect(result.narrative['section-1']).toBeUndefined();
  const blocks = assembleArticleSkeleton(result.skeleton, plan, result.narrative);
  expect(blocksToPlainText(blocks).split(/\s+/).filter(Boolean).length).toBeGreaterThanOrEqual(300);
  expect(readNarrativeCheckpoint(result.checkpoint, plan)).toEqual(result.checkpoint);
  expect(readContentPlan(incident.plan)).toEqual(old);
  const resumed = await generateSkeletonNarrative(
    {
      ...provider,
      generateStructured: async () => {
        throw Error('duplicate paid request');
      },
    },
    plan,
    { checkpoint: result.checkpoint },
  );
  expect(resumed.checkpoint.calls).toEqual(result.checkpoint.calls);
});
