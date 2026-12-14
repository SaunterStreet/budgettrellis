import { beforeEach, expect, it, vi } from 'vitest';
import {
  ProviderResponseError,
  StructuredOutputError,
  physicalAttemptAccountingKey,
  RoutedTextProvider,
  type CostRecorder,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { planHash, type BriefOutput } from '@budgettrellis/content-engine';

const state = vi.hoisted(() => ({
  topic: {} as Record<string, unknown>,
  brief: null as Record<string, unknown> | null,
  costs: [] as Record<string, unknown>[],
  calls: [] as { provider: string; request: TextGenerationRequest }[],
  source: vi.fn(),
  acquire: vi.fn(),
  plan: vi.fn(),
  routeRecord: vi.fn(),
  beforeSourceReturn: null as (() => void) | null,
  transientEvidenceOnce: false,
  invalidEvidenceOnce: false,
  returnedData: {} as unknown,
  failAccountingOnce: false,
  forcePlannedCAS: false,
  inTransaction: false,
  writes: 0,
  tail: Promise.resolve(),
}));
vi.mock('@budgettrellis/content-engine', async (original) => ({
  ...(await original<typeof import('@budgettrellis/content-engine')>()),
  generateBrief: state.source,
}));
vi.mock('./research', async (original) => ({
  ...(await original<typeof import('./research')>()),
  researchTopicEvidence: state.acquire,
}));
vi.mock('./article-plan', () => ({ generatePlannedArticle: state.plan }));
vi.mock('@budgettrellis/database', async (original) => {
  const actual = await original<typeof import('@budgettrellis/database')>();
  const db = {
    $queryRaw: async () => {
      expect(state.inTransaction).toBe(true);
      return [];
    },
    topic: {
      findUnique: async () => structuredClone(state.topic),
      findUniqueOrThrow: async ({ include }: { include?: Record<string, boolean> }) => ({
        ...structuredClone(state.topic),
        ...(include?.brief ? { brief: structuredClone(state.brief) } : {}),
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(state.topic, data);
        return structuredClone(state.topic);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        if (Object.entries(where).some(([key, value]) => state.topic[key] !== value))
          return { count: 0 };
        Object.assign(state.topic, data);
        return { count: 1 };
      },
    },
    article: { findMany: async () => [], findUnique: async () => null },
    contentBrief: {
      findUnique: async () => structuredClone(state.brief),
      findUniqueOrThrow: async () => {
        if (!state.brief) throw Error('Missing brief');
        return structuredClone(state.brief);
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.brief) throw Error('Unique brief');
        state.brief = {
          ...structuredClone(data),
          id: 'brief-1',
          promptVersion: null,
          updatedAt: new Date(),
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
        if (!state.brief || (state.forcePlannedCAS && data.status === 'PLANNED'))
          return { count: 0 };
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
        const row = { ...structuredClone(create), id: `cost-${state.costs.length}` };
        state.costs.push(row);
        return structuredClone(row);
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { ...structuredClone(data), id: `cost-${state.costs.length}` };
        state.costs.push(row);
        return structuredClone(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: { idempotencyKey: string };
        data: Record<string, unknown>;
      }) => {
        const row = state.costs.find((row) => row.idempotencyKey === where.idempotencyKey)!;
        Object.assign(row, data);
        return structuredClone(row);
      },
    },
  };
  return {
    ...actual,
    getDb: () => ({
      ...db,
      $transaction: async <T>(run: (tx: typeof db) => Promise<T>) => {
        const previous = state.tail;
        let release!: () => void;
        state.tail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        const before = structuredClone({
          brief: state.brief,
          topic: state.topic,
          costs: state.costs,
          writes: state.writes,
        });
        state.inTransaction = true;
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
vi.mock('./ai-settings', () => ({
  DbCostRecorder: class {
    async record(input: Parameters<CostRecorder['record']>[0]) {
      state.routeRecord(input);
      if (input.accountingKey) {
        const idempotencyKey = physicalAttemptAccountingKey(
          input.accountingKey,
          input.attemptOrdinal!,
        );
        const existing = state.costs.find((row) => row.idempotencyKey === idempotencyKey);
        if (existing) return { id: String(existing.id) };
        const row = {
          id: `route-cost-${state.costs.length}`,
          idempotencyKey,
          provider: input.provider,
          model: input.model,
          operation: input.task.toLowerCase(),
          success: input.success,
          inputTokens: input.meta?.inputTokens ?? 0,
          outputTokens: input.meta?.outputTokens ?? 0,
          tokenUsageSource: input.meta?.tokenUsageSource ?? 'estimated',
          estimatedCostUsd: input.meta?.estimatedCostUsd ?? null,
          promptVersion: input.meta?.promptVersion ?? null,
        };
        state.costs.push(row);
        if (state.failAccountingOnce) {
          state.failAccountingOnce = false;
          throw Error('Unknown physical accounting transaction outcome');
        }
        return { id: row.id };
      }
      state.costs.push({ id: `route-cost-${state.costs.length}`, operation: 'route', ...input });
    }
  },
  createRoutedProvider: async (_task: string, options: { cost: CostRecorder }) =>
    new RoutedTextProvider(
      'BRIEF_GENERATION',
      [
        {
          label: 'fixture-primary',
          model: 'primary-model',
          provider: physicalProvider('fixture-primary'),
        },
        {
          label: 'fixture-fallback',
          model: 'fallback-model',
          provider: physicalProvider('fixture-fallback'),
        },
      ],
      { check: async () => null, recordFailure: async () => {}, recordSuccess: async () => {} },
      options.cost,
    ),
}));
import { generateArticleForTopic, generateBriefForTopic } from './articles';

/** Offline real service/route lifecycle fixture; no semantic-quality claim. */
function physicalProvider(name: string): TextGenerationProvider {
  return {
    name,
    configured: true,
    generateText: async () => {
      throw Error('Structured only');
    },
    generateStructured: async <T>(request: TextGenerationRequest) => {
      expect(state.inTransaction).toBe(false);
      state.calls.push({ provider: name, request });
      const meta = {
        provider: name,
        model: name + '-model',
        promptVersion: request.promptVersion,
        timestamp: new Date().toISOString(),
        inputTokens: 101,
        outputTokens: 31,
        tokenUsageSource: 'provider' as const,
        estimatedCostUsd: 0.001,
      };
      if (state.transientEvidenceOnce && name === 'fixture-primary') {
        state.transientEvidenceOnce = false;
        throw new ProviderResponseError(
          name,
          'Fixture transient paid response',
          503,
          undefined,
          meta,
        );
      }
      if (state.invalidEvidenceOnce) {
        state.invalidEvidenceOnce = false;
        throw new StructuredOutputError(name, { data: '{"brief":', meta });
      }
      state.beforeSourceReturn?.();
      return { data: structuredClone(state.returnedData) as T, meta };
    },
  };
}
beforeEach(() => {
  state.topic = {
    id: 'topic-1',
    projectId: 'project-1',
    title: 'Expense records: a practical reference',
    primaryKeyword: 'expense records',
    secondaryKeywords: [],
    notes: 'Explain expense record distinctions.',
    searchIntent: 'REFERENCE',
    pinterestIntent: 'REFERENCE',
    category: { name: 'Budgeting' },
    status: 'IDEA',
    updatedAt: new Date(),
  };
  state.brief = null;
  state.costs = [];
  state.calls = [];
  state.writes = 0;
  state.inTransaction = false;
  state.tail = Promise.resolve();
  state.beforeSourceReturn = null;
  state.transientEvidenceOnce = false;
  state.invalidEvidenceOnce = false;
  state.returnedData = {};
  state.failAccountingOnce = false;
  state.forcePlannedCAS = false;
  state.routeRecord.mockReset();
  state.acquire.mockReset().mockRejectedValue(Error('Research must be optional'));
  state.plan.mockReset().mockRejectedValue(new Error('PLAN_REACHED'));
  state.source
    .mockReset()
    .mockImplementation(
      async (
        provider: TextGenerationProvider,
        _project: unknown,
        vars: Record<string, unknown>,
      ) => {
        expect(vars).toMatchObject({ practicalAuthoring: true, requireContentPackage: true });
        expect(vars.evidencePacket).toBeUndefined();
        expect(vars.factLedger).toBeUndefined();
        const result = await provider.generateStructured({
          task: 'brief.source',
          promptVersion: 'brief-practical-source@fixture',
          prompt: '{}',
          variables: { topicTitle: vars.topicTitle },
        });
        const brief: BriefOutput = {
          contentPackage: {
            version: 'content-package@2',
            articleWriting: 'WHOLE_ARTICLE',
            promiseId: (vars.readerPromise as { id: string }).id,
            topicInputHash: (vars.readerPromise as { inputHash: string }).inputHash,
            readerIntent: 'Use your own expense records.',
            centralUtilityName: 'Expense records',
            articleSections: [
              {
                sectionIndex: 0,
                role: 'CENTRAL',
                explanationGoal: 'Use the retained reference with your records.',
              },
            ],
            creativeRepresentations: ['GROUPED_REFERENCE'],
          },
          angle: 'Authored angle',
          outline: [
            { heading: 'Reference', points: ['Read your own record.'], blockTypes: ['paragraph'] },
          ],
          keywords: ['expense records'],
          wordTarget: 1200,
          claims: [],
        };
        return { brief, meta: result.meta };
      },
    );
});

it('normal fresh briefing has no mandatory research, retains one physical cost and finishes PLANNED', async () => {
  expect(await generateBriefForTopic('topic-1')).toEqual({ briefId: 'brief-1' });
  expect(state.acquire).not.toHaveBeenCalled();
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
  expect(state.routeRecord).toHaveBeenCalledTimes(1);
  expect(state.brief).toMatchObject({
    angle: 'Authored angle',
    status: 'PLANNED',
    generationMeta: { briefGeneration: { completed: true, calls: [{ status: 'RETURNED' }] } },
  });
  expect(state.costs[0]).toMatchObject({ inputTokens: 101, outputTokens: 31, success: true });
  expect(await generateBriefForTopic('topic-1')).toEqual({ briefId: 'brief-1' });
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it.each(['topic', 'brief', 'metadata', 'new-sealed-plan'] as const)(
  'operator %s edit during a paid brief is preserved and charged once',
  async (target) => {
    state.beforeSourceReturn = () => {
      if (target === 'topic') state.topic.notes = 'Operator changed topic';
      if (target === 'brief') state.brief!.angle = 'Operator angle';
      if (target === 'metadata')
        (state.brief!.generationMeta as Record<string, unknown>).operatorNote = 'Operator note';
      if (target === 'new-sealed-plan')
        (state.brief!.generationMeta as Record<string, unknown>).contentPlanCheckpoint = {
          plan: { id: 'operator-seal' },
        };
    };
    await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/STALE_STATE|sealed plan/i);
    expect(state.calls).toHaveLength(1);
    expect(state.costs).toHaveLength(1);
    expect(state.brief!.status).toBe('BRIEFING');
    if (target === 'brief') expect(state.brief!.angle).toBe('Operator angle');
    if (target === 'metadata')
      expect(state.brief!.generationMeta).toMatchObject({ operatorNote: 'Operator note' });
    if (target === 'new-sealed-plan')
      expect(state.brief!.generationMeta).toMatchObject({
        contentPlanCheckpoint: { plan: { id: 'operator-seal' } },
      });
  },
);

it('returned brief resumes its final CAS without another provider request', async () => {
  state.forcePlannedCAS = true;
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow('STALE_STATE');
  expect(state.brief!.status).toBe('BRIEFING');
  expect(state.calls).toHaveLength(1);
  state.forcePlannedCAS = false;
  await expect(generateArticleForTopic('topic-1')).rejects.toThrow('PLAN_REACHED');
  expect(state.brief!.status).toBe('PLANNED');
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
  expect(state.plan).toHaveBeenCalledTimes(1);
});

it('old sealed plan refuses fresh briefing before any paid call and stays unchanged', async () => {
  await generateBriefForTopic('topic-1');
  (state.brief!.generationMeta as Record<string, unknown>).contentPlanCheckpoint = {
    plan: { id: 'old-seal' },
  };
  const before = structuredClone(state.brief);
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/sealed plan/i);
  expect(state.calls).toHaveLength(1);
  expect(state.brief).toEqual(before);
});

it('preserves unrelated operator and retained research metadata', async () => {
  state.brief = {
    id: 'brief-1',
    angle: 'Earlier',
    outline: [],
    keywords: [],
    wordTarget: 1200,
    promptVersion: null,
    status: 'DRAFT',
    updatedAt: new Date(),
    generationMeta: {
      operatorNote: 'Keep me',
      researchStage: { status: 'COMPLETE', audit: 'Old exact context' },
    },
  };
  await generateBriefForTopic('topic-1');
  expect(state.brief!.generationMeta).toMatchObject({
    operatorNote: 'Keep me',
    researchStage: { audit: 'Old exact context' },
  });
  expect(state.acquire).not.toHaveBeenCalled();
});

it('accounts both physical fallback attempts exactly once', async () => {
  state.transientEvidenceOnce = true;
  await generateBriefForTopic('topic-1');
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
  expect(state.costs.map((c) => c.success)).toEqual([false, true]);
  await generateBriefForTopic('topic-1');
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('unknown accounting outcome remains IN_FLIGHT and retry never spends again', async () => {
  state.failAccountingOnce = true;
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/accounting/i);
  expect(state.costs).toHaveLength(1);
  expect(state.brief!.generationMeta).toMatchObject({
    briefGeneration: { calls: [{ status: 'IN_FLIGHT' }] },
  });
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/unresolved/i);
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it('concurrent briefing refuses a second provider call while the first lease is active', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = state.source.getMockImplementation()!;
  state.source.mockImplementation(async (...args) => {
    await gate;
    return original(...args);
  });
  const first = generateBriefForTopic('topic-1');
  for (let i = 0; i < 30 && !state.brief; i++)
    await new Promise((resolve) => setTimeout(resolve, 1));
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/already active/i);
  release();
  await first;
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it('changed retained source request refuses replay rather than spending again', async () => {
  state.forcePlannedCAS = true;
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow('STALE_STATE');
  state.forcePlannedCAS = false;
  state.source.mockImplementation(async (provider: TextGenerationProvider) => {
    return provider.generateStructured({
      task: 'brief.source',
      promptVersion: 'changed',
      prompt: 'changed',
    });
  });
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/changed|replayed/i);
  expect(state.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it('both real core brief contract attempts retain exactly one physical cost each and cannot automatically respend', async () => {
  const actual = await vi.importActual<typeof import('@budgettrellis/content-engine')>(
    '@budgettrellis/content-engine',
  );
  state.source.mockImplementation(actual.generateBrief);
  await expect(generateBriefForTopic('topic-1')).rejects.toMatchObject({ retryable: false });
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
  expect(state.brief!.generationMeta).toMatchObject({ briefGeneration: { failure: true } });
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow(/failed its contract/i);
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
});

it('malformed practical source recovery accounts both physical calls once and resumes a failed final CAS without paying again', async () => {
  const actual = await vi.importActual<typeof import('@budgettrellis/content-engine')>(
    '@budgettrellis/content-engine',
  );
  state.topic.title = '3 Gathering Booking Checks';
  state.topic.primaryKeyword = 'gathering booking checks';
  state.topic.pinterestIntent = 'PINTEREST_ORIENTED';
  state.topic.notes =
    'Central utility is the exact checklist. Exact checks: Confirm the event date; Read the cancellation terms; Mark details still unknown.';
  state.source.mockImplementation(actual.generateBrief);
  state.returnedData = { centralUtilityName: 'Gathering booking checks' };
  state.invalidEvidenceOnce = true;
  state.forcePlannedCAS = true;
  await expect(generateBriefForTopic('topic-1')).rejects.toThrow('STALE_STATE');
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
  expect(state.costs.map((c) => c.success)).toEqual([false, true]);
  const checkpoint = (state.brief!.generationMeta as Record<string, unknown>).briefGeneration as {
    calls: Record<string, unknown>[];
    failure?: boolean;
  };
  expect(checkpoint.calls[0]).toMatchObject({
    status: 'FAILED',
    failureKind: 'STRUCTURED_JSON',
    data: '{"brief":',
  });
  expect(checkpoint.failure).not.toBe(true);
  state.forcePlannedCAS = false;
  await expect(generateBriefForTopic('topic-1')).resolves.toEqual({ briefId: 'brief-1' });
  expect(state.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(2);
  expect(state.brief).toMatchObject({
    status: 'PLANNED',
    generationMeta: { briefGeneration: { completed: true } },
  });
});
