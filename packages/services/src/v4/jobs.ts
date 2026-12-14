import { artifactSelectionSummarySchema, type ArtifactSelectionSummary } from './artifact-workflow';
/** Uses the existing GenerationJob queue. Payloads contain IDs and compact progress only. */
import { getDb, Prisma, type Topic } from '@budgettrellis/database';
import {
  articlePlanIssues,
  contentIntent,
  deriveReaderPromise,
  readContentPlan,
} from '@budgettrellis/content-engine';
import { v4PolicySchema, fingerprint } from './contracts';
export type V4Stage =
  'PLANNING' | 'RENDERING' | 'CRITIQUING' | 'REPAIRING' | 'READY_FOR_REVIEW' | 'FAILED';
export async function enqueueV4Batch(articleId: string, count: number) {
  if (!articleId || !Number.isInteger(count) || count < 1 || count > 8)
    throw new Error('Choose between one and eight creatives.');
  return getDb().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`v4-enqueue:${articleId}`}))`;
    const settings = await tx.aiSettings.findUnique({ where: { id: 'main' } });
    if (!v4PolicySchema.parse(settings?.creativeV4 ?? {}).grammar)
      throw new Error('V4 generation is disabled.');
    const article = await tx.article.findUniqueOrThrow({ where: { id: articleId } });
    const existing = await tx.generationJob.findFirst({
      where: {
        type: 'GENERATE_CREATIVE',
        status: { in: ['PENDING', 'RUNNING'] },
        AND: [
          { payload: { path: ['articleId'], equals: articleId } },
          {
            OR: [
              { payload: { path: ['operation'], equals: 'V4_BATCH' } },
              { payload: { path: ['operation'], equals: 'ARTIFACT_BATCH' } },
            ],
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return { job: existing, reused: true };
    const job = await tx.generationJob.create({
      data: {
        type: 'GENERATE_CREATIVE',
        maxAttempts: 2,
        payload: {
          operation: 'V4_BATCH',
          articleId,
          count,
          articleIdentity: fingerprint({
            id: article.id,
            title: article.title,
            content: article.content,
          }),
          v4Progress: { stage: 'PLANNING', completed: 0, total: count },
        },
      },
    });
    return { job, reused: false };
  });
}
export async function recordV4Progress(jobId: string, stage: V4Stage, completed = 0, total = 1) {
  const value = JSON.stringify({ stage, completed, total, updatedAt: new Date().toISOString() });
  await getDb()
    .$executeRaw`UPDATE "GenerationJob" SET payload=jsonb_set(payload,'{v4Progress}',${value}::jsonb) WHERE id=${jobId} AND status='RUNNING'`;
}
export type V4ProgressCallback = (
  stage: V4Stage,
  completed?: number,
  total?: number,
) => Promise<void>;
export const noV4Progress: V4ProgressCallback = async () => {};
export function progressPayload(
  value: unknown,
): { stage: string; completed: number; total: number } | null {
  const p = (value ?? {}) as Record<string, unknown>;
  const progress = p['v4Progress'] as Record<string, unknown> | undefined;
  if (!progress || typeof progress.stage !== 'string') return null;
  const count = (value: unknown) => {
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && /^\d+$/.test(value)
          ? Number(value)
          : 0;
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  };
  return {
    stage: progress.stage,
    completed: count(progress.completed),
    total: count(progress.total),
  };
}
// Export Prisma-free metadata shapes to clients through type-only imports.
export type V4JobPayload = Prisma.JsonObject;
function topicInput(topic: Topic | null) {
  return topic
    ? {
        title: topic.title,
        primaryKeyword: topic.primaryKeyword,
        secondaryKeywords: topic.secondaryKeywords,
        notes: topic.notes ?? '',
        searchIntent: topic.searchIntent,
        pinterestIntent: topic.pinterestIntent,
      }
    : null;
}

/** Explicit operator entry; adding this service does not enable the Studio control. */
export async function enqueueArtifactSelection(
  articleId: string,
  origin?: {
    articleJobId: string;
    articleIdentity: string;
    topicIdentity: string;
    topicId: string;
    projectId: string;
  },
) {
  if (!articleId) throw new Error('Choose an article.');
  return getDb().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`v4-enqueue:${articleId}`}))`;
    let parent: Awaited<ReturnType<typeof tx.generationJob.findUniqueOrThrow>> | null = null;
    if (origin) {
      await tx.$queryRaw`SELECT id FROM "GenerationJob" WHERE id=${origin.articleJobId} FOR UPDATE`;
      parent = await tx.generationJob.findUniqueOrThrow({ where: { id: origin.articleJobId } });
      if (parent.type !== 'GENERATE_ARTICLE' || parent.status !== 'RUNNING')
        throw new Error('STALE_STATE: article job no longer owns the portfolio handoff.');
      if (
        parent.topicId !== origin.topicId ||
        (parent.payload as { topicId?: string } | null)?.topicId !== origin.topicId
      )
        throw new Error('STALE_STATE: parent topic differs from the authored article.');
      const linked = (
        parent.payload as {
          creativePortfolio?: { articleId?: string; jobId?: string; articleIdentity?: string };
        } | null
      )?.creativePortfolio;
      if (linked?.jobId) {
        const child = await tx.generationJob.findUniqueOrThrow({ where: { id: linked.jobId } });
        if (
          linked.articleId !== articleId ||
          child.type !== 'GENERATE_CREATIVE' ||
          (child.payload as { articleId?: string } | null)?.articleId !== articleId ||
          (child.payload as { articleIdentity?: string } | null)?.articleIdentity !==
            linked.articleIdentity ||
          !['ARTIFACT_BATCH', 'V4_BATCH'].includes(
            String((child.payload as { operation?: string } | null)?.operation),
          )
        )
          throw new Error('STALE_STATE: invalid portfolio handoff identity.');
        // A parent retry never resurrects completed, failed or cancelled work.
        return { job: child, reused: true };
      }
      await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${articleId} FOR UPDATE`;
    }
    const settings = await tx.aiSettings.findUnique({ where: { id: 'main' } });
    if (!v4PolicySchema.parse(settings?.creativeV4 ?? {}).grammar)
      throw new Error('Creative generation is disabled.');
    const article = await tx.article.findUniqueOrThrow({
      where: { id: articleId },
      include: { topic: true },
    });
    if (
      origin &&
      parent &&
      (article.projectId !== origin.projectId ||
        article.topicId !== parent.topicId ||
        article.topicId !== (parent.payload as { topicId?: string } | null)?.topicId ||
        article.createdAt.getTime() < parent.createdAt.getTime() ||
        !['QA', 'READY', 'PUBLISHED'].includes(article.status) ||
        fingerprint({ id: article.id, title: article.title, content: article.content }) !==
          origin.articleIdentity ||
        fingerprint(topicInput(article.topic)) !== origin.topicIdentity)
    )
      throw new Error('STALE_STATE: authored article changed before the portfolio handoff.');
    const remember = async (jobId: string) => {
      if (!origin) return;
      const value = JSON.stringify({ articleId, jobId, articleIdentity: origin.articleIdentity });
      const count =
        await tx.$executeRaw`UPDATE "GenerationJob" SET payload=jsonb_set(payload,'{creativePortfolio}',${value}::jsonb) WHERE id=${origin.articleJobId} AND status='RUNNING'`;
      if (count !== 1)
        throw new Error('STALE_STATE: article job lease lost before the portfolio handoff.');
    };
    const existing = await tx.generationJob.findFirst({
      where: {
        type: 'GENERATE_CREATIVE',
        status: { in: ['PENDING', 'RUNNING'] },
        AND: [
          { payload: { path: ['articleId'], equals: articleId } },
          {
            OR: [
              { payload: { path: ['operation'], equals: 'V4_BATCH' } },
              { payload: { path: ['operation'], equals: 'ARTIFACT_BATCH' } },
            ],
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      await remember(existing.id);
      return { job: existing, reused: true };
    }
    const job = await tx.generationJob.create({
      data: {
        type: 'GENERATE_CREATIVE',
        maxAttempts: 1,
        payload: {
          operation: 'ARTIFACT_BATCH',
          selectionMode: 'ARTIFACT_PORTFOLIO',
          articleId,
          ...(origin ? { parentArticleJobId: origin.articleJobId } : {}),
          maxFinals: 8,
          candidateBudget: 12,
          articleIdentity: fingerprint({
            id: article.id,
            title: article.title,
            content: article.content,
          }),
          v4Progress: { stage: 'PLANNING', completed: 0, total: 12 },
        },
      },
    });
    await remember(job.id);
    return { job, reused: false };
  });
}

/** Existing queue handoff only: newly authored practical Pinterest packages
 * get CODE previews while the article stays in human review. */
export async function enqueueAuthoredArticlePortfolio(articleId: string, articleJobId: string) {
  const article = await getDb().article.findUniqueOrThrow({
    where: { id: articleId },
    include: { topic: true },
  });
  const plan = (article.content as { contentPlan?: unknown } | null)?.contentPlan;
  const sealed = plan ? readContentPlan(plan) : null;
  if (
    !sealed ||
    sealed.briefSnapshot.contentPackage?.articleWriting !== 'WHOLE_ARTICLE' ||
    sealed.readerPromise?.kind === 'ARTIFACT_OPTIONAL' ||
    contentIntent(article.topic?.pinterestIntent) !== 'PINTEREST_ORIENTED' ||
    !(article.qaReport as { passed?: boolean } | null)?.passed ||
    articlePlanIssues({ id: article.id, title: article.title, content: article.content }).length
  )
    return {
      state: 'SKIPPED' as const,
      reason: 'Article is not a QA-passed practical Pinterest package.',
    };
  const currentTopic = topicInput(article.topic);
  if (
    !currentTopic ||
    sealed.owner.topicId !== article.topicId ||
    sealed.owner.projectId !== article.projectId ||
    article.topic?.projectId !== article.projectId ||
    article.topic?.id !== article.topicId ||
    !sealed.readerPromise ||
    deriveReaderPromise(currentTopic, sealed.readerPromise.origin, sealed.readerPromise.version)
      .id !== sealed.readerPromise.id
  )
    throw new Error('STALE_STATE: topic changed before the portfolio handoff.');
  const parent = await getDb().generationJob.findUniqueOrThrow({ where: { id: articleJobId } });
  if (article.createdAt.getTime() < parent.createdAt.getTime())
    return {
      state: 'SKIPPED' as const,
      reason: 'Existing articles retain the manual creative workflow.',
    };
  const result = await enqueueArtifactSelection(articleId, {
    articleJobId,
    topicId: article.topicId!,
    projectId: article.projectId,
    topicIdentity: fingerprint(currentTopic),
    articleIdentity: fingerprint({
      id: article.id,
      title: article.title,
      content: article.content,
    }),
  });
  return {
    state: result.reused ? ('EXISTING' as const) : ('QUEUED' as const),
    jobId: result.job.id,
  };
}

/** Merge only bounded selection evidence, preserving progress and request identity. */
export async function recordArtifactSelection(jobId: string, summary: ArtifactSelectionSummary) {
  const value = JSON.stringify(artifactSelectionSummarySchema.parse(summary));
  const changed = await getDb()
    .$executeRaw`UPDATE "GenerationJob" SET payload=jsonb_set(payload,'{artifactSelection}',${value}::jsonb) WHERE id=${jobId} AND status='RUNNING' AND payload->>'operation'='ARTIFACT_BATCH'`;
  if (changed !== 1)
    throw new Error('Artifact selection job lease lost before recording its outcome.');
}
