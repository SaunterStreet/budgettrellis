import { beforeEach, expect, it, vi } from 'vitest';
import {
  ProviderResponseError,
  StructuredOutputError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import {
  buildEvidencePacket,
  derivePackageReaderPromise,
  evidenceTextHash,
  EVIDENCE_EXTRACTION_PROMPT,
  planHash,
  verifyEvidencePacket,
  verifyFactLedger,
  type FactClaimInput,
} from '@budgettrellis/content-engine';
import type { ResearchAcquisition } from './research';

const state = vi.hoisted(() => ({
  topic: {} as Record<string, unknown>,
  brief: null as Record<string, unknown> | null,
  costs: [] as Record<string, unknown>[],
  transactions: 0,
  writes: 0,
  inTransaction: false,
  tail: Promise.resolve(),
}));
vi.mock('@budgettrellis/database', () => {
  const db = {
    $queryRaw: async () => {
      if (!state.inTransaction) throw Error('Row locks must be inside a short transaction.');
      return [{ id: 'fixture' }];
    },
    topic: { findUnique: async () => structuredClone(state.topic) },
    contentBrief: {
      findUnique: async () => structuredClone(state.brief),
      findUniqueOrThrow: async () => {
        if (!state.brief) throw Error('Missing brief');
        return structuredClone(state.brief);
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.brief) throw Error('Unique topic conflict');
        state.brief = {
          ...structuredClone(data),
          id: 'brief-1',
          promptVersion: null,
          updatedAt: new Date('2026-10-08T00:00:00Z'),
        };
        state.writes++;
        return structuredClone(state.brief);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        if (!state.brief) return { count: 0 };
        for (const [key, expected] of Object.entries(where)) {
          const equality =
            expected && typeof expected === 'object' && 'equals' in expected
              ? (expected as { equals: unknown }).equals
              : expected;
          if (planHash(state.brief[key]) !== planHash(equality)) return { count: 0 };
        }
        Object.assign(state.brief, structuredClone(data));
        state.brief.updatedAt = new Date((state.brief.updatedAt as Date).getTime() + 1);
        state.writes++;
        return { count: 1 };
      },
    },
    generationCost: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { idempotencyKey: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const old = state.costs.find((row) => row.idempotencyKey === where.idempotencyKey);
        if (old) {
          Object.assign(old, update);
          return structuredClone(old);
        }
        const cost = { ...structuredClone(create), id: `cost-${state.costs.length}` };
        state.costs.push(cost);
        return structuredClone(cost);
      },
    },
  };
  return {
    Prisma: { JsonNull: null },
    getDb: () => ({
      ...db,
      $transaction: async <T>(run: (tx: typeof db) => Promise<T>) => {
        // Unit simulation of serial PostgreSQL row locks and rollback. It is
        // concurrency/lifecycle evidence, never provider or semantic evidence.
        const previous = state.tail;
        let release!: () => void;
        state.tail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        const before = structuredClone({
          brief: state.brief,
          costs: state.costs,
          writes: state.writes,
        });
        state.inTransaction = true;
        state.transactions++;
        try {
          return await run(db);
        } catch (error) {
          Object.assign(state, before);
          throw error;
        } finally {
          state.inTransaction = false;
          release();
        }
      },
    }),
  };
});
import {
  prepareResearchForTopic,
  researchBriefIdentity,
  researchTopicIdentity,
  type ResearchStageCheckpoint,
  type ResearchTopicSnapshot,
} from './research-stage';

const TIME = Date.parse('2026-10-08T00:00:01.000Z');
const now = () => TIME;
const stage = () =>
  (state.brief!.generationMeta as Record<string, unknown>).researchStage as ResearchStageCheckpoint;
function setup() {
  const topic: ResearchTopicSnapshot = {
    id: 'topic-1',
    projectId: 'project-1',
    title: 'Expense records: a practical reference',
    primaryKeyword: 'expense records',
    secondaryKeywords: ['planned expenses'],
    searchIntent: 'REFERENCE',
    pinterestIntent: 'REFERENCE',
    notes: 'Explain record distinctions.',
    updatedAt: new Date('2026-10-08T00:00:00Z'),
  };
  const promise = derivePackageReaderPromise({
    title: topic.title,
    primaryKeyword: topic.primaryKeyword,
    secondaryKeywords: topic.secondaryKeywords,
    notes: topic.notes!,
    searchIntent: topic.searchIntent!,
    pinterestIntent: topic.pinterestIntent!,
  });
  state.topic = structuredClone(topic) as unknown as Record<string, unknown>;
  state.brief = {
    id: 'brief-1',
    topicId: topic.id,
    angle: 'Operator angle',
    outline: [{ title: 'Kept' }],
    keywords: ['expense records'],
    wordTarget: 1300,
    status: 'DRAFT',
    promptVersion: 'operator@1',
    generationMeta: { operatorNotes: 'Keep exact value', readerPromise: promise },
    updatedAt: new Date('2026-10-08T00:00:00Z'),
  };
  const text =
    'An expense record can contain an expense description. A planned cost is an intention, not evidence of payment. A dated transaction record identifies its stated transaction date. A personal note can identify what a reader wants to confirm.';
  const acquisition: ResearchAcquisition = {
    status: 'FETCHED',
    sources: [
      {
        url: 'https://www.consumerfinance.gov/synthetic-lifecycle-fixture/',
        title: 'Synthetic lifecycle fixture',
        authority: 'GOVERNMENT',
        authorityIdentity: 'Synthetic unit authority',
        freshness: 'EVERGREEN',
        retrievedAt: '2026-10-08T00:00:00.000Z',
        expiresAt: '2026-11-07T00:00:00.000Z',
        bodySha256: evidenceTextHash(`synthetic body:${text}`),
        textSha256: evidenceTextHash(text),
        text,
        scopeTags: ['record definitions'],
        excerpts: [
          { text, sourceStart: 0, sourceEnd: text.length, sha256: evidenceTextHash(text) },
        ],
      },
    ],
    attempts: [],
    missingReasons: [],
    metrics: {
      calls: 1,
      cacheHits: 0,
      retries: 0,
      errors: 0,
      latencyMs: 1,
      totalChars: text.length,
    },
  };
  const acquire = vi.fn(async () => {
    expect(state.inTransaction).toBe(false);
    return structuredClone(acquisition);
  });
  return { topic, promise, acquisition, acquire };
}
function provider(
  overrides: {
    beforeReply?: (request: TextGenerationRequest, ordinal: number) => void | Promise<void>;
    badShapeFirst?: boolean;
    failReviewOnce?: boolean;
    invalidJsonFirst?: boolean;
  } = {},
) {
  const calls: TextGenerationRequest[] = [];
  const api: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Structured only');
    },
    generateStructured: async <T>(request: TextGenerationRequest) => {
      expect(state.inTransaction).toBe(false);
      calls.push(request);
      await overrides.beforeReply?.(request, calls.length);
      const body = JSON.parse(request.prompt);
      const meta = {
        provider: 'fixture',
        model: 'fixture-model',
        promptVersion: request.promptVersion,
        timestamp: '2026-10-08T00:00:02.000Z',
        inputTokens: 101,
        outputTokens: 31,
        tokenUsageSource: 'provider' as const,
        estimatedCostUsd: 0.001,
        latencyMs: 10,
      };
      if (overrides.invalidJsonFirst && calls.length === 1)
        throw new StructuredOutputError('fixture', { data: '{"claims":', meta });
      if (request.promptVersion === EVIDENCE_EXTRACTION_PROMPT) {
        const origin = {
          kind: 'EXTERNAL' as const,
          excerpts: [{ sourceId: body.sources[0].id, excerptId: body.sources[0].excerpts[0].id }],
        };
        const claims: FactClaimInput[] = [
          {
            entity: 'Expense record',
            relation: 'can contain an expense description',
            object: 'expense description',
            scope: 'Synthetic record definition',
            condition: null,
            temporalRoles: ['RECORDED'],
            modality: 'QUALIFIED_FACT',
            origin,
          },
          {
            entity: 'Planned cost',
            relation: 'is an intention rather than completed payment',
            object: 'intention',
            scope: 'Source planned-cost definition',
            condition: null,
            temporalRoles: ['PLANNED'],
            modality: 'DEFINITION',
            origin,
          },
          {
            entity: 'Dated transaction record',
            relation: 'identifies its stated transaction date',
            object: 'stated transaction date',
            scope: 'Record containing its stated date',
            condition: null,
            temporalRoles: ['RECORDED'],
            modality: 'QUALIFIED_FACT',
            origin,
          },
          {
            entity: 'Personal note',
            relation: 'can identify what a reader wants to confirm',
            object: 'reader confirmation question',
            scope: 'Reader-owned note',
            condition: null,
            temporalRoles: ['PERSONAL_INPUT'],
            modality: 'QUALIFIED_FACT',
            origin,
          },
        ];
        return {
          data: (overrides.badShapeFirst && calls.length === 1
            ? { claims: 'malformed paid draft' }
            : { claims }) as T,
          meta,
        };
      }
      if (overrides.failReviewOnce && calls.filter((r) => r.task === request.task).length === 1)
        throw new ProviderResponseError('fixture', 'test review failure', 502, undefined, meta);
      return { data: body.reviewShape as T, meta };
    },
  };
  return { api, calls };
}
beforeEach(() => {
  state.costs = [];
  state.transactions = 0;
  state.writes = 0;
  state.inTransaction = false;
  state.tail = Promise.resolve();
});

it('real service lifecycle acquires, independently reviews, seals and records two stable paid costs without I/O inside transactions', async () => {
  const f = setup(),
    p = provider();
  const before = structuredClone(state.brief!);
  const result = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  expect(f.acquire).toHaveBeenCalledTimes(1);
  expect(p.calls).toHaveLength(2);
  expect(result.researchCheckpoint.status).toBe('COMPLETE');
  expect(result.researchCheckpoint.lease.state).toBe('RELEASED');
  expect(Object.keys(result.researchCheckpoint.costIds)).toHaveLength(2);
  expect(
    verifyEvidencePacket(result.evidencePacket, {
      promiseId: f.promise.id,
      topicInputHash: f.promise.inputHash,
    }),
  ).toEqual(result.evidencePacket);
  expect(
    verifyFactLedger(result.factLedger, result.evidencePacket, result.evidencePacket.owner),
  ).toEqual(result.factLedger);
  expect(state.costs).toHaveLength(2);
  expect(state.costs.map((c) => [c.inputTokens, c.outputTokens, c.tokenUsageSource])).toEqual([
    [101, 31, 'provider'],
    [101, 31, 'provider'],
  ]);
  expect(state.brief).toMatchObject({
    angle: before.angle,
    outline: before.outline,
    keywords: before.keywords,
    status: before.status,
    wordTarget: before.wordTarget,
    promptVersion: before.promptVersion,
  });
  expect(state.brief!.generationMeta).toMatchObject({ operatorNotes: 'Keep exact value' });
});

it('completed matching stage reuses exact packet/receipts with no provider, acquisition, cost or metadata rewrite even with a sealed plan', async () => {
  const f = setup(),
    p = provider();
  const original = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  (state.brief!.generationMeta as Record<string, unknown>).contentPlanCheckpoint = {
    plan: { id: 'historical-sealed-plan' },
  };
  const before = structuredClone(state.brief),
    writes = state.writes;
  const resumed = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  expect(resumed.evidencePacket).toEqual(original.evidencePacket);
  expect(resumed.factLedger).toEqual(original.factLedger);
  expect(resumed.researchCheckpoint).toEqual(original.researchCheckpoint);
  expect(resumed.briefFence).toEqual({
    id: state.brief!.id,
    updatedAt: state.brief!.updatedAt,
    identity: researchBriefIdentity(
      state.brief! as unknown as Parameters<typeof researchBriefIdentity>[0],
    ),
  });
  expect(state.brief).toEqual(before);
  expect(state.writes).toBe(writes);
  expect(f.acquire).toHaveBeenCalledTimes(1);
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('initializes only an absent brief and retains the normal supported DRAFT/RESEARCHING lifecycle', async () => {
  const f = setup(),
    p = provider();
  state.brief = null;
  await prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now });
  expect(state.brief).toMatchObject({
    topicId: f.topic.id,
    angle: '',
    outline: [],
    status: 'RESEARCHING',
  });
});

it('retains pending extraction after a paid review failure; resumes same packet and skips acquisition/extraction', async () => {
  const f = setup(),
    p = provider({ failReviewOnce: true });
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
  ).rejects.toThrow('test review failure');
  const packetId = stage().evidencePacket!.id;
  expect(stage().authoring!.pending).toBeDefined();
  expect(stage().lease.state).toBe('RELEASED');
  const result = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  expect(result.evidencePacket.id).toBe(packetId);
  expect(f.acquire).toHaveBeenCalledTimes(1);
  expect(p.calls.filter((r) => r.promptVersion === EVIDENCE_EXTRACTION_PROMPT)).toHaveLength(1);
  expect(state.costs).toHaveLength(3);
  expect(state.costs.filter((row) => row.success === false)).toHaveLength(1);
});

it.each([{ badShapeFirst: true }, { invalidJsonFirst: true }])(
  'schema failures retain every paid usage once and use only bounded recovery: %j',
  async (failure) => {
    const f = setup(),
      p = provider(failure);
    await prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now });
    expect(p.calls).toHaveLength(3);
    expect(state.costs).toHaveLength(3);
    expect(new Set(state.costs.map((row) => row.idempotencyKey)).size).toBe(3);
    expect(state.costs.reduce((sum, row) => sum + Number(row.inputTokens), 0)).toBe(303);
  },
);

it.each(['topic', 'brief'])(
  'paid response after %s changes is accounted independently without overwriting operator state',
  async (target) => {
    const f = setup(),
      p = provider({
        beforeReply: (_request, ordinal) => {
          if (ordinal !== 1) return;
          if (target === 'topic') state.topic.notes = 'Operator changed the source topic.';
          else {
            state.brief!.angle = 'Operator new angle';
            (state.brief!.generationMeta as Record<string, unknown>).operatorNotes =
              'New operator value';
          }
        },
      });
    await expect(
      prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
    ).rejects.toThrow('STALE_STATE');
    expect(p.calls).toHaveLength(1);
    expect(state.costs).toHaveLength(1);
    expect(state.costs[0]).toMatchObject({
      operation: 'brief.evidence.stale',
      inputTokens: 101,
      outputTokens: 31,
      success: false,
    });
    expect(stage().authoring!.calls[0]!.status).toBe('IN_FLIGHT');
    if (target === 'brief')
      expect(state.brief).toMatchObject({
        angle: 'Operator new angle',
        generationMeta: { operatorNotes: 'New operator value' },
      });
  },
);

it('two concurrent workers produce one acquisition and one pair of paid calls', async () => {
  const f = setup(),
    p = provider();
  let entered!: () => void, release!: () => void;
  const active = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const acquire = vi.fn(async () => {
    entered();
    await blocked;
    return f.acquisition;
  });
  const first = prepareResearchForTopic(p.api, f.topic, f.promise, { acquire, now });
  await active;
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire, now }),
  ).rejects.toThrow('ACTIVE_WRITER');
  release();
  await first;
  expect(acquire).toHaveBeenCalledTimes(1);
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('an interrupted IN_FLIGHT checkpoint refuses new calls even after lease expiry', async () => {
  const f = setup(),
    p = provider({
      beforeReply: () => {
        state.topic.notes = 'changed during paid call';
      },
    });
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
  ).rejects.toThrow('STALE_STATE');
  state.topic = structuredClone(f.topic) as unknown as Record<string, unknown>;
  const expired = () => TIME + 11 * 60_000;
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now: expired }),
  ).rejects.toThrow('UNRESOLVED_CALL');
  expect(p.calls).toHaveLength(1);
  expect(f.acquire).toHaveBeenCalledTimes(1);
  expect(state.costs).toHaveLength(1);
});

it('old sealed plan without an already completed matching stage cannot be researched or repaired', async () => {
  const f = setup(),
    p = provider();
  (state.brief!.generationMeta as Record<string, unknown>).contentPlanCheckpoint = {
    plan: { id: 'old-sealed-plan' },
  };
  const before = structuredClone(state.brief);
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
  ).rejects.toThrow('SEALED_PLAN');
  expect(state.brief).toEqual(before);
  expect(p.calls).toHaveLength(0);
  expect(f.acquire).not.toHaveBeenCalled();
});

it.each(['UNAVAILABLE', 'NOT_NEEDED'] as const)(
  'distinguishes %s with persisted acquisition diagnostics and zero paid calls',
  async (status) => {
    const f = setup(),
      p = provider();
    const empty = vi.fn(async () => ({
      ...f.acquisition,
      status,
      sources: [],
      missingReasons: [status],
    }));
    await expect(
      prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: empty, now }),
    ).rejects.toThrow(status);
    expect(stage()).toMatchObject({
      status,
      lease: { state: 'RELEASED' },
      acquisition: { missingReasons: [status] },
    });
    await expect(
      prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: empty, now }),
    ).rejects.toThrow(status);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(p.calls).toHaveLength(0);
    expect(state.costs).toHaveLength(0);
  },
);

it.each(['source', 'packet', 'promise', 'topic'] as const)(
  'forged or changed %s checkpoint fails before respend',
  async (target) => {
    const f = setup(),
      p = provider();
    await prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now });
    if (target === 'source') stage().acquisition!.sources[0]!.text += ' changed source bytes';
    if (target === 'packet') stage().evidencePacket!.sources[0]!.text += ' changed packet bytes';
    if (target === 'promise') stage().promiseId = 'f'.repeat(64);
    if (target === 'topic') stage().topicInputHash = 'f'.repeat(64);
    await expect(
      prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
    ).rejects.toThrow();
    expect(p.calls).toHaveLength(2);
    expect(f.acquire).toHaveBeenCalledTimes(1);
    expect(state.costs).toHaveLength(2);
  },
);

it('expired evidence refuses new drafting without replacing the historical sealed packet or plan', async () => {
  const f = setup(),
    p = provider();
  await prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now });
  const before = structuredClone(state.brief);
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, {
      acquire: f.acquire,
      now: () => Date.parse('2026-12-01T00:00:00Z'),
    }),
  ).rejects.toThrow(/expired|stale/i);
  expect(state.brief).toEqual(before);
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('a reader promise for other notes/title is rejected before brief initialization or acquisition', async () => {
  const f = setup(),
    p = provider();
  state.brief = null;
  const wrong = derivePackageReaderPromise({
    title: 'Another record reference',
    primaryKeyword: 'records',
  });
  await expect(
    prepareResearchForTopic(p.api, f.topic, wrong, { acquire: f.acquire, now }),
  ).rejects.toThrow('STALE_STATE');
  expect(state.brief).toBeNull();
  expect(p.calls).toHaveLength(0);
  expect(f.acquire).not.toHaveBeenCalled();
});

it('acquisition-only checkpoint resumes exact sealed bytes after an expired lease without refetch', async () => {
  const f = setup(),
    p = provider();
  const owner = {
    promiseId: f.promise.id,
    topicInputHash: f.promise.inputHash,
  };
  const evidencePacket = buildEvidencePacket(f.acquisition.sources, owner, {
    sealedAt: new Date(TIME).toISOString(),
  });
  const checkpoint: ResearchStageCheckpoint = {
    version: 'research-stage@1',
    id: planHash({
      version: 'research-stage@1',
      ...owner,
      topicIdentityHash: planHash(researchTopicIdentity(f.topic)),
    }),
    ...owner,
    topicIdentityHash: planHash(researchTopicIdentity(f.topic)),
    status: 'ACQUIRED',
    acquisition: f.acquisition,
    evidencePacket,
    costIds: {},
    lease: {
      id: 'interrupted-acquisition-writer',
      state: 'ACTIVE',
      expiresAt: new Date(TIME - 1).toISOString(),
    },
  };
  (state.brief!.generationMeta as Record<string, unknown>).researchStage = checkpoint;
  const result = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  expect(result.evidencePacket).toEqual(evidencePacket);
  expect(f.acquire).not.toHaveBeenCalled();
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('topic edits during retrieval are rejected before the first paid call', async () => {
  const f = setup(),
    p = provider();
  const acquire = vi.fn(async () => {
    state.topic.primaryKeyword = 'Changed by operator';
    return f.acquisition;
  });
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire, now }),
  ).rejects.toThrow('STALE_STATE');
  expect(p.calls).toHaveLength(0);
  expect(state.costs).toHaveLength(0);
  expect(stage().evidencePacket).toBeUndefined();
  expect(stage().acquisition).toBeUndefined();
});

it('renews the ten-minute lease at every paid checkpoint and releases it only after completion', async () => {
  const f = setup();
  let current = TIME;
  const p = provider({
    beforeReply: () => {
      expect(stage().lease.state).toBe('ACTIVE');
      expect(Date.parse(stage().lease.expiresAt)).toBe(current + 10 * 60_000);
      current += 60_000;
    },
  });
  await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now: () => current,
  });
  expect(stage().lease.state).toBe('RELEASED');
  expect(Date.parse(stage().lease.expiresAt)).toBe(current + 10 * 60_000);
});

it('a forged COMPLETE state with a missing ledger cannot silently start fresh paid extraction', async () => {
  const f = setup(),
    p = provider();
  await prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now });
  delete stage().authoring!.ledger;
  await expect(
    prepareResearchForTopic(p.api, f.topic, f.promise, { acquire: f.acquire, now }),
  ).rejects.toThrow('INVALID_CHECKPOINT');
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('returns an exact final brief fence that changes for operator fields and metadata', async () => {
  const f = setup(),
    p = provider();
  const result = await prepareResearchForTopic(p.api, f.topic, f.promise, {
    acquire: f.acquire,
    now,
  });
  expect(result.briefFence).toEqual({
    id: state.brief!.id,
    updatedAt: state.brief!.updatedAt,
    identity: researchBriefIdentity(
      state.brief! as unknown as Parameters<typeof researchBriefIdentity>[0],
    ),
  });
  const identity = result.briefFence.identity;
  state.brief!.angle = 'Operator changed after research';
  expect(
    researchBriefIdentity(state.brief! as unknown as Parameters<typeof researchBriefIdentity>[0]),
  ).not.toBe(identity);
});
