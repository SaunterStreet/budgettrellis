import { generatePlannedArticle } from './article-plan';
import { generateDurableBrief } from './brief-generation';
import { researchBriefIdentity } from './research-stage';
import { project as defaultProjectConfig, type ProjectConfig } from '@budgettrellis/config';
import {
  blocksToPlainText,
  canonicalArticleLinks,
  constrainGeneratedLinks,
  articlePlanIssues,
  deriveReaderPromise,
  derivePracticalReaderPromise,
  readContentPlan,
  readReaderPromise,
  planHash,
  ContentPlanError,
  runQa,
  uniqueSlug,
  type Block,
  type QaReport,
} from '@budgettrellis/content-engine';
import { contentIntent, creativeReadiness } from '@budgettrellis/content-engine';
import { getDb, Prisma } from '@budgettrellis/database';
import { readingMinutes, slugify } from '@budgettrellis/shared';
import { createRoutedProvider, DbCostRecorder } from './ai-settings';
import type { Article } from '@budgettrellis/database';

/**
 * Article pipeline services: brief -> draft -> QA -> approval -> publish.
 * Shared by admin server actions, the worker, and internal n8n endpoints.
 */

// Routing owns configured fallbacks, circuit breaking and budget enforcement.
// A setup/budget failure must park generation rather than open an unmetered route.

export async function generateBriefForTopic(topicId: string): Promise<{ briefId: string }> {
  const db = getDb();
  const topic = await db.topic.findUniqueOrThrow({
    where: { id: topicId },
    include: { category: true },
  });
  const linkTargets = await db.article.findMany({
    where: { projectId: topic.projectId, status: 'PUBLISHED' },
    select: { title: true, slug: true, status: true },
  });
  const readerPromise = derivePracticalReaderPromise({
    title: topic.title,
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: topic.secondaryKeywords,
    notes: topic.notes ?? '',
    searchIntent: topic.searchIntent,
    pinterestIntent: topic.pinterestIntent,
  });
  if (readerPromise.kind === 'AMBIGUOUS')
    throw new ContentPlanError(readerPromise.reasons.join('; '));
  const priorBrief = await db.contentBrief.findUnique({ where: { topicId: topic.id } });
  if ((priorBrief?.generationMeta as Record<string, unknown> | null)?.contentPlanCheckpoint)
    throw new ContentPlanError(
      'SEALED_PLAN: Fresh briefing cannot replace an existing sealed plan; use the supported revision lifecycle.',
    );
  const provider = await createRoutedProvider('BRIEF_GENERATION', {
    cost: {
      record: async (input) => {
        if (input.accountingKey) return new DbCostRecorder(topic.projectId).record(input);
        if (!input.success || input.meta?.promptVersion.startsWith('source-utility-review@'))
          await new DbCostRecorder(topic.projectId).record(input);
      },
    },
  });
  return generateDurableBrief(provider, topic, readerPromise, {
    readerPromise,
    requireContentPackage: true,
    practicalAuthoring: true,
    authoringVersion: 'article-skeleton@3',
    notes: topic.notes ?? '',
    internalLinks: canonicalArticleLinks(linkTargets),
    topicTitle: topic.title,
    categoryName: topic.category?.name ?? 'Budgeting',
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: topic.secondaryKeywords,
    searchIntent: topic.searchIntent,
    pinterestIntent: topic.pinterestIntent,
  });
}

export interface GeneratedArticleResult {
  articleId: string;
  slug: string;
  qa: QaReport;
}

export async function generateArticleForTopic(topicId: string): Promise<GeneratedArticleResult> {
  const db = getDb();
  const topic = await db.topic.findUniqueOrThrow({
    where: { id: topicId },
    include: { category: true, brief: true },
  });

  const prior = await db.article.findUnique({ where: { topicId } });
  if (prior) return { articleId: prior.id, slug: prior.slug, qa: await runArticleQa(prior.id) };
  let brief = topic.brief;
  const pendingResearch =
    brief?.status === 'BRIEFING' ||
    brief?.status === 'RESEARCHING' ||
    Boolean(
      (brief?.generationMeta as { researchStage?: { status: string } } | null)?.researchStage &&
      ((brief?.generationMeta as { researchStage: { status: string } }).researchStage.status !==
        'COMPLETE' ||
        brief?.status !== 'PLANNED') &&
      !(brief?.generationMeta as Record<string, unknown> | null)?.contentPlanCheckpoint,
    );
  if (!brief || pendingResearch) {
    await generateBriefForTopic(topicId);
    brief = await db.contentBrief.findUniqueOrThrow({ where: { topicId } });
  }

  const existing = await db.article.findMany({
    where: { projectId: topic.projectId },
    select: { slug: true, title: true, excerpt: true, status: true },
  });
  const existingSlugs = new Set(existing.map((a) => a.slug));

  const provider = await createRoutedProvider('ARTICLE_GENERATION', {
    cost: {
      record: async (input) => {
        if (input.accountingKey) return new DbCostRecorder(topic.projectId).record(input);
        // Completed narrative writes and reviews belong to the checkpoint's
        // stable call key, including malformed review JSON. Unknown-usage
        // provider faults still belong to route accounting.
        if (
          input.meta?.promptVersion.startsWith('source-utility-review@') ||
          (!input.success &&
            ![
              'article-narrative-slots@',
              'article-narrative-plain-slot@',
              'article-source-review@',
              'article-semantic-realization@',
              'article-semantic-review@',
              'article-evidence-realization@',
              'article-evidence-review@',
            ].some((prefix) => input.meta?.promptVersion.startsWith(prefix)))
        )
          await new DbCostRecorder(topic.projectId).record(input);
      },
    },
  });
  const briefMeta = brief.generationMeta as {
    claims?: import('@budgettrellis/content-engine').ArticleClaim[];
    calculationRequests?: import('@budgettrellis/content-engine').CalculationRequest[];
    readerPromise?: import('@budgettrellis/content-engine').ReaderPromise;
    utilityPlan?: import('@budgettrellis/content-engine').ReaderUtilityPlan;
    contentPackage?: import('@budgettrellis/content-engine').ContentPackage;
  } | null;
  const topicInput = {
    title: topic.title,
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: topic.secondaryKeywords,
    notes: topic.notes ?? '',
    searchIntent: topic.searchIntent,
    pinterestIntent: topic.pinterestIntent,
  };
  const storedPromise = briefMeta?.readerPromise
    ? readReaderPromise(briefMeta.readerPromise)
    : null;
  const readerPromise = deriveReaderPromise(
    topicInput,
    storedPromise?.origin ?? 'TOPIC',
    storedPromise?.version ?? 'reader-promise@1',
  );
  if (readerPromise.kind === 'AMBIGUOUS')
    throw new ContentPlanError(readerPromise.reasons.join('; '));
  if (
    briefMeta?.readerPromise &&
    planHash(readReaderPromise(briefMeta.readerPromise)) !== planHash(readerPromise)
  )
    throw new ContentPlanError(
      'Topic contract changed after briefing; create a fresh brief before generation',
    );
  const { article, meta, plan, costIds, stages, briefFence } = await generatePlannedArticle(
    provider,
    {
      readerPromise,
      projectId: topic.projectId,
      topicId: topic.id,
      briefId: brief.id,
      topicTitle: topic.title,
      brief: {
        angle: brief.angle,
        outline: brief.outline as { heading: string; points: string[]; blockTypes: string[] }[],
        keywords: brief.keywords,
        wordTarget: brief.wordTarget,
        claims: briefMeta?.claims ?? [],
        ...(briefMeta?.utilityPlan ? { utilityPlan: briefMeta.utilityPlan } : {}),
        ...(briefMeta?.contentPackage ? { contentPackage: briefMeta.contentPackage } : {}),
        ...(briefMeta?.calculationRequests
          ? { calculationRequests: briefMeta.calculationRequests }
          : {}),
      },
      internalLinks: canonicalArticleLinks(existing),
    },
  );

  const freshLinkTargets = await db.article.findMany({
    where: { projectId: topic.projectId, status: 'PUBLISHED' },
    select: { title: true, slug: true, status: true },
  });
  article.blocks = constrainGeneratedLinks(article.blocks, canonicalArticleLinks(freshLinkTargets));
  const slug = uniqueSlug(slugify(article.title || topic.title), existingSlugs);
  const qa = runQa(
    { ...article, slug },
    {
      existingSlugs,
      publishedSlugs: new Set(
        freshLinkTargets.filter((a) => a.status === 'PUBLISHED').map((a) => a.slug),
      ),
      existingTitles: new Set(existing.map((a) => a.title.toLowerCase())),
      otherExcerpts: existing.map((a) => ({ slug: a.slug, excerpt: a.excerpt })),
    },
  );

  addPlanQa(
    qa,
    articlePlanIssues({
      id: plan.owner.articleId,
      content: { blocks: article.blocks, contentPlan: plan },
    }),
  );

  const author = await db.author.findFirstOrThrow();
  const persisted = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${topicId}))`;
    const prior = await tx.article.findUnique({ where: { topicId } });
    if (prior) return prior;
    if (briefFence) {
      await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${topicId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ContentBrief" WHERE "id" = ${briefFence.id} FOR UPDATE`;
      const currentBrief = await tx.contentBrief.findUniqueOrThrow({
        where: { id: briefFence.id },
      });
      if (
        currentBrief.updatedAt.getTime() !== briefFence.updatedAt.getTime() ||
        researchBriefIdentity(currentBrief) !== briefFence.identity
      )
        throw new ContentPlanError(
          'STALE_STATE: Brief changed after the completed article checkpoint.',
        );
    }
    const freshTopic = await tx.topic.findUniqueOrThrow({ where: { id: topicId } });
    const freshInput = {
      title: freshTopic.title,
      primaryKeyword: freshTopic.primaryKeyword,
      secondaryKeywords: freshTopic.secondaryKeywords,
      notes: freshTopic.notes ?? '',
      searchIntent: freshTopic.searchIntent,
      pinterestIntent: freshTopic.pinterestIntent,
    };
    const freshPromise = deriveReaderPromise(
      freshInput,
      readerPromise.origin,
      readerPromise.version,
    );
    if (freshPromise.id !== readerPromise.id)
      throw new ContentPlanError('STALE_STATE: topic promise changed during article generation');
    const created = await tx.article.create({
      data: {
        id: plan.owner.articleId,
        projectId: topic.projectId,
        topicId: topic.id,
        categoryId: topic.categoryId,
        authorId: author.id,
        title: article.title,
        slug,
        status: 'QA',
        excerpt: article.excerpt,
        content: JSON.parse(JSON.stringify({ blocks: article.blocks, contentPlan: plan })),
        seoTitle: article.seoTitle,
        seoDescription: article.seoDescription,
        readingMinutes: readingMinutes(blocksToPlainText(article.blocks as Block[])),
        generationMeta: JSON.parse(JSON.stringify({ ...meta, stages })),
        qaReport: JSON.parse(JSON.stringify(qa)),
        qaScore: qa.score,
        qaRevisionVersion: 1,
      },
    });
    await tx.articleRevision.create({
      data: {
        articleId: created.id,
        version: 1,
        content: JSON.parse(JSON.stringify({ blocks: article.blocks, contentPlan: plan })),
        note: `Generated via ${meta.provider}/${meta.model}`,
        source: 'GENERATION',
      },
    });
    for (const claim of article.claims) {
      await tx.articleSource.create({
        data: {
          articleId: created.id,
          claimType: claim.claimType,
          claim: claim.claim,
          url: claim.url,
          title: claim.title,
          status: claim.claimType === 'CALCULATED_FACT' ? 'VERIFIED' : 'UNVERIFIED',
          verifiedAt: claim.claimType === 'CALCULATED_FACT' ? new Date() : null,
        },
      });
    }
    await tx.generationCost.updateMany({
      where: { id: { in: costIds }, articleId: null, projectId: topic.projectId },
      data: { articleId: created.id },
    });
    if (briefFence)
      await tx.topic.updateMany({
        where: { id: topic.id, status: { in: ['IDEA', 'PRIORITIZED'] } },
        data: { status: 'IN_PROGRESS' },
      });
    else await tx.topic.update({ where: { id: topic.id }, data: { status: 'IN_PROGRESS' } });
    return created;
  });
  return {
    articleId: persisted.id,
    slug: persisted.slug,
    qa: persisted.qaReport as unknown as QaReport,
  };
}

/** Re-run QA on an existing article (content may have been edited). */
export async function runArticleQa(
  articleId: string,
  db: Prisma.TransactionClient = getDb(),
): Promise<QaReport> {
  const article = await db.article.findUniqueOrThrow({
    where: { id: articleId },
    include: { sources: true },
  });
  const blocks = ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
  const others = await db.article.findMany({
    where: { projectId: article.projectId, id: { not: article.id } },
    select: { slug: true, title: true, excerpt: true, status: true },
  });
  const qa = runQa(
    {
      title: article.title,
      slug: article.slug,
      excerpt: article.excerpt,
      seoDescription: article.seoDescription,
      blocks,
      claims: article.sources.map((s) => ({
        claimType: s.claimType,
        claim: s.claim,
        url: s.url ?? undefined,
      })),
    },
    {
      existingSlugs: new Set(others.map((a) => a.slug)),
      publishedSlugs: new Set(others.filter((a) => a.status === 'PUBLISHED').map((a) => a.slug)),
      existingTitles: new Set(others.map((a) => a.title.toLowerCase())),
      otherExcerpts: others.map((a) => ({ slug: a.slug, excerpt: a.excerpt })),
    },
  );
  addPlanQa(qa, articlePlanIssues(article));
  // Bind the stored report to the revision it was computed against so
  // approval can reject stale QA (qaRevisionVersion must equal the latest
  // revision version at decision time).
  const revisions = await db.articleRevision.findMany({
    where: { articleId },
    select: { version: true },
  });
  const qaRevisionVersion = revisions.length > 0 ? Math.max(...revisions.map((r) => r.version)) : 0;
  await db.article.update({
    where: { id: articleId },
    data: {
      qaReport: JSON.parse(JSON.stringify(qa)),
      qaScore: qa.score,
      qaRevisionVersion,
      ...(!qa.passed || article.status === 'DRAFT' ? { status: 'QA' as const } : {}),
    },
  });
  return qa;
}

/**
 * Human approval gate: QA must have passed (no critical failures) and every
 * SOURCE_REQUIRED claim must be verified before an article can go READY.
 */
export async function articleCreativeReadiness(articleId: string) {
  const db = getDb();
  const article = await db.article.findUnique({
    where: { id: articleId },
    include: { topic: true },
  });
  if (!article) return null;
  const intent = contentIntent(article.topic?.pinterestIntent ?? '');
  const plan = (article.content as { contentPlan?: unknown } | null)?.contentPlan;
  const sealed = plan === undefined ? undefined : readContentPlan(plan);
  const promise = article.topic
    ? deriveReaderPromise({
        title: article.topic.title,
        primaryKeyword: article.topic.primaryKeyword,
        secondaryKeywords: article.topic.secondaryKeywords,
        notes: article.topic.notes ?? '',
        searchIntent: article.topic.searchIntent,
        pinterestIntent: article.topic.pinterestIntent,
      })
    : undefined;
  return creativeReadiness(sealed, intent, sealed?.readerPromise ?? promise);
}

export async function approveArticle(
  articleId: string,
  opts: { publish?: boolean; actorId?: string } = {},
): Promise<{ ok: true } | { ok: false; reason: string }> {
  return getDb().$transaction(
    async (db) => {
      await db.$queryRaw`SELECT id FROM "Article" WHERE id = ${articleId} FOR UPDATE`;
      const article = await db.article.findUniqueOrThrow({
        where: { id: articleId },
        include: { sources: true },
      });
      if (!['QA', 'READY', 'PUBLISHED'].includes(article.status))
        return { ok: false as const, reason: 'Run QA and review this article before approval.' };
      const qa = await runArticleQa(articleId, db);
      if (!qa.passed) {
        return {
          ok: false as const,
          reason: `QA has ${qa.criticalFailures} critical failure(s) — resolve before approval.`,
        };
      }
      // Pinterest-oriented workflow gate: the article must not be born
      // structurally useless for the pin workflow. This is a readiness gate,
      // NOT an article-QA verdict — a factually valid article can still be
      // blocked here until a reader utility is retained.
      {
        const topic = await db.topic.findFirst({
          where: { article: { id: articleId } },
          select: {
            title: true,
            primaryKeyword: true,
            secondaryKeywords: true,
            notes: true,
            searchIntent: true,
            pinterestIntent: true,
          },
        });
        const intent = contentIntent(topic?.pinterestIntent ?? '');
        const plan = (article.content as { contentPlan?: unknown } | null)?.contentPlan;
        // Legacy pre-plan articles have no plan to evaluate; the gate applies
        // only to planned articles (every article this pipeline generates).
        // Only the original sealed contract governs content approval. An
        // inferred promise cannot retroactively change a legacy plan's seal.
        const readiness =
          plan === undefined ? null : creativeReadiness(readContentPlan(plan), intent);
        if (readiness?.state === 'UTILITY_INSUFFICIENT')
          return {
            ok: false as const,
            reason:
              'Creative readiness: NEEDS UTILITY — no canonical reader utility was retained for this Pinterest-oriented article. Run utility augmentation or revise the plan before approval.',
          };
        if (readiness?.state === 'PRESENTATION_UNSUPPORTED')
          return {
            ok: false as const,
            reason:
              'Creative readiness: reader utilities exist but none has a certified presentation path.',
          };
      }
      // Stale-QA invariant: the stored (and just-rerun) report must be bound to
      // the CURRENT revision. Even if the UI shows an older green result, the
      // server rejects approval when content moved underneath the report.
      const revisions = await db.articleRevision.findMany({
        where: { articleId },
        select: { version: true },
      });
      const latestVersion = revisions.length > 0 ? Math.max(...revisions.map((r) => r.version)) : 0;
      const after = await db.article.findUniqueOrThrow({
        where: { id: articleId },
        select: { qaRevisionVersion: true },
      });
      if (after.qaRevisionVersion == null || after.qaRevisionVersion !== latestVersion) {
        return {
          ok: false as const,
          reason: 'QA report is stale for the current revision — re-run QA and review again.',
        };
      }
      const unverified = article.sources.filter(
        (s) => s.claimType === 'SOURCE_REQUIRED_FACT' && s.status !== 'VERIFIED',
      );
      if (unverified.length > 0) {
        return {
          ok: false as const,
          reason: `${unverified.length} source-required claim(s) still unverified.`,
        };
      }
      const status = opts.publish ? 'PUBLISHED' : 'READY';
      const updated = await db.article.updateMany({
        where: {
          id: articleId,
          status: article.status,
          content: { equals: article.content === null ? Prisma.JsonNull : article.content },
        },
        data: {
          status,
          publishedAt: opts.publish ? (article.publishedAt ?? new Date()) : article.publishedAt,
        },
      });
      if (!updated.count)
        return { ok: false as const, reason: 'Article changed during approval; review again.' };
      await db.auditLog.create({
        data: {
          userId: opts.actorId,
          action: opts.publish ? 'article.publish' : 'article.approve',
          entityType: 'Article',
          entityId: articleId,
        },
      });
      return { ok: true as const };
    },
    { timeout: 30_000 },
  );
}

export async function archiveArticle(articleId: string): Promise<void> {
  await getDb().article.update({ where: { id: articleId }, data: { status: 'ARCHIVED' } });
}

export function articleSummary(
  a: Article,
  project: ProjectConfig = defaultProjectConfig,
): {
  slug: string;
  url: string;
} {
  const base = process.env['NEXT_PUBLIC_SITE_URL'] ?? `https://${project.domain}`;
  return { slug: a.slug, url: `${base.replace(/\/$/, '')}/article/${a.slug}` };
}

// ---------------------------------------------------------------------------
// Duplicate-safe article generation enqueue
// ---------------------------------------------------------------------------

const ACTIVE_JOB_STATUSES = ['PENDING', 'RUNNING'] as const;

export interface EnqueueArticleGenerationResult {
  job: { id: string; status: string; attempts: number };
  created: boolean;
}

/**
 * Enqueue GENERATE_ARTICLE for a topic with duplicate protection.
 *
 * Invariant: at most ONE active (PENDING/RUNNING) GENERATE_ARTICLE job per
 * topic. Enforced three ways:
 *  1. pg_advisory_xact_lock serializes concurrent enqueue attempts, so the
 *     findFirst-then-create sequence inside the transaction cannot interleave.
 *  2. The partial unique index generation_job_active_topic_unique backstops
 *     any code path that bypasses this function.
 *  3. The admin UI disables Generate while an active job exists.
 *
 * Failed jobs never block a deliberate retry: FAILED is not an active status,
 * so after terminal failure exactly one new job may be created.
 */
export async function enqueueArticleGeneration(
  topicId: string,
): Promise<EnqueueArticleGenerationResult> {
  const db = getDb();
  try {
    return await db.$transaction(async (tx) => {
      // Serialize on the topic: concurrent double-clicks queue up here.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`article:${topicId}`}))`;
      const existing = await tx.generationJob.findFirst({
        where: { type: 'GENERATE_ARTICLE', topicId, status: { in: [...ACTIVE_JOB_STATUSES] } },
        orderBy: { createdAt: 'desc' },
      });
      if (existing)
        return {
          job: { id: existing.id, status: existing.status, attempts: existing.attempts },
          created: false,
        };
      const job = await tx.generationJob.create({
        data: {
          type: 'GENERATE_ARTICLE',
          topicId,
          payload: { topicId },
          runAt: new Date(),
          maxAttempts: 3,
        },
      });
      return { job: { id: job.id, status: job.status, attempts: job.attempts }, created: true };
    });
  } catch (error) {
    // Unique-index backstop (e.g. a plain enqueue() raced us). Return the winner.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const winner = await db.generationJob.findFirst({
        where: { type: 'GENERATE_ARTICLE', topicId, status: { in: [...ACTIVE_JOB_STATUSES] } },
        orderBy: { createdAt: 'desc' },
      });
      if (winner)
        return {
          job: { id: winner.id, status: winner.status, attempts: winner.attempts },
          created: false,
        };
    }
    throw error;
  }
}

/** Reject source evidence and revoke readiness when that evidence is required. */
export async function rejectArticleSource(sourceId: string): Promise<void> {
  await getDb().$transaction(async (db) => {
    const source = await db.articleSource.update({
      where: { id: sourceId },
      data: { status: 'REJECTED' },
    });
    if (source.claimType === 'SOURCE_REQUIRED_FACT')
      await db.article.update({ where: { id: source.articleId }, data: { status: 'QA' } });
  });
}

function addPlanQa(qa: QaReport, issues: string[]) {
  if (!issues.length) return;
  qa.checks.push({
    id: 'content-plan',
    severity: 'critical',
    passed: false,
    message: issues.join('; '),
  });
  qa.passed = false;
  qa.criticalFailures++;
  qa.score = Math.min(qa.score, 90);
}
