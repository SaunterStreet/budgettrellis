import { sourcePackageReadiness } from './source-package-readiness';
import { researchBriefIdentity } from './research-stage';
/** Persist bounded stage checkpoints before proceeding to another paid call. */
import { randomUUID } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';
import { project as contentBrand } from '@budgettrellis/config';
import {
  articlePlanIssues,
  assessPlanPromise,
  assertPromiseFulfilled,
  readReaderPromise,
  deriveReaderPromise,
  generateContentPlan,
  generatePracticalArticle,
  readPracticalCheckpoint,
  writeArticleFromPlan,
  readContentPlan,
  planHash,
  ContentPlanError,
  GenerationContractError,
  type NarrativeCheckpoint,
  type PracticalArticleCheckpoint,
  type PlanContext,
  type ContentPlan,
} from '@budgettrellis/content-engine';
import {
  physicalAttemptAccountingKey,
  type TextGenerationProvider,
  type GenerationMetadata,
} from '@budgettrellis/ai';
import {
  augmentUtility,
  augmentationSummary,
  contentIntent,
  creativeReadiness,
  retryBriefForUtility,
} from '@budgettrellis/content-engine';
import { compilePlanSelection } from '@budgettrellis/content-engine';
import { buildPlanningCatalog } from '@budgettrellis/content-engine';

type Checkpoint = {
  costIds: string[];
  plan: ContentPlan;
  meta: GenerationMetadata;
  written?: Awaited<ReturnType<typeof writeArticleFromPlan>>;
  narrative?: NarrativeCheckpoint;
  narrativeCostIds?: Record<string, string>;
  practical?: PracticalArticleCheckpoint;
  practicalCostIds?: Record<string, string>;
  writerLease?: { id: string; state: 'ACTIVE' | 'RELEASED'; expiresAt: string };
};
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export async function generatePlannedArticle(
  provider: TextGenerationProvider,
  context: Omit<PlanContext, 'articleId'>,
) {
  const db = getDb();
  let brief = await db.contentBrief.findUniqueOrThrow({ where: { id: context.briefId } });
  const currentBrief = {
    angle: brief.angle,
    outline: brief.outline,
    keywords: brief.keywords,
    wordTarget: brief.wordTarget,
    claims: object(brief.generationMeta).claims ?? [],
    ...(object(brief.generationMeta).contentPackage
      ? { contentPackage: object(brief.generationMeta).contentPackage }
      : {}),
    ...(object(brief.generationMeta).utilityPlan
      ? { utilityPlan: object(brief.generationMeta).utilityPlan }
      : {}),
    ...(object(brief.generationMeta).calculationRequests
      ? { calculationRequests: object(brief.generationMeta).calculationRequests }
      : {}),
  };
  if (planHash(currentBrief) !== planHash(context.brief))
    throw new ContentPlanError('Brief changed before planning');
  if (context.readerPromise) {
    readReaderPromise(context.readerPromise);
    const stored = object(brief.generationMeta).readerPromise;
    if (stored && planHash(readReaderPromise(stored)) !== planHash(context.readerPromise))
      throw new ContentPlanError('Original topic promise changed after briefing');
  }
  let checkpoint = object(brief.generationMeta).contentPlanCheckpoint as Checkpoint | undefined;
  if (checkpoint) {
    readContentPlan(checkpoint.plan);
    if (
      planHash(checkpoint.plan.readerPromise ?? null) !== planHash(context.readerPromise ?? null) ||
      checkpoint.plan.owner.briefIdentity !== planHash(context.brief) ||
      checkpoint.plan.topicTitle !== context.topicTitle ||
      checkpoint.plan.owner.briefId !== context.briefId ||
      checkpoint.plan.owner.topicId !== context.topicId ||
      checkpoint.plan.owner.projectId !== context.projectId
    )
      throw new ContentPlanError(
        'Brief changed after planning; create a fresh brief before another generation',
      );
  }
  const recordCost = async (meta: GenerationMetadata, operation: string) =>
    db.generationCost.create({
      data: {
        projectId: context.projectId,
        provider: meta.provider,
        model: meta.model,
        operation,
        promptVersion: meta.promptVersion,
        tokenUsageSource: meta.tokenUsageSource ?? 'estimated',
        latencyMs: meta.latencyMs ?? null,
        success: !operation.endsWith('.failed'),
        inputTokens: meta.inputTokens ?? 0,
        outputTokens: meta.outputTokens ?? 0,
        estimatedCostUsd: meta.estimatedCostUsd ?? null,
      },
    });
  if (!checkpoint) {
    let generated;
    try {
      generated = await generateContentPlan(provider, { ...context, articleId: randomUUID() });
    } catch (error) {
      if (error instanceof ContentPlanError || error instanceof GenerationContractError)
        error.evidence = {
          briefId: context.briefId,
          topicId: context.topicId,
          topicTitle: context.topicTitle,
          brief: context.brief,
        };
      if (error instanceof GenerationContractError)
        await recordCost(error.output.meta, 'content-plan.failed');
      throw error;
    }
    const cost = await recordCost(generated.meta, 'content-plan.generate');
    const briefCosts = object(object(brief.generationMeta).briefGeneration).costIds;
    checkpoint = {
      costIds: [
        ...(Array.isArray(briefCosts)
          ? briefCosts.filter((id): id is string => typeof id === 'string')
          : []),
        cost.id,
      ],
      plan: generated.plan,
      meta: generated.meta,
    };
    if (context.readerPromise) {
      const before = assessPlanPromise(checkpoint.plan);
      const structureBefore = sourcePackageReadiness(checkpoint.plan);
      if (
        context.brief.contentPackage?.articleWriting !== 'WHOLE_ARTICLE' &&
        (before.state !== 'FULFILLED' || structureBefore.state === 'STRUCTURE_LIMIT') &&
        context.readerPromise.kind !== 'ARTIFACT_OPTIONAL' &&
        !(
          context.brief.contentPackage?.version === 'content-package@2' &&
          structureBefore.state === 'STRUCTURE_LIMIT' &&
          structureBefore.blockerKind === 'CAPACITY_OR_TOPOLOGY'
        )
      ) {
        const originalPlan = checkpoint.plan;
        const originalBrief = context.brief;
        const topic = context.readerPromise.topicSnapshot;
        const retry = await retryBriefForUtility({
          provider,
          project: contentBrand,
          vars: {
            topicTitle: topic.title,
            primaryKeyword: topic.primaryKeyword,
            secondaryKeywords: topic.secondaryKeywords,
            notes: topic.notes,
            searchIntent: topic.searchIntent,
            pinterestIntent: topic.pinterestIntent,
            readerPromise: context.readerPromise,
            requireContentPackage: !!context.brief.contentPackage,
            authoringVersion: context.brief.contentPackage?.authoringVersion,
            categoryName: 'Budgeting',
            internalLinks: context.internalLinks,
          },
          originalBrief: context.brief as never,
          readiness: {
            ...creativeReadiness(checkpoint.plan, 'PINTEREST_ORIENTED'),
            reasons: [
              ...creativeReadiness(checkpoint.plan, 'PINTEREST_ORIENTED').reasons,
              ...structureBefore.reasons,
              ...buildPlanningCatalog(
                { ...context, articleId: checkpoint.plan.owner.articleId },
                context.brief.contentPackage ? 7 : 5,
              ).excluded.map((x) => x.reason),
            ],
          },
          temperature: 0.3,
        });
        if (retry.meta) {
          const cost = await recordCost(retry.meta, 'brief.promise-retry');
          checkpoint.costIds.push(cost.id);
        }
        let accepted = false;
        let after = before;
        if (retry.retried && retry.brief) {
          try {
            const candidateContext = {
              ...context,
              articleId: originalPlan.owner.articleId,
              brief: retry.brief as PlanContext['brief'],
            };
            const catalog = buildPlanningCatalog(
              candidateContext,
              candidateContext.brief.contentPackage ? 7 : 5,
            );
            const candidate = compilePlanSelection(
              { objectIds: catalog.entries.map((e) => e.id) },
              candidateContext,
              { catalogSemantics: candidateContext.brief.contentPackage ? 7 : 5 },
            );
            after = assessPlanPromise(candidate);
            if (
              after.state === 'FULFILLED' &&
              sourcePackageReadiness(candidate).state !== 'STRUCTURE_LIMIT'
            ) {
              checkpoint.plan = candidate;
              context = { ...context, brief: candidateContext.brief };
              accepted = true;
            }
          } catch {
            // A source/provenance/schema failure never becomes a peripheral success.
          }
        }
        checkpoint.meta = {
          ...checkpoint.meta,
          readerPromiseRecovery: {
            used: true,
            accepted,
            before,
            after,
            reason: retry.reason,
            retryFailure: retry.failureType ?? null,
            retryProviderStatus: retry.providerStatus ?? null,
            previousPlan: originalPlan,
            previousBrief: originalBrief,
          },
        } as typeof checkpoint.meta;
      }
    } else {
      // Bounded utility augmentation (upstream reliability pass): if the
      // Pinterest-oriented plan retained no canonical reader utility, attempt
      // exactly ONE recovery — deterministic structure extraction from the
      // brief's own outline text first (no provider call); only on failure, one
      // AI proposal call whose output must be reconstructable from the brief
      // outline verbatim. The augmented objects are re-sealed through the
      // certified planner (never hand-inserted), and the augmentation record
      // travels in the checkpoint for observability.
      {
        const planContext = { ...context, articleId: checkpoint.plan.owner.articleId };
        const intent = contentIntent(
          (object(brief.generationMeta).pinterestIntent as string | undefined) ?? '',
        );
        const readiness = creativeReadiness(checkpoint.plan, intent);
        if (readiness.state === 'UTILITY_INSUFFICIENT') {
          const outlineBlocks = (context.brief.outline as { points?: string[] }[]).flatMap(
            (section) =>
              (section.points ?? []).map((point) => ({ type: 'paragraph', text: point })),
          );
          const augmentation = await augmentUtility({
            plan: checkpoint.plan,
            intent,
            readiness,
            articleBlocks: outlineBlocks as never,
            provider,
          });
          if (augmentation.objects.length) {
            // Augmented objects re-enter through the BRIEF OUTLINE as points,
            // then the certified catalog-v2 planner re-seals the plan — never
            // hand-inserted objects, never an unsealed mutation.
            const augmentedOutline = (
              context.brief.outline as {
                heading: string;
                points: string[];
                blockTypes?: string[];
              }[]
            ).map((x) => ({ ...x }));
            for (const o of augmentation.objects) {
              const b = o.block as { type?: string; items?: string[]; columns?: string[] };
              if (b.type === 'list' && Array.isArray(b.items))
                augmentedOutline.push({ heading: o.name, points: b.items });
              else if (b.type === 'table' && Array.isArray(b.columns) && b.columns.length > 1)
                augmentedOutline.push({
                  heading: o.name,
                  points: [
                    'Provide a table template with columns for ' +
                      b.columns.slice(1).join(', ').toLowerCase() +
                      '.',
                  ],
                });
            }
            try {
              const augmentedContext = {
                ...planContext,
                brief: { ...context.brief, outline: augmentedOutline },
              } as Parameters<typeof compilePlanSelection>[1];
              checkpoint = {
                ...checkpoint,
                plan: compilePlanSelection(
                  {
                    objectIds: buildPlanningCatalog(augmentedContext, 2).entries.map((e) => e.id),
                  },
                  augmentedContext,
                  { catalogSemantics: 2 },
                ),
                meta: {
                  ...checkpoint.meta,
                  utilityAugmentation: augmentationSummary(augmentation),
                } as never,
              };
            } catch {
              // Sealing the augmented plan failed: keep the original sealed
              // plan; the readiness gate will surface NEEDS UTILITY honestly.
            }
          } else {
            // The complete normal path honestly returned insufficient: ONE
            // exceptional, semantically targeted brief retry. The replacement
            // brief is a NEW candidate through the normal pipeline (schema ->
            // catalog -> sealed plan -> readiness), never a patch or merge.
            // Transient provider failures do NOT fire this (existing provider
            // semantics); only this exact state does.
            const retry = await retryBriefForUtility({
              provider,
              project: contentBrand,
              vars: {
                topicTitle: context.topicTitle,
                categoryName: 'Budgeting',
                primaryKeyword: '',
                secondaryKeywords: [],
                searchIntent: '',
                pinterestIntent: 'save-worthy practical reference',
                internalLinks: [],
              },
              originalBrief: {
                angle: context.brief.angle,
                outline: context.brief.outline as { heading: string; points: string[] }[],
                keywords: context.brief.keywords,
                wordTarget: context.brief.wordTarget,
              } as never,
              readiness,
              temperature: 0.3,
            });
            const readinessAfterRetry = retry.brief
              ? creativeReadiness(
                  compilePlanSelection(
                    {
                      objectIds: buildPlanningCatalog(
                        {
                          ...planContext,
                          brief: {
                            ...context.brief,
                            outline: retry.brief.outline,
                          },
                        } as never,
                        2,
                      ).entries.map((e) => e.id),
                    },
                    {
                      ...planContext,
                      brief: { ...context.brief, outline: retry.brief.outline },
                    } as Parameters<typeof compilePlanSelection>[1],
                    { catalogSemantics: 2 },
                  ),
                  intent,
                )
              : readiness;
            if (retry.retried && retry.brief && readinessAfterRetry.state === 'READY') {
              try {
                checkpoint = {
                  ...checkpoint,
                  plan: compilePlanSelection(
                    {
                      objectIds: buildPlanningCatalog(
                        {
                          ...planContext,
                          brief: {
                            ...context.brief,
                            angle: retry.brief.angle,
                            outline: retry.brief.outline,
                            keywords: retry.brief.keywords ?? context.brief.keywords,
                            wordTarget: retry.brief.wordTarget ?? context.brief.wordTarget,
                          },
                        } as never,
                        2,
                      ).entries.map((e) => e.id),
                    },
                    {
                      ...planContext,
                      brief: {
                        ...context.brief,
                        angle: retry.brief.angle,
                        outline: retry.brief.outline,
                        keywords: retry.brief.keywords ?? context.brief.keywords,
                        wordTarget: retry.brief.wordTarget ?? context.brief.wordTarget,
                      },
                    } as Parameters<typeof compilePlanSelection>[1],
                    { catalogSemantics: 2 },
                  ),
                  meta: {
                    ...checkpoint.meta,
                    utilityAugmentation: augmentationSummary(augmentation),
                    utilityRetry: {
                      used: true,
                      accepted: true,
                      reason: retry.reason.slice(0, 200),
                      readinessBefore: readiness.state,
                      readinessAfter: readinessAfterRetry.state,
                      provider: retry.meta?.provider ?? null,
                      model: retry.meta?.model ?? null,
                      inputTokens: retry.meta?.inputTokens ?? 0,
                      outputTokens: retry.meta?.outputTokens ?? 0,
                    },
                  } as never,
                };
              } catch {
                // Retry plan failed to seal: keep the original sealed plan; the
                // readiness gate surfaces NEEDS UTILITY AFTER RETRY honestly.
                checkpoint = {
                  ...checkpoint,
                  meta: {
                    ...checkpoint.meta,
                    utilityRetry: {
                      used: true,
                      accepted: false,
                      reason: 'Retry plan failed to seal; no second attempt.',
                      readinessBefore: readiness.state,
                      readinessAfter: readiness.state,
                      provider: retry.meta?.provider ?? null,
                      model: retry.meta?.model ?? null,
                      inputTokens: retry.meta?.inputTokens ?? 0,
                      outputTokens: retry.meta?.outputTokens ?? 0,
                    },
                  } as never,
                };
              }
            } else {
              checkpoint = {
                ...checkpoint,
                meta: {
                  ...checkpoint.meta,
                  utilityAugmentation: augmentationSummary(augmentation),
                  utilityRetry: {
                    used: true,
                    accepted: false,
                    reason: retry.reason.slice(0, 200),
                    readinessBefore: readiness.state,
                    readinessAfter: readinessAfterRetry.state,
                    provider: retry.meta?.provider ?? null,
                    model: retry.meta?.model ?? null,
                    inputTokens: retry.meta?.inputTokens ?? 0,
                    outputTokens: retry.meta?.outputTokens ?? 0,
                  },
                } as never,
              };
            }
          }
        }
      }
    }
    // Compare-and-swap prevents a stale provider response overwriting a changed brief/checkpoint.
    checkpoint.meta = {
      ...checkpoint.meta,
      sourcePackageReadiness: sourcePackageReadiness(checkpoint.plan),
    } as typeof checkpoint.meta;
    const saved = await db.contentBrief.updateMany({
      where: {
        id: brief.id,
        updatedAt: brief.updatedAt,
        generationMeta: { equals: brief.generationMeta ?? Prisma.JsonNull },
      },
      data: {
        ...(context.readerPromise
          ? {
              angle: checkpoint.plan.briefSnapshot.angle,
              outline: JSON.parse(JSON.stringify(checkpoint.plan.briefSnapshot.outline)),
              keywords: checkpoint.plan.briefSnapshot.keywords,
              wordTarget: checkpoint.plan.wordTarget,
              status:
                assessPlanPromise(checkpoint.plan).state === 'FULFILLED' &&
                (Boolean(checkpoint.plan.briefSnapshot.contentPackage?.authoringVersion) ||
                  sourcePackageReadiness(checkpoint.plan).state !== 'STRUCTURE_LIMIT')
                  ? 'READY'
                  : 'UTILITY_INSUFFICIENT',
            }
          : {}),
        generationMeta: JSON.parse(
          JSON.stringify({
            ...object(brief.generationMeta),
            ...(context.readerPromise
              ? {
                  readerPromise: context.readerPromise,
                  utilityPlan: checkpoint.plan.briefSnapshot.utilityPlan,
                  contentPackage: checkpoint.plan.briefSnapshot.contentPackage,
                  claims: checkpoint.plan.briefSnapshot.claims,
                  calculationRequests: checkpoint.plan.briefSnapshot.calculationRequests,
                }
              : {}),
            contentPlanCheckpoint: checkpoint,
          }),
        ),
      },
    });
    if (!saved.count)
      throw new ContentPlanError('Brief changed during planning; paid output was not overwritten');
    brief = await db.contentBrief.findUniqueOrThrow({ where: { id: brief.id } });
  }
  assertPromiseFulfilled(checkpoint.plan);
  const practicalWriter =
    checkpoint.plan.briefSnapshot.contentPackage?.articleWriting === 'WHOLE_ARTICLE';
  const briefFence = () =>
    practicalWriter
      ? {
          id: brief.id,
          updatedAt: brief.updatedAt,
          identity: researchBriefIdentity(brief),
        }
      : undefined;
  if (checkpoint.written) {
    const issues = articlePlanIssues({
      id: checkpoint.plan.owner.articleId,
      content: { blocks: checkpoint.written.article.blocks, contentPlan: checkpoint.plan },
    });
    if (issues.length) throw new ContentPlanError(issues.join('; '));
    return {
      ...checkpoint.written,
      plan: checkpoint.plan,
      costIds: checkpoint.costIds,
      stages: { plan: checkpoint.meta, writer: checkpoint.written.meta },
      briefFence: briefFence(),
    };
  }
  const sourceRepresentation = sourcePackageReadiness(checkpoint.plan);
  const skeletonWriter = Boolean(checkpoint.plan.briefSnapshot.contentPackage?.authoringVersion);
  const durableWriter = skeletonWriter || practicalWriter;
  if (practicalWriter && checkpoint.practical)
    readPracticalCheckpoint(checkpoint.practical, checkpoint.plan);
  if (sourceRepresentation.state === 'STRUCTURE_LIMIT' && !skeletonWriter) {
    const error = new ContentPlanError(
      'PRESENTATION_STRUCTURE_LIMIT: ' + sourceRepresentation.reasons.join(' '),
    );
    error.evidence = {
      planId: checkpoint.plan.id,
      stage: 'PLANNING_PRESENTATION',
      sourceRepresentation,
    };
    throw error;
  }
  const leaseId = randomUUID();
  const writerLease = (state: 'ACTIVE' | 'RELEASED') => ({
    id: leaseId,
    state,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  const narrativeCostData = (
    call: { id: string; meta?: GenerationMetadata; status: string },
    stale = false,
  ) => {
    const meta = call.meta!;
    return {
      idempotencyKey: `article-narrative:${checkpoint!.plan.id}:${call.id}`,
      projectId: context.projectId,
      provider: meta.provider,
      model: meta.model,
      operation: stale
        ? 'article.from-plan.narrative.stale'
        : call.status === 'FAILED'
          ? 'article.from-plan.narrative.failed'
          : 'article.from-plan.narrative',
      promptVersion: meta.promptVersion,
      tokenUsageSource: meta.tokenUsageSource ?? 'estimated',
      latencyMs: meta.latencyMs ?? null,
      success: !stale && call.status !== 'FAILED',
      inputTokens: meta.inputTokens ?? 0,
      outputTokens: meta.outputTokens ?? 0,
      estimatedCostUsd: meta.estimatedCostUsd ?? null,
    };
  };
  const practicalCostEntries = (
    call: PracticalArticleCheckpoint['calls'][number],
    stale = false,
  ) => {
    const receipts = call.physicalAttempts ?? call.meta?.physicalAttempts;
    const key = `article-practical:${context.projectId}:${context.topicId}:${checkpoint!.plan.id}:${call.id}`;
    if (!receipts)
      return call.meta
        ? [
            {
              key: call.id,
              data: {
                ...narrativeCostData(call, stale),
                idempotencyKey: key,
                operation: stale
                  ? 'article.from-plan.practical.stale'
                  : call.status === 'FAILED'
                    ? 'article.from-plan.practical.failed'
                    : 'article.from-plan.practical',
              },
            },
          ]
        : [];
    if (
      !receipts.length ||
      receipts.length > 3 ||
      receipts.some(
        (r, i) =>
          r.accountingKey !== key ||
          r.attemptOrdinal !== i + 1 ||
          r.idempotencyKey !== physicalAttemptAccountingKey(key, i + 1),
      )
    )
      throw new ContentPlanError('Changed or cross-call practical writer accounting receipt.');
    return receipts.map((r) => ({
      key: `${call.id}:attempt:${r.attemptOrdinal}`,
      data: {
        idempotencyKey: r.idempotencyKey,
        projectId: context.projectId,
        provider: r.provider,
        model: r.model,
        operation: r.task.toLowerCase(),
        promptVersion: r.usage?.promptVersion ?? null,
        inputTokens: r.usage?.inputTokens ?? 0,
        outputTokens: r.usage?.outputTokens ?? 0,
        tokenUsageSource: r.usage?.tokenUsageSource ?? 'estimated',
        estimatedCostUsd: r.usage?.estimatedCostUsd ?? null,
        latencyMs: r.latencyMs ?? r.usage?.latencyMs ?? null,
        success: r.success,
        fallbackReason: r.fallbackReason ?? null,
      },
    }));
  };
  const persistWriterCheckpoint = async (next: Checkpoint) => {
    // A short transaction commits provider accounting with the CAS state.
    // No provider I/O occurs inside it. A stale response records neither a
    // new checkpoint nor duplicate cost rows against the changed brief.
    const persisted = await db
      .$transaction(async (tx) => {
        if (practicalWriter) {
          await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${context.topicId} FOR UPDATE`;
          const topic = await tx.topic.findUniqueOrThrow({ where: { id: context.topicId } });
          const promise = deriveReaderPromise(
            {
              title: topic.title,
              primaryKeyword: topic.primaryKeyword,
              secondaryKeywords: topic.secondaryKeywords,
              notes: topic.notes ?? '',
              searchIntent: topic.searchIntent,
              pinterestIntent: topic.pinterestIntent,
            },
            context.readerPromise!.origin,
            context.readerPromise!.version,
          );
          await tx.$queryRaw`SELECT "id" FROM "ContentBrief" WHERE "id" = ${brief.id} FOR UPDATE`;
          const current = await tx.contentBrief.findUniqueOrThrow({ where: { id: brief.id } });
          if (
            topic.projectId !== context.projectId ||
            promise.id !== context.readerPromise?.id ||
            researchBriefIdentity(current) !== researchBriefIdentity(brief)
          )
            throw new ContentPlanError(
              'STALE_STATE: Topic or brief changed during whole-article generation.',
            );
        }
        const costIds = { ...(next.narrativeCostIds ?? {}) };
        const practicalCostIds = { ...(next.practicalCostIds ?? {}) };
        const allCostIds = [...next.costIds];
        for (const call of next.narrative?.calls ?? []) {
          if (!call.meta || costIds[call.id]) continue;
          const data = narrativeCostData(call);
          const cost = await tx.generationCost.upsert({
            where: { idempotencyKey: data.idempotencyKey },
            create: data,
            update: {},
          });
          costIds[call.id] = cost.id;
          allCostIds.push(cost.id);
        }
        for (const call of next.practical?.calls ?? [])
          for (const entry of practicalCostEntries(call)) {
            if (practicalCostIds[entry.key]) continue;
            const cost = await tx.generationCost.upsert({
              where: { idempotencyKey: entry.data.idempotencyKey },
              create: entry.data,
              update: {},
            });
            practicalCostIds[entry.key] = cost.id;
            if (!allCostIds.includes(cost.id)) allCostIds.push(cost.id);
          }
        const value = { ...next, narrativeCostIds: costIds, practicalCostIds, costIds: allCostIds };
        const saved = await tx.contentBrief.updateMany({
          where: {
            id: brief.id,
            updatedAt: brief.updatedAt,
            generationMeta: { equals: brief.generationMeta ?? Prisma.JsonNull },
          },
          data: {
            generationMeta: JSON.parse(
              JSON.stringify({
                ...object(brief.generationMeta),
                contentPlanCheckpoint: value,
              }),
            ),
          },
        });
        if (!saved.count)
          throw new ContentPlanError(
            'STALE_STATE: Brief or writer lease changed during narrative generation.',
          );
        return {
          value,
          brief: await tx.contentBrief.findUniqueOrThrow({ where: { id: brief.id } }),
        };
      })
      .catch(async (error) => {
        // The response was paid for even if its article is stale. Preserve that
        // accounting under a stable call key, without attaching it to the edited
        // brief. Unknown transaction outcomes are not retried here.
        if (error instanceof ContentPlanError && error.message.includes('STALE_STATE')) {
          for (const call of next.narrative?.calls ?? []) {
            if (!call.meta || next.narrativeCostIds?.[call.id]) continue;
            const data = narrativeCostData(call, true);
            await db.generationCost.upsert({
              where: { idempotencyKey: data.idempotencyKey },
              create: data,
              update: {},
            });
          }
          for (const call of next.practical?.calls ?? [])
            for (const entry of practicalCostEntries(call, true)) {
              await db.generationCost.upsert({
                where: { idempotencyKey: entry.data.idempotencyKey },
                create: entry.data,
                update: {},
              });
            }
        }
        throw error;
      });
    checkpoint = persisted.value;
    brief = persisted.brief;
  };
  if (durableWriter) {
    if (
      checkpoint.writerLease?.state === 'ACTIVE' &&
      !(Date.parse(checkpoint.writerLease.expiresAt) <= Date.now())
    )
      throw new ContentPlanError('Writer already active; refuse concurrent duplicate generation.');
    if (checkpoint.narrative?.calls.some((c) => c.status === 'IN_FLIGHT'))
      throw new ContentPlanError('Previous provider outcome unresolved; refuse duplicate spend.');
    if (checkpoint.practical?.calls.some((c) => c.status === 'IN_FLIGHT'))
      throw new ContentPlanError(
        'Previous practical provider outcome unresolved; refuse duplicate spend.',
      );
    await persistWriterCheckpoint({ ...checkpoint, writerLease: writerLease('ACTIVE') });
  }
  let written;
  try {
    written = practicalWriter
      ? await generatePracticalArticle(provider, checkpoint.plan, {
          checkpoint: checkpoint.practical,
          accountingKeyPrefix: `article-practical:${context.projectId}:${context.topicId}`,
          onCheckpoint: async (practical) => {
            if (
              checkpoint!.writerLease?.id !== leaseId ||
              checkpoint!.writerLease.state !== 'ACTIVE'
            )
              throw new ContentPlanError('STALE_STATE: Practical writer lease lost.');
            await persistWriterCheckpoint({
              ...checkpoint!,
              practical,
              writerLease: writerLease('ACTIVE'),
            });
          },
        })
      : await writeArticleFromPlan(
          provider,
          checkpoint.plan,
          skeletonWriter
            ? {
                checkpoint: checkpoint.narrative,
                onCheckpoint: async (narrative: NarrativeCheckpoint) => {
                  if (
                    checkpoint!.writerLease?.id !== leaseId ||
                    checkpoint!.writerLease.state !== 'ACTIVE'
                  )
                    throw new ContentPlanError('STALE_STATE: Narrative writer lease lost.');
                  await persistWriterCheckpoint({
                    ...checkpoint!,
                    narrative,
                    writerLease: writerLease('ACTIVE'),
                  });
                },
              }
            : {},
        );
  } catch (error) {
    if (error instanceof GenerationContractError) {
      error.evidence = {
        briefId: context.briefId,
        planId: checkpoint.plan.id,
        plan: checkpoint.plan,
      };
      if (!durableWriter) await recordCost(error.output.meta, 'article.from-plan.failed');
    }
    if (
      durableWriter &&
      checkpoint.writerLease?.id === leaseId &&
      !checkpoint.narrative?.calls.some((c) => c.status === 'IN_FLIGHT') &&
      !checkpoint.practical?.calls.some((c) => c.status === 'IN_FLIGHT')
    ) {
      try {
        await persistWriterCheckpoint({
          ...checkpoint,
          writerLease: writerLease('RELEASED'),
        });
      } catch {
        /* Preserve the original error; a stale brief is never overwritten. */
      }
    }
    throw error;
  }
  if (durableWriter) {
    await persistWriterCheckpoint({
      ...checkpoint,
      written,
      writerLease: writerLease('RELEASED'),
    });
    return {
      ...written,
      plan: checkpoint.plan,
      costIds: checkpoint.costIds,
      stages: { plan: checkpoint.meta, writer: written.meta },
      briefFence: briefFence(),
    };
  }
  const firstRetryMeta =
    written.packageRetry && 'firstMeta' in written.packageRetry
      ? written.packageRetry.firstMeta
      : undefined;
  const retryCost = firstRetryMeta
    ? await recordCost(firstRetryMeta, 'article.from-plan.package-replaced')
    : null;
  const cost = await recordCost(written.meta, 'article.from-plan');
  const costIds = [...checkpoint.costIds, ...(retryCost ? [retryCost.id] : []), cost.id];
  const saved = await db.contentBrief.updateMany({
    where: {
      id: brief.id,
      updatedAt: brief.updatedAt,
      generationMeta: { equals: brief.generationMeta ?? Prisma.JsonNull },
    },
    data: {
      generationMeta: JSON.parse(
        JSON.stringify({
          ...object(brief.generationMeta),
          contentPlanCheckpoint: { ...checkpoint, costIds, written },
        }),
      ),
    },
  });
  if (!saved.count)
    throw new ContentPlanError(
      'Brief changed during writing; output must be reviewed without regenerating',
    );
  return {
    ...written,
    plan: checkpoint.plan,
    costIds,
    briefFence: undefined,
    stages: {
      plan: checkpoint.meta,
      writer: written.meta,
      ...(written.packageRetry?.used ? { writerPackageRetry: written.packageRetry } : {}),
    },
  };
}
