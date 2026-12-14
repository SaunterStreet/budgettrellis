/** Small durable fence for fresh briefing. Provider I/O is always outside
 * transactions; a retained unknown call cannot be automatically spent again. */
import { randomUUID } from 'node:crypto';
import {
  ProviderAccountingError,
  StructuredOutputError,
  physicalAttemptAccountingKey,
  type GenerationMetadata,
  type ProviderAttemptReceipt,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from '@budgettrellis/ai';
import { getDb, Prisma } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';
import {
  ContentPlanError,
  GenerationContractError,
  generateBrief,
  planHash,
  type BriefOutput,
  type ReaderPromise,
} from '@budgettrellis/content-engine';
import {
  researchBriefIdentity,
  researchTopicIdentity,
  type ResearchTopicSnapshot,
} from './research-stage';

type BriefCall = {
  id: string;
  requestIdentity: string;
  status: 'IN_FLIGHT' | 'RETURNED' | 'FAILED';
  data?: unknown;
  meta?: GenerationMetadata;
  physicalAttempts?: ProviderAttemptReceipt[];
  failureKind?: 'STRUCTURED_JSON';
};
export type BriefGenerationCheckpoint = {
  version: 'brief-generation@1';
  requestId: string;
  topicIdentity: string;
  promiseId: string;
  lease: { id: string; state: 'ACTIVE' | 'RELEASED'; expiresAt: string };
  calls: BriefCall[];
  costIds?: string[];
  result?: { brief: BriefOutput; meta: GenerationMetadata };
  failure?: true;
  completed?: true;
};
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export async function generateDurableBrief(
  provider: TextGenerationProvider,
  topic: ResearchTopicSnapshot,
  promise: ReaderPromise,
  vars: Parameters<typeof generateBrief>[2],
): Promise<{ briefId: string }> {
  const db = getDb();
  const topicIdentity = planHash(researchTopicIdentity(topic));
  const stale = () => new ContentPlanError('STALE_STATE: Topic or brief changed during briefing.');
  const assertTopic = (current: ResearchTopicSnapshot) => {
    if (
      planHash(researchTopicIdentity(current)) !== topicIdentity ||
      (topic.updatedAt &&
        new Date(current.updatedAt!).getTime() !== new Date(topic.updatedAt).getTime())
    )
      throw stale();
  };
  let brief = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${topic.id} FOR UPDATE`;
    assertTopic(await tx.topic.findUniqueOrThrow({ where: { id: topic.id } }));
    return (
      (await tx.contentBrief.findUnique({ where: { topicId: topic.id } })) ??
      tx.contentBrief.create({
        data: {
          topicId: topic.id,
          angle: '',
          outline: [],
          keywords: [topic.primaryKeyword, ...topic.secondaryKeywords].filter(Boolean),
          wordTarget: 1200,
          status: 'BRIEFING',
          generationMeta: {},
        },
      })
    );
  });
  const initialMeta = object(brief.generationMeta);
  if (initialMeta.contentPlanCheckpoint)
    throw new ContentPlanError(
      'SEALED_PLAN: Fresh briefing cannot replace an existing sealed plan.',
    );
  let checkpoint = initialMeta.briefGeneration as BriefGenerationCheckpoint | undefined;
  if (
    checkpoint &&
    (checkpoint.version !== 'brief-generation@1' ||
      checkpoint.topicIdentity !== topicIdentity ||
      checkpoint.promiseId !== promise.id ||
      typeof checkpoint.requestId !== 'string' ||
      !checkpoint.lease ||
      !Number.isFinite(Date.parse(checkpoint.lease.expiresAt)) ||
      !Array.isArray(checkpoint.calls) ||
      checkpoint.calls.length > 3)
  )
    throw new ContentPlanError('Changed or malformed fresh briefing checkpoint.');
  if (checkpoint?.completed) return { briefId: brief.id };
  if (checkpoint?.calls.some((call) => call.status === 'IN_FLIGHT'))
    throw new ContentPlanError(
      'Previous brief provider outcome unresolved; refuse duplicate spend.',
    );
  if (checkpoint?.failure)
    throw new ContentPlanError(
      'Previous fresh brief failed its contract; retained output requires review.',
    );
  if (checkpoint?.lease.state === 'ACTIVE' && Date.parse(checkpoint.lease.expiresAt) > Date.now())
    throw new ContentPlanError(
      'Brief writer already active; refuse concurrent duplicate generation.',
    );
  const leaseId = randomUUID();
  const lease = (state: 'ACTIVE' | 'RELEASED') => ({
    id: leaseId,
    state,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  checkpoint ??= {
    version: 'brief-generation@1',
    requestId: randomUUID(),
    topicIdentity,
    promiseId: promise.id,
    calls: [],
    lease: lease('RELEASED'),
  };
  const costEntries = (call: BriefCall) => {
    const receipts = call.physicalAttempts ?? call.meta?.physicalAttempts;
    const logicalKey = `brief-practical:${topic.projectId}:${topic.id}:${checkpoint!.requestId}:${call.id}`;
    if (receipts) {
      if (
        !receipts.length ||
        receipts.length > 3 ||
        receipts.some(
          (r, i) =>
            r.accountingKey !== logicalKey ||
            r.attemptOrdinal !== i + 1 ||
            r.idempotencyKey !== physicalAttemptAccountingKey(logicalKey, i + 1),
        )
      )
        throw new ContentPlanError('Changed or cross-call briefing accounting receipt.');
      return receipts.map((r) => ({
        idempotencyKey: r.idempotencyKey,
        projectId: topic.projectId,
        provider: r.provider,
        model: r.model,
        operation: r.task.toLowerCase(),
        promptVersion: r.usage?.promptVersion ?? null,
        inputTokens: r.usage?.inputTokens ?? 0,
        outputTokens: r.usage?.outputTokens ?? 0,
        tokenUsageSource: r.usage?.tokenUsageSource ?? 'estimated',
        estimatedCostUsd: r.usage?.estimatedCostUsd ?? null,
        latencyMs: r.latencyMs ?? r.usage?.latencyMs ?? null,
        fallbackReason: r.fallbackReason ?? null,
        success: r.success,
      }));
    }
    return call.meta
      ? [
          {
            idempotencyKey: logicalKey,
            projectId: topic.projectId,
            provider: call.meta.provider,
            model: call.meta.model,
            operation: 'brief.generate',
            promptVersion: call.meta.promptVersion,
            inputTokens: call.meta.inputTokens ?? 0,
            outputTokens: call.meta.outputTokens ?? 0,
            tokenUsageSource: call.meta.tokenUsageSource ?? 'estimated',
            estimatedCostUsd: call.meta.estimatedCostUsd ?? null,
            latencyMs: call.meta.latencyMs ?? null,
            success: call.status === 'RETURNED',
          },
        ]
      : [];
  };
  const recordCalls = async (calls: BriefCall[]) => {
    const ids: string[] = [];
    for (const call of calls)
      for (const data of costEntries(call))
        ids.push(
          (
            await db.generationCost.upsert({
              where: { idempotencyKey: data.idempotencyKey },
              create: data,
              update: {},
            })
          ).id,
        );
    return [...new Set(ids)];
  };
  const persist = async (next: BriefGenerationCheckpoint, final = false) => {
    // Account independently of the content CAS, including operator edits after
    // a paid response. Existing physical keys are simply reused.
    next = { ...next, costIds: await recordCalls(next.calls) };
    const saved = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${topic.id} FOR UPDATE`;
      assertTopic(await tx.topic.findUniqueOrThrow({ where: { id: topic.id } }));
      await tx.$queryRaw`SELECT "id" FROM "ContentBrief" WHERE "id" = ${brief.id} FOR UPDATE`;
      const current = await tx.contentBrief.findUniqueOrThrow({ where: { id: brief.id } });
      if (
        researchBriefIdentity(current) !== researchBriefIdentity(brief) ||
        current.updatedAt.getTime() !== brief.updatedAt.getTime() ||
        object(current.generationMeta).contentPlanCheckpoint
      )
        throw stale();
      const result = final ? next.result! : undefined;
      const updated = await tx.contentBrief.updateMany({
        where: {
          id: brief.id,
          updatedAt: brief.updatedAt,
          generationMeta: { equals: brief.generationMeta ?? Prisma.JsonNull },
        },
        data: {
          ...(result
            ? {
                angle: result.brief.angle,
                outline: result.brief.outline,
                keywords: result.brief.keywords,
                wordTarget: result.brief.wordTarget,
                promptVersion: result.meta.promptVersion,
                status: 'PLANNED',
              }
            : {}),
          generationMeta: JSON.parse(
            JSON.stringify({
              ...object(brief.generationMeta),
              ...(result
                ? {
                    ...result.meta,
                    claims: result.brief.claims,
                    readerPromise: promise,
                    utilityPlan: result.brief.utilityPlan,
                    contentPackage: result.brief.contentPackage,
                    calculationRequests: result.brief.calculationRequests,
                  }
                : {}),
              briefGeneration: next,
            }),
          ),
        },
      });
      if (updated.count !== 1) throw stale();
      if (final)
        await tx.topic.updateMany({
          where: { id: topic.id, status: 'IDEA' },
          data: { status: 'PRIORITIZED' },
        });
      return tx.contentBrief.findUniqueOrThrow({ where: { id: brief.id } });
    });
    brief = saved;
    checkpoint = next;
  };
  await persist({ ...checkpoint, lease: lease('ACTIVE') });
  let ordinal = 0;
  const invoke = async <T>(
    req: TextGenerationRequest,
    run: (request: TextGenerationRequest) => Promise<TextGenerationResult<T>>,
  ) => {
    const id = `call-${++ordinal}`;
    const requestIdentity = planHash(req);
    const prior = checkpoint!.calls.find((c) => c.id === id);
    if (prior) {
      if (
        prior.requestIdentity === requestIdentity &&
        prior.status === 'FAILED' &&
        prior.failureKind === 'STRUCTURED_JSON' &&
        prior.meta &&
        typeof prior.data === 'string'
      )
        throw new StructuredOutputError(prior.meta.provider, {
          data: prior.data,
          meta: prior.meta,
        });
      if (prior.requestIdentity !== requestIdentity || prior.status !== 'RETURNED' || !prior.meta)
        throw new ContentPlanError('Retained brief call changed or cannot be replayed safely.');
      return { data: structuredClone(prior.data) as T, meta: prior.meta };
    }
    if (ordinal > 3) throw new ContentPlanError('Fresh brief provider call budget exceeded.');
    const call: BriefCall = { id, requestIdentity, status: 'IN_FLIGHT' };
    await persist({ ...checkpoint!, calls: [...checkpoint!.calls, call], lease: lease('ACTIVE') });
    const request = {
      ...req,
      accountingKey: `brief-practical:${topic.projectId}:${topic.id}:${checkpoint!.requestId}:${id}`,
    };
    let response: TextGenerationResult<T>;
    try {
      response = await run(request);
    } catch (error) {
      const fault = error as {
        metadata?: GenerationMetadata;
        physicalAttempts?: ProviderAttemptReceipt[];
      };
      const meta = error instanceof StructuredOutputError ? error.output.meta : fault.metadata;
      const known =
        !(error instanceof ProviderAccountingError) && Boolean(meta || fault.physicalAttempts);
      const failed = {
        ...call,
        status: known ? ('FAILED' as const) : ('IN_FLIGHT' as const),
        ...(meta ? { meta } : {}),
        ...(fault.physicalAttempts ? { physicalAttempts: fault.physicalAttempts } : {}),
        ...(error instanceof StructuredOutputError && known
          ? { failureKind: 'STRUCTURED_JSON' as const, data: error.output.data }
          : {}),
      };
      await persist({
        ...checkpoint!,
        calls: checkpoint!.calls.map((c) => (c.id === id ? failed : c)),
        lease: lease('ACTIVE'),
      });
      throw error;
    }
    await persist({
      ...checkpoint!,
      calls: checkpoint!.calls.map((c) =>
        c.id === id
          ? {
              ...call,
              status: 'RETURNED',
              data: response.data,
              meta: response.meta,
            }
          : c,
      ),
      lease: lease('ACTIVE'),
    });
    return response;
  };
  const durable: TextGenerationProvider = {
    name: provider.name,
    configured: provider.configured,
    generateStructured: (req) => invoke(req, (request) => provider.generateStructured(request)),
    generateText: (req) => invoke(req, (request) => provider.generateText(request)),
  };
  try {
    const result = await generateBrief(durable, project, vars);
    await persist({ ...checkpoint, result, lease: lease('RELEASED'), completed: true }, true);
    return { briefId: brief.id };
  } catch (error) {
    if (!checkpoint.calls.some((c) => c.status === 'IN_FLIGHT')) {
      try {
        await persist({
          ...checkpoint,
          ...(error instanceof GenerationContractError ||
          checkpoint.calls.at(-1)?.status === 'FAILED'
            ? { failure: true as const }
            : {}),
          lease: lease('RELEASED'),
        });
      } catch {
        /* Preserve the original error and operator-owned state. */
      }
    }
    throw error;
  }
}
