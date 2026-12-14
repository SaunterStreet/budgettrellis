import { GenerationContractError, ContentPlanError } from '@budgettrellis/content-engine';
import { z } from 'zod';
import { getDb, type GenerationJob } from '@budgettrellis/database';
import { generateArticleForTopic, generateBriefForTopic, runArticleQa } from './articles';
import { generateConceptsForArticle, renderCreativeById } from './creatives';
import { composeConceptCreativeJob } from './visuals';
import { commitImport } from './analytics';

/**
 * Job handlers: typed dispatch for the queue worker. Payloads are validated
 * with zod before execution; invalid payloads fail fast with clear errors.
 */

export type JobHandler = (payload: Record<string, unknown>) => Promise<unknown>;

const briefPayload = z.object({ topicId: z.string().min(1) });
const articlePayload = z.object({ topicId: z.string().min(1) });
const qaPayload = z.object({ articleId: z.string().min(1) });
const conceptsPayload = z.object({
  articleId: z.string().min(1),
  count: z.number().int().min(1).max(12).optional(),
  conceptId: z.string().min(1).optional(),
});
const renderPayload = z.object({ creativeId: z.string().min(1) });
const importPayload = z.object({
  csvText: z.string().min(1),
  filename: z.string().default('upload.csv'),
  source: z.enum(['PINTEREST', 'GA4', 'MANUAL', 'OTHER']).default('PINTEREST'),
  pinScoped: z.boolean().default(false),
});

export const JOB_HANDLERS: Record<GenerationJob['type'], JobHandler> = {
  GENERATE_BRIEF: async (raw) => {
    const { topicId } = briefPayload.parse(raw);
    return generateBriefForTopic(topicId);
  },
  GENERATE_ARTICLE: async (raw) => {
    const { topicId } = articlePayload.parse(raw);
    try {
      const result = await generateArticleForTopic(topicId);
      if (typeof raw['__jobId'] !== 'string') return result;
      const { enqueueAuthoredArticlePortfolio } = await import('./v4/jobs');
      const creativePortfolio = await enqueueAuthoredArticlePortfolio(
        result.articleId,
        raw['__jobId'],
      );
      return { ...result, creativePortfolio };
    } catch (error) {
      if (
        (error instanceof GenerationContractError || error instanceof ContentPlanError) &&
        typeof raw['__jobId'] === 'string'
      ) {
        // Retain the exact rejected response for offline diagnosis; never persist it as an Article.
        const jobId = raw['__jobId'];
        const evidence = JSON.stringify({
          version: 1,
          ...(error instanceof GenerationContractError
            ? {
                issues: error.issues,
                output: error.output,
                ...(error.evidence ? { input: error.evidence } : {}),
              }
            : {
                stage: 'content-plan-preflight',
                issues: [{ message: error.message }],
                input: error.evidence ?? null,
              }),
        });
        // Retry evidence cannot erase a committed creative child link or audit.
        await getDb()
          .$executeRaw`UPDATE "GenerationJob" SET payload=jsonb_set(payload,'{articleValidationFailure}',${evidence}::jsonb) WHERE id=${jobId} AND status='RUNNING'`.catch(
          () => console.error('Unable to retain article validation evidence', jobId),
        );
      }
      throw error;
    }
  },
  QA_ARTICLE: async (raw) => {
    const { articleId } = qaPayload.parse(raw);
    return runArticleQa(articleId);
  },
  GENERATE_CREATIVE: async (raw) => {
    if (
      'operation' in raw &&
      !['REWORK', 'V4_CRITIC', 'V4_BATCH', 'ARTIFACT_BATCH'].includes(String(raw['operation']))
    )
      throw new Error('Unknown creative operation');
    if (raw['operation'] === 'ARTIFACT_BATCH') {
      const { artifactRuntimePayloadSchema } = await import('./v4/artifact-workflow');
      const p = artifactRuntimePayloadSchema.parse(raw);
      if (p.parentArticleJobId) {
        const parent = await getDb().generationJob.findUniqueOrThrow({
          where: { id: p.parentArticleJobId },
        });
        const handoff = (
          parent.payload as { creativePortfolio?: { articleId?: string; jobId?: string } } | null
        )?.creativePortfolio;
        if (
          parent.type !== 'GENERATE_ARTICLE' ||
          !['RUNNING', 'COMPLETED'].includes(parent.status) ||
          handoff?.jobId !== p.__jobId ||
          handoff.articleId !== p.articleId
        )
          throw new Error(
            'STALE_STATE: parent article job no longer authorizes this creative portfolio.',
          );
      }
      const { generateArtifactBatch } = await import('./v4/artifact-batch');
      // Dedicated operation: never invokes the legacy Director or PHOTO enhancer.
      const result = await generateArtifactBatch(
        p.articleId,
        p.__jobId,
        p.articleIdentity,
        p.selectionMode,
      );
      const { recordArtifactSelection } = await import('./v4/jobs');
      if (!result.artifactSelection) throw new Error('ARTIFACT_SELECTION_OUTCOME_MISSING');
      await recordArtifactSelection(p.__jobId, result.artifactSelection);
      return result;
    }
    if (raw['operation'] === 'V4_BATCH') {
      const { creativeJobContract } = await import('./v4/artifact-workflow');
      const contract = creativeJobContract(raw);
      // Explicitly staged until artifact render/commit gates are certified. Never
      // reinterpret a variable selection as the historical exact-count job.
      if (contract.mode === 'ARTIFACT_SELECTION')
        throw new Error(
          'ARTIFACT_SELECTION_UNAVAILABLE: candidate selection has not been enabled.',
        );
      const p = z
        .object({
          articleId: z.string().min(1),
          count: z.number().int().min(1).max(8),
          articleIdentity: z.string().length(64),
          __jobId: z.string().min(1),
        })
        .parse(raw);
      const { generateV4Batch } = await import('./v4/batch');
      const { recordV4Progress } = await import('./v4/jobs');
      const batch = await generateV4Batch(
        p.articleId,
        p.count,
        p.__jobId,
        (stage, completed, total) => recordV4Progress(p.__jobId, stage, completed, total),
        p.articleIdentity,
      );
      // V4.1 mixed media: if (and only if) the operator enabled PHOTO, the
      // same Generate click converts at most maxPhotoPerBatch CODE finals to
      // PHOTO through the durable Runway path. Disabled => zero Runway work.
      const { photoPolicy } = await import('./v4/photo-policy');
      if ((await photoPolicy()).enabled) {
        const { enhanceBatchWithPhoto } = await import('./v4/photo-batch');
        await enhanceBatchWithPhoto(p.articleId);
      }
      return batch;
    }
    if (raw['operation'] === 'V4_PHOTO') {
      const p = z.object({ articleId: z.string().min(1), __jobId: z.string().min(1) }).parse(raw);
      const { enhanceBatchWithPhoto } = await import('./v4/photo-batch');
      const { recordV4Progress } = await import('./v4/jobs');
      recordV4Progress(p.__jobId, 'RENDERING', 0, 1);
      const result = await enhanceBatchWithPhoto(p.articleId);
      recordV4Progress(p.__jobId, 'RENDERING', 1, 1);
      return result;
    }
    if (raw['operation'] === 'V4_CRITIC') {
      const { creativeId } = renderPayload.parse(raw);
      const { runV4CriticJob } = await import('./v4/orchestration');
      const { recordV4Progress } = await import('./v4/jobs');
      return runV4CriticJob(
        creativeId,
        typeof raw['__jobId'] === 'string'
          ? (stage) => recordV4Progress(raw['__jobId'] as string, stage)
          : undefined,
      );
    }
    if (raw['operation'] === 'REWORK') {
      const p = z
        .object({
          operation: z.literal('REWORK'),
          creativeId: z.string().min(1),
          mode: z.enum(['HOOK', 'COPY', 'LAYOUT', 'VISUAL', 'FULL_REWORK']),
          requestId: z.string().uuid(),
        })
        .parse(raw);
      const { executeConstrainedRework } = await import('./creative-rework');
      const result = await executeConstrainedRework(p.creativeId, p.mode, p.requestId);
      if (!result.ok) throw new Error(result.reason ?? 'REWORK_UNSATISFIED');
      return result;
    }
    const { articleId, count, conceptId } = conceptsPayload.parse(raw);
    // Growth Engine path: compose a final creative for one APPROVED concept
    // (code-rendered or AI-assisted per the visual strategy + budgets).
    if (conceptId) return composeConceptCreativeJob(articleId, conceptId);
    return generateConceptsForArticle(articleId, count ?? 6, {
      requestId: typeof raw['__jobId'] === 'string' ? raw['__jobId'] : undefined,
    });
  },
  RENDER_CREATIVE: async (raw) => {
    const { creativeId } = renderPayload.parse(raw);
    return renderCreativeById(creativeId);
  },
  IMPORT_ANALYTICS: async (raw) => {
    const p = importPayload.parse(raw);
    return commitImport(p.csvText, {
      filename: p.filename,
      source: p.source,
      pinScoped: p.pinScoped,
    });
  },
};

export function handlerFor(type: GenerationJob['type']): JobHandler {
  const handler = JOB_HANDLERS[type];
  if (!handler) throw new Error(`No handler registered for job type ${type}`);
  return handler;
}
