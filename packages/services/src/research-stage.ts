/** Durable acquisition and paid evidence review. All network/provider I/O is
 * outside the short topic/brief compare-and-swap transactions. */
import { randomUUID } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';
import { physicalAttemptAccountingKey, type TextGenerationProvider } from '@budgettrellis/ai';
import {
  buildEvidencePacket,
  ContentPlanError,
  generateEvidenceLedger,
  planHash,
  readReaderPromise,
  topicPromiseInputSchema,
  verifyEvidencePacket,
  type EvidenceAuthoringCheckpoint,
  type EvidenceCall,
  type EvidencePacket,
  type FactLedger,
  type ReaderPromise,
} from '@budgettrellis/content-engine';
import {
  MemoryResearchCache,
  researchTopicEvidence,
  type ResearchAcquisition,
  type ResearchInput,
} from './research';

export interface ResearchTopicSnapshot {
  id: string;
  projectId: string;
  title: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: string | null;
  pinterestIntent: string | null;
  notes: string | null;
  updatedAt?: Date | string;
}
export interface ResearchStageCheckpoint {
  version: 'research-stage@1';
  id: string;
  topicInputHash: string;
  topicIdentityHash: string;
  promiseId: string;
  status: 'ACQUIRING' | 'ACQUIRED' | 'AUTHORING' | 'COMPLETE' | 'UNAVAILABLE' | 'NOT_NEEDED';
  acquisition?: ResearchAcquisition;
  evidencePacket?: EvidencePacket;
  authoring?: EvidenceAuthoringCheckpoint;
  costIds: Record<string, string>;
  lease: { id: string; state: 'ACTIVE' | 'RELEASED'; expiresAt: string };
}
export interface ResearchBriefFence {
  id: string;
  updatedAt: Date;
  identity: string;
}
/** Fence the entire brief the caller observed after research. Final brief
 * authoring must compare this before replacing any operator-owned fields. */
export function researchBriefIdentity(brief: {
  angle: string;
  outline: unknown;
  keywords: string[];
  wordTarget: number;
  status: string;
  promptVersion: string | null;
  generationMeta: unknown;
}) {
  return planHash({
    angle: brief.angle,
    outline: brief.outline,
    keywords: brief.keywords,
    wordTarget: brief.wordTarget,
    status: brief.status,
    promptVersion: brief.promptVersion,
    generationMeta: brief.generationMeta,
  });
}
export class ResearchStageError extends ContentPlanError {
  constructor(
    readonly code:
      | 'STALE_STATE'
      | 'ACTIVE_WRITER'
      | 'UNRESOLVED_CALL'
      | 'SEALED_PLAN'
      | 'UNAVAILABLE'
      | 'NOT_NEEDED'
      | 'INVALID_CHECKPOINT',
    message: string,
    readonly researchCheckpoint?: ResearchStageCheckpoint,
  ) {
    super(`${code}: ${message}`);
  }
}
const object = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
const publicCache = new MemoryResearchCache();
const LEASE_MS = 10 * 60_000;

/** Exact topic input, including identities; no title-specific interpretation. */
export function researchTopicIdentity(topic: ResearchTopicSnapshot) {
  return {
    id: topic.id,
    projectId: topic.projectId,
    title: topic.title,
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: [...topic.secondaryKeywords],
    searchIntent: topic.searchIntent,
    pinterestIntent: topic.pinterestIntent,
    notes: topic.notes,
  };
}

export async function prepareResearchForTopic(
  provider: TextGenerationProvider,
  topicSnapshot: ResearchTopicSnapshot,
  rawPromise: ReaderPromise,
  options: {
    now?: () => number;
    acquire?: (input: ResearchInput) => Promise<ResearchAcquisition>;
  } = {},
): Promise<{
  evidencePacket: EvidencePacket;
  factLedger: FactLedger;
  researchCheckpoint: ResearchStageCheckpoint;
  briefFence: ResearchBriefFence;
}> {
  const now = options.now ?? Date.now;
  const promise = readReaderPromise(rawPromise);
  const topic = researchTopicIdentity(topicSnapshot);
  const promisedInput = topicPromiseInputSchema.parse({
    title: topic.title,
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: topic.secondaryKeywords,
    notes: topic.notes ?? '',
    searchIntent: topic.searchIntent ?? '',
    pinterestIntent: topic.pinterestIntent ?? '',
  });
  if (promise.origin !== 'TOPIC' || planHash(promise.topicSnapshot) !== planHash(promisedInput))
    throw new ResearchStageError(
      'STALE_STATE',
      'Reader promise does not match the exact topic input.',
    );
  const owner = { promiseId: promise.id, topicInputHash: promise.inputHash };
  const topicIdentityHash = planHash(topic);
  const stageId = planHash({ version: 'research-stage@1', ...owner, topicIdentityHash });
  const accountingKeyPrefix = `research-evidence:${topic.projectId}:${topic.id}`;
  const physicalReceipts = (call: EvidenceCall, packetId: string) => {
    const receipts = call.physicalAttempts ?? call.meta?.physicalAttempts;
    if (!receipts) return undefined;
    const accountingKey = `${accountingKeyPrefix}:${packetId}:${call.id}`;
    if (
      !receipts.length ||
      receipts.length > 3 ||
      receipts.some(
        (receipt, index) =>
          receipt.accountingKey !== accountingKey ||
          receipt.attemptOrdinal !== index + 1 ||
          receipt.idempotencyKey !== physicalAttemptAccountingKey(accountingKey, index + 1),
      )
    )
      throw new ResearchStageError(
        'INVALID_CHECKPOINT',
        'Changed or cross-call physical accounting receipt.',
      );
    return receipts;
  };
  const db = getDb();
  const stale = () =>
    new ResearchStageError('STALE_STATE', 'Topic, brief, or research lease changed.');
  const assertTopic = (current: ResearchTopicSnapshot | null) => {
    if (
      !current ||
      planHash(researchTopicIdentity(current)) !== topicIdentityHash ||
      (topicSnapshot.updatedAt &&
        new Date(current.updatedAt!).getTime() !== new Date(topicSnapshot.updatedAt).getTime())
    )
      throw stale();
  };
  assertTopic(await db.topic.findUnique({ where: { id: topic.id } }));
  let brief = await db.$transaction(async (tx) => {
    // Serialize creation with normal topic edits. Neither acquisition nor a
    // paid call starts until this exact input has been checked under the lock.
    await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${topic.id} FOR UPDATE`;
    assertTopic(await tx.topic.findUnique({ where: { id: topic.id } }));
    return (
      (await tx.contentBrief.findUnique({ where: { topicId: topic.id } })) ??
      (await tx.contentBrief.create({
        data: {
          topicId: topic.id,
          angle: '',
          outline: [],
          keywords: [topic.primaryKeyword, ...topic.secondaryKeywords].filter(Boolean),
          wordTarget: 1200,
          status: 'RESEARCHING',
          generationMeta: {},
        },
      }))
    );
  });
  const rawStage = object(brief.generationMeta).researchStage;
  if (
    rawStage !== undefined &&
    (!rawStage || typeof rawStage !== 'object' || Array.isArray(rawStage))
  )
    throw new ResearchStageError('INVALID_CHECKPOINT', 'Malformed retained research checkpoint.');
  let checkpoint = rawStage as ResearchStageCheckpoint | undefined;
  if (
    checkpoint &&
    (checkpoint.version !== 'research-stage@1' ||
      checkpoint.id !== stageId ||
      checkpoint.topicInputHash !== owner.topicInputHash ||
      checkpoint.topicIdentityHash !== topicIdentityHash ||
      checkpoint.promiseId !== owner.promiseId ||
      !['ACQUIRING', 'ACQUIRED', 'AUTHORING', 'COMPLETE', 'UNAVAILABLE', 'NOT_NEEDED'].includes(
        checkpoint.status,
      ) ||
      !checkpoint.lease ||
      typeof checkpoint.lease.id !== 'string' ||
      !['ACTIVE', 'RELEASED'].includes(checkpoint.lease.state) ||
      !Number.isFinite(Date.parse(checkpoint.lease.expiresAt)) ||
      !checkpoint.costIds)
  )
    throw new ResearchStageError(
      'INVALID_CHECKPOINT',
      'Changed or cross-topic research checkpoint.',
    );
  if (
    checkpoint &&
    ((['ACQUIRED', 'AUTHORING', 'COMPLETE'].includes(checkpoint.status) &&
      (!checkpoint.acquisition || !checkpoint.evidencePacket)) ||
      (checkpoint.status === 'COMPLETE' &&
        (!checkpoint.authoring?.ledger || checkpoint.lease.state !== 'RELEASED')))
  )
    throw new ResearchStageError(
      'INVALID_CHECKPOINT',
      'Research status lacks its required retained packet or ledger.',
    );
  if (checkpoint?.evidencePacket) {
    const packet = verifyEvidencePacket(checkpoint.evidencePacket, owner, {
      freshAt: new Date(now()).toISOString(),
    });
    if (
      !checkpoint.acquisition ||
      planHash(
        buildEvidencePacket(checkpoint.acquisition.sources, owner, { sealedAt: packet.sealedAt }),
      ) !== planHash(packet)
    )
      throw new ResearchStageError(
        'INVALID_CHECKPOINT',
        'Acquisition bytes differ from the retained evidence packet.',
      );
    for (const call of checkpoint.authoring?.calls ?? []) physicalReceipts(call, packet.id);
  }
  if (
    checkpoint?.status === 'COMPLETE' &&
    checkpoint.evidencePacket &&
    checkpoint.authoring?.ledger
  ) {
    const result = await generateEvidenceLedger(
      provider,
      checkpoint.evidencePacket,
      { topicTitle: topic.title, readerPurpose: promise.subject },
      { checkpoint: checkpoint.authoring, freshAt: new Date(now()).toISOString() },
    );
    // Read-only completed reuse must still observe operator changes that
    // occurred while verifying the packet and exact paid review receipt.
    assertTopic(await db.topic.findUnique({ where: { id: topic.id } }));
    const currentBrief = await db.contentBrief.findUniqueOrThrow({ where: { id: brief.id } });
    if (
      currentBrief.updatedAt.getTime() !== brief.updatedAt.getTime() ||
      researchBriefIdentity(currentBrief) !== researchBriefIdentity(brief)
    )
      throw stale();
    return {
      evidencePacket: checkpoint.evidencePacket,
      factLedger: result.ledger,
      researchCheckpoint: checkpoint,
      briefFence: {
        id: brief.id,
        updatedAt: brief.updatedAt,
        identity: researchBriefIdentity(brief),
      },
    };
  }
  if (object(brief.generationMeta).contentPlanCheckpoint)
    throw new ResearchStageError(
      'SEALED_PLAN',
      'An existing planned revision cannot be repaired by the research stage.',
    );
  if (checkpoint?.authoring?.calls.some((call) => call.status === 'IN_FLIGHT'))
    throw new ResearchStageError(
      'UNRESOLVED_CALL',
      'A previous provider outcome is unresolved; refuse duplicate spend.',
      checkpoint,
    );
  if (checkpoint?.lease.state === 'ACTIVE' && Date.parse(checkpoint.lease.expiresAt) > now())
    throw new ResearchStageError(
      'ACTIVE_WRITER',
      'Research is already active; refuse concurrent acquisition or paid calls.',
      checkpoint,
    );
  if (checkpoint?.status === 'UNAVAILABLE' || checkpoint?.status === 'NOT_NEEDED')
    throw new ResearchStageError(
      checkpoint.status,
      'Retained acquisition has no explanatory sources.',
      checkpoint,
    );
  const leaseId = randomUUID();
  const lease = (state: 'ACTIVE' | 'RELEASED') => ({
    id: leaseId,
    state,
    expiresAt: new Date(now() + LEASE_MS).toISOString(),
  });
  checkpoint ??= {
    version: 'research-stage@1',
    id: stageId,
    ...owner,
    topicIdentityHash,
    status: 'ACQUIRING',
    costIds: {},
    lease: lease('RELEASED'),
  };
  const costData = (call: EvidenceCall, packetId: string, staleResponse = false) => {
    const meta = call.meta!;
    return {
      idempotencyKey: `research-evidence:${topic.id}:${packetId}:${call.id}`,
      projectId: topic.projectId,
      provider: meta.provider,
      model: meta.model,
      operation: staleResponse
        ? 'brief.evidence.stale'
        : call.status === 'FAILED' || call.failure
          ? 'brief.evidence.failed'
          : 'brief.evidence',
      promptVersion: meta.promptVersion,
      tokenUsageSource: meta.tokenUsageSource ?? 'estimated',
      latencyMs: meta.latencyMs ?? null,
      success: !staleResponse && call.status !== 'FAILED' && !call.failure,
      inputTokens: meta.inputTokens ?? 0,
      outputTokens: meta.outputTokens ?? 0,
      estimatedCostUsd: meta.estimatedCostUsd ?? null,
    };
  };
  const costEntries = (call: EvidenceCall, packetId: string, staleResponse = false) => {
    const receipts = physicalReceipts(call, packetId);
    if (!receipts)
      return call.meta
        ? [{ key: call.id, data: costData(call, packetId, staleResponse), legacy: true }]
        : [];
    return receipts.map((receipt) => {
      const usage = receipt.usage;
      return {
        key: `${call.id}:attempt:${receipt.attemptOrdinal}`,
        legacy: false,
        data: {
          idempotencyKey: receipt.idempotencyKey,
          projectId: topic.projectId,
          provider: receipt.provider,
          model: receipt.model,
          operation: receipt.task.toLowerCase(),
          promptVersion: usage?.promptVersion ?? null,
          tokenUsageSource: usage?.tokenUsageSource ?? 'estimated',
          latencyMs: receipt.latencyMs ?? usage?.latencyMs ?? null,
          success: receipt.success,
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
          estimatedCostUsd: usage?.estimatedCostUsd ?? null,
          fallbackReason: receipt.fallbackReason ?? null,
        },
      };
    });
  };
  const persist = async (next: ResearchStageCheckpoint) => {
    try {
      if (next.evidencePacket)
        verifyEvidencePacket(next.evidencePacket, owner, {
          freshAt: new Date(now()).toISOString(),
        });
      const saved = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Topic" WHERE "id" = ${topic.id} FOR UPDATE`;
        assertTopic(await tx.topic.findUnique({ where: { id: topic.id } }));
        await tx.$queryRaw`SELECT "id" FROM "ContentBrief" WHERE "id" = ${brief.id} FOR UPDATE`;
        const value = structuredClone(next);
        for (const call of next.authoring?.calls ?? []) {
          for (const entry of costEntries(call, next.evidencePacket!.id)) {
            const cost = await tx.generationCost.upsert({
              where: { idempotencyKey: entry.data.idempotencyKey },
              create: entry.data,
              update:
                entry.legacy && call.failure
                  ? { success: false, operation: 'brief.evidence.failed' }
                  : {},
            });
            value.costIds[entry.key] = cost.id;
          }
        }
        const updated = await tx.contentBrief.updateMany({
          where: {
            id: brief.id,
            updatedAt: brief.updatedAt,
            generationMeta: { equals: brief.generationMeta ?? Prisma.JsonNull },
            angle: brief.angle,
            outline: { equals: brief.outline ?? Prisma.JsonNull },
            keywords: { equals: brief.keywords },
            wordTarget: brief.wordTarget,
            status: brief.status,
            promptVersion: brief.promptVersion,
          },
          data: {
            generationMeta: JSON.parse(
              JSON.stringify({ ...object(brief.generationMeta), researchStage: value }),
            ),
          },
        });
        if (updated.count !== 1) throw stale();
        return {
          value,
          brief: await tx.contentBrief.findUniqueOrThrow({ where: { id: brief.id } }),
        };
      });
      checkpoint = saved.value;
      brief = saved.brief;
    } catch (error) {
      // Stable keys also make an unknown transaction outcome safe to account
      // independently. Never overwrite the edited brief with a paid response.
      for (const call of next.authoring?.calls ?? []) {
        for (const entry of costEntries(call, next.evidencePacket!.id, true))
          await db.generationCost.upsert({
            where: { idempotencyKey: entry.data.idempotencyKey },
            create: entry.data,
            update: {},
          });
      }
      throw error;
    }
  };
  await persist({ ...checkpoint, lease: lease('ACTIVE') });
  try {
    if (!checkpoint.acquisition) {
      const input: ResearchInput = {
        title: topic.title,
        primaryKeyword: topic.primaryKeyword,
        searchIntent: topic.searchIntent ?? '',
        notes: topic.notes ?? '',
        readerPromise: promise.subject,
      };
      const acquisition = await (
        options.acquire ??
        ((request) => researchTopicEvidence(request, { cache: publicCache, now }))
      )(input);
      if (!acquisition.sources.length) {
        const status = acquisition.status === 'NOT_NEEDED' ? 'NOT_NEEDED' : 'UNAVAILABLE';
        await persist({ ...checkpoint, status, acquisition, lease: lease('RELEASED') });
        throw new ResearchStageError(
          status,
          'No retrieved explanatory document is available for evidence review.',
          checkpoint,
        );
      }
      const evidencePacket = buildEvidencePacket(acquisition.sources, owner, {
        sealedAt: new Date(now()).toISOString(),
      });
      await persist({
        ...checkpoint,
        status: 'ACQUIRED',
        acquisition,
        evidencePacket,
        lease: lease('ACTIVE'),
      });
    }
    if (!checkpoint.evidencePacket)
      throw new ResearchStageError(
        'INVALID_CHECKPOINT',
        'Acquisition checkpoint lacks its sealed packet.',
        checkpoint,
      );
    const evidencePacket = checkpoint.evidencePacket;
    const result = await generateEvidenceLedger(
      provider,
      evidencePacket,
      { topicTitle: topic.title, readerPurpose: promise.subject },
      {
        checkpoint: checkpoint.authoring,
        accountingKeyPrefix,
        freshAt: new Date(now()).toISOString(),
        onCheckpoint: async (authoring) => {
          if (checkpoint!.lease.id !== leaseId || checkpoint!.lease.state !== 'ACTIVE')
            throw stale();
          await persist({ ...checkpoint!, authoring, status: 'AUTHORING', lease: lease('ACTIVE') });
        },
      },
    );
    await persist({
      ...checkpoint,
      authoring: result.checkpoint,
      status: 'COMPLETE',
      lease: lease('RELEASED'),
    });
    return {
      evidencePacket,
      factLedger: result.ledger,
      researchCheckpoint: checkpoint,
      briefFence: {
        id: brief.id,
        updatedAt: brief.updatedAt,
        identity: researchBriefIdentity(brief),
      },
    };
  } catch (error) {
    if (
      checkpoint.lease.id === leaseId &&
      checkpoint.lease.state === 'ACTIVE' &&
      !checkpoint.authoring?.calls.some((call) => call.status === 'IN_FLIGHT')
    ) {
      try {
        await persist({ ...checkpoint, lease: lease('RELEASED') });
      } catch {
        /* retain original failure */
      }
    }
    throw error;
  }
}
