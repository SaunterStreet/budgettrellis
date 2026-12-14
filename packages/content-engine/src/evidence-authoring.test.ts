import { expect, it } from 'vitest';
import {
  StructuredOutputError,
  ProviderAccountingError,
  physicalAttemptAccountingKey,
  type GenerationMetadata,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { planHash } from './plan-contract';
import {
  buildEvidencePacket,
  evidenceTextHash,
  authorizedFactClaims,
  type FactClaimInput,
  type FactLedgerReview,
} from './evidence';
import {
  generateEvidenceLedger,
  EvidenceAuthoringError,
  EVIDENCE_EXTRACTION_PROMPT,
  type EvidenceAuthoringCheckpoint,
} from './evidence-authoring';

/** Synthetic provider lifecycle fixture; not semantic/human quality evidence. */
function fixture() {
  const owner = {
    promiseId: planHash('evidence-lifecycle-promise'),
    topicInputHash: planHash('evidence-lifecycle-topic'),
  };
  const text =
    'An expense record can contain an expense description. A planned cost is an intention, not evidence of payment. A dated transaction record identifies its stated transaction date. A personal note can identify what a reader wants to confirm.';
  const packet = buildEvidencePacket(
    [
      {
        url: 'https://www.consumerfinance.gov/synthetic-lifecycle-fixture/',
        title: 'Synthetic evidence lifecycle fixture',
        authority: 'GOVERNMENT',
        authorityIdentity: 'Synthetic unit authority',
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
    owner,
    { sealedAt: '2026-10-08T00:00:01.000Z' },
  );
  const source = packet.sources[0]!,
    excerpt = source.excerpts[0]!;
  const claims: FactClaimInput[] = [
    {
      entity: 'Expense record',
      relation: 'can contain an expense description',
      object: 'expense description',
      scope: 'Synthetic record definition',
      condition: null,
      temporalRoles: ['RECORDED'],
      modality: 'QUALIFIED_FACT',
    },
    {
      entity: 'Planned cost',
      relation: 'is an intention rather than evidence of completed payment',
      object: 'intention',
      scope: 'The planned-cost definition in this source',
      condition: null,
      temporalRoles: ['PLANNED'],
      modality: 'DEFINITION',
    },
    {
      entity: 'Dated transaction record',
      relation: 'identifies its stated transaction date',
      object: 'stated transaction date',
      scope: 'A record containing its stated date',
      condition: null,
      temporalRoles: ['RECORDED'],
      modality: 'QUALIFIED_FACT',
    },
    {
      entity: 'Personal note',
      relation: 'can identify what a reader wants to confirm',
      object: 'reader confirmation question',
      scope: 'Reader-owned note',
      condition: null,
      temporalRoles: ['PERSONAL_INPUT'],
      modality: 'QUALIFIED_FACT',
    },
  ].map((c) => ({
    ...c,
    origin: {
      kind: 'EXTERNAL' as const,
      excerpts: [{ sourceId: source.id, excerptId: excerpt.id }],
    },
  })) as FactClaimInput[];
  const input = {
    topicTitle: 'Use your expense record',
    readerPurpose: 'Explain useful distinctions when recording personal expenses.',
  };
  const freshAt = '2026-10-08T00:00:01.000Z';
  return { owner, packet, claims, input, freshAt };
}
function provider(
  claims: FactClaimInput[],
  options: { badShapeFirst?: boolean; badJsonFirst?: boolean; rejectLast?: boolean } = {},
) {
  const requests: TextGenerationRequest[] = [];
  let extraction = 0;
  const meta = (promptVersion: string): GenerationMetadata => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion,
    timestamp: '2026-10-08T00:00:02.000Z',
    estimatedCostUsd: 0.001,
    inputTokens: 101,
    outputTokens: 31,
  });
  const api: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Evidence must use structured receipts.');
    },
    generateStructured: async <T>(r: TextGenerationRequest) => {
      requests.push(r);
      const body = JSON.parse(r.prompt);
      if (r.promptVersion === EVIDENCE_EXTRACTION_PROMPT) {
        extraction++;
        expect(body.authoritativeSchema).toEqual(r.schemaHint);
        if (options.badJsonFirst && extraction === 1)
          throw new StructuredOutputError('fixture', {
            data: '{"claims":',
            meta: meta(r.promptVersion),
          });
        return {
          data: (options.badShapeFirst && extraction === 1
            ? { claims: 'invalid paid shape' }
            : {
                claims: claims.map((claim) => ({
                  ...claim,
                  origin: {
                    kind: 'EXTERNAL',
                    excerpts: [
                      {
                        sourceId: body.sources[0].id,
                        excerptId: body.sources[0].excerpts[0].id,
                      },
                    ],
                  },
                })),
              }) as T,
          meta: meta(r.promptVersion),
        };
      }
      expect(body.authoritativeResponseSchema).toEqual(r.schemaHint);
      const review: FactLedgerReview = structuredClone(body.reviewShape);
      if (options.rejectLast) {
        const last = review.claims[review.claims.length - 1]!;
        last.verdict = 'UNSUPPORTED';
        last.reason = 'This fixture requires an insufficient-evidence boundary.';
      }
      return { data: review as T, meta: meta(r.promptVersion) };
    },
  };
  return { api, requests };
}
const snapshots = () => {
  const states: EvidenceAuthoringCheckpoint[] = [];
  return {
    states,
    onCheckpoint: async (c: EvidenceAuthoringCheckpoint) => {
      states.push(structuredClone(c));
    },
  };
};

it('normal extraction + independent review retains two actual receipts; completed resume uses zero calls', async () => {
  const f = fixture(),
    p = provider(f.claims),
    capture = snapshots();
  const r = await generateEvidenceLedger(p.api, f.packet, f.input, {
    ...capture,
    freshAt: f.freshAt,
  });
  expect(p.requests).toHaveLength(2);
  expect(r.checkpoint.calls.map((c) => [c.kind, c.status, c.meta?.estimatedCostUsd])).toEqual([
    ['EXTRACT', 'RETURNED', 0.001],
    ['REVIEW', 'RETURNED', 0.001],
  ]);
  expect(authorizedFactClaims(r.ledger)).toHaveLength(4);
  const before = JSON.stringify(r.checkpoint);
  const restored = await generateEvidenceLedger(p.api, f.packet, f.input, {
    checkpoint: r.checkpoint,
    freshAt: f.freshAt,
  });
  expect(restored.ledger).toEqual(r.ledger);
  expect(p.requests).toHaveLength(2);
  expect(JSON.stringify(r.checkpoint)).toBe(before);
});

it('short wire references resolve exactly while raw data, bindings and full claims survive read-only resume', async () => {
  const f = fixture(),
    p = provider(f.claims),
    result = await generateEvidenceLedger(p.api, f.packet, f.input, { freshAt: f.freshAt }),
    extraction = result.checkpoint.calls[0]!,
    raw = extraction.data as { claims: FactClaimInput[] };
  expect(raw.claims[0]!.origin).toEqual({
    kind: 'EXTERNAL',
    excerpts: [{ sourceId: 'S1', excerptId: 'S1E1' }],
  });
  expect(extraction.resolvedData!.claims[0]!.origin).toEqual(f.claims[0]!.origin);
  expect(result.ledger.pending.claims[0]!.origin).toEqual(f.claims[0]!.origin);
  expect(JSON.parse(p.requests[0]!.prompt).sources[0].scopeTags).toBeUndefined();
  expect(JSON.parse(p.requests[0]!.prompt).editorialRelevance.authority).toContain('Selection');
  const before = JSON.stringify(result.checkpoint);
  await generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: result.checkpoint });
  expect(p.requests).toHaveLength(2);
  expect(JSON.stringify(result.checkpoint)).toBe(before);
  for (const mutate of [
    (c: EvidenceAuthoringCheckpoint) => {
      c.calls[0]!.excerptReferences![0]!.sourceId = planHash('foreign-source');
    },
    (c: EvidenceAuthoringCheckpoint) => {
      c.calls[0]!.resolvedData!.claims[0]!.scope = 'Invented application to another audience';
    },
    (c: EvidenceAuthoringCheckpoint) => {
      (c.calls[0]!.data as { claims: FactClaimInput[] }).claims[0]!.relation =
        'establishes an invented relation';
    },
  ]) {
    const changed = structuredClone(result.checkpoint);
    mutate(changed);
    await expect(
      generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: changed }),
    ).rejects.toThrow();
    expect(p.requests).toHaveLength(2);
  }
});

it('an interrupted raw returned extraction resolves from its exact references with no paid extraction replay', async () => {
  const f = fixture(),
    p = provider(f.claims);
  let saved: EvidenceAuthoringCheckpoint | undefined;
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, {
      onCheckpoint: async (checkpoint) => {
        saved = structuredClone(checkpoint);
        if (checkpoint.calls[0]?.status === 'RETURNED')
          throw Error('Interrupted before resolution');
      },
    }),
  ).rejects.toThrow('Interrupted before resolution');
  expect(saved!.calls[0]!.resolvedData).toBeUndefined();
  expect(saved!.calls[0]!.excerptReferences).toHaveLength(1);
  const result = await generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: saved });
  expect(p.requests.map((r) => r.promptVersion)).toEqual([
    EVIDENCE_EXTRACTION_PROMPT,
    'evidence-ledger-review@1',
  ]);
  expect(result.checkpoint.calls[0]!.resolvedData!.claims).toEqual(f.claims);
});

it.each(['unknown-handle', 'malformed-hash', 'full-hash', 'cross-source'])(
  'a %s reference is never guessed or repaired and consumes only the bounded extraction attempts',
  async (failure) => {
    const f = fixture(),
      first = f.packet.sources[0]!,
      { id: _sourceId, ...source } = first,
      inputSource = {
        ...source,
        excerpts: first.excerpts.map(({ id: _excerptId, ...excerpt }) => excerpt),
      };
    const packet = buildEvidencePacket(
      [inputSource, { ...inputSource, url: first.url + 'second/' }],
      f.owner,
      { sealedAt: f.packet.sealedAt },
    );
    const p = provider(f.claims),
      capture = snapshots(),
      invalid: TextGenerationProvider = {
        ...p.api,
        generateStructured: async <T>(request: TextGenerationRequest) => {
          const result = await p.api.generateStructured<{ claims: FactClaimInput[] }>(request),
            origin = result.data.claims[0]!.origin;
          if (origin.kind !== 'EXTERNAL') throw Error('Fixture origin');
          origin.excerpts[0]!.excerptId =
            failure === 'unknown-handle'
              ? 'S1E999'
              : failure === 'malformed-hash'
                ? first.excerpts[0]!.id.slice(0, 62)
                : failure === 'full-hash'
                  ? first.excerpts[0]!.id
                  : 'S2E1';
          return result as unknown as { data: T; meta: GenerationMetadata };
        },
      };
    await expect(generateEvidenceLedger(invalid, packet, f.input, { ...capture })).rejects.toThrow(
      'source bound exhausted',
    );
    expect(p.requests).toHaveLength(2);
    expect(capture.states.at(-1)!.pending).toBeUndefined();
    expect(
      capture.states.at(-1)!.calls.every((c) => c.failure && c.meta?.inputTokens === 101),
    ).toBe(true);
  },
);

it('a service accounting scope binds requests to the already-persisted logical call and keeps physical receipts on resume', async () => {
  const f = fixture(),
    p = provider(f.claims),
    capture = snapshots(),
    prefix = 'research-evidence:project:topic';
  const accounted: TextGenerationProvider = {
    ...p.api,
    generateStructured: async <T>(request: TextGenerationRequest) => {
      const call = capture.states.at(-1)!.calls.at(-1)!;
      expect(call.status).toBe('IN_FLIGHT');
      expect(request.accountingKey).toBe(`${prefix}:${f.packet.id}:${call.id}`);
      const result = await p.api.generateStructured<T>(request);
      return {
        ...result,
        meta: {
          ...result.meta,
          physicalAttempts: [
            {
              accountingKey: request.accountingKey!,
              attemptOrdinal: 1,
              idempotencyKey: physicalAttemptAccountingKey(request.accountingKey!, 1),
              costId: `cost-${p.requests.length}`,
              provider: result.meta.provider,
              model: result.meta.model,
              task: 'BRIEF_GENERATION',
              success: true,
              usage: result.meta,
            },
          ],
        },
      };
    },
  };
  const result = await generateEvidenceLedger(accounted, f.packet, f.input, {
    ...capture,
    accountingKeyPrefix: prefix,
    freshAt: f.freshAt,
  });
  expect(result.checkpoint.calls.every((c) => c.physicalAttempts?.length === 1)).toBe(true);
  await generateEvidenceLedger(accounted, f.packet, f.input, {
    checkpoint: result.checkpoint,
    accountingKeyPrefix: prefix,
    freshAt: f.freshAt,
  });
  expect(p.requests).toHaveLength(2);
});

it('unconfirmed physical accounting persists an unresolved call and refuses automatic respend', async () => {
  const f = fixture(),
    p = provider(f.claims),
    capture = snapshots(),
    prefix = 'research-evidence:project:topic';
  let physicalCalls = 0;
  const unresolved: TextGenerationProvider = {
    ...p.api,
    generateStructured: async <T>(request: TextGenerationRequest) => {
      physicalCalls++;
      const result = await p.api.generateStructured<T>(request);
      throw new ProviderAccountingError(
        [
          {
            accountingKey: request.accountingKey!,
            attemptOrdinal: 1,
            idempotencyKey: physicalAttemptAccountingKey(request.accountingKey!, 1),
            provider: result.meta.provider,
            model: result.meta.model,
            task: 'BRIEF_GENERATION',
            success: true,
            usage: result.meta,
          },
        ],
        result.meta,
      );
    },
  };
  await expect(
    generateEvidenceLedger(unresolved, f.packet, f.input, {
      ...capture,
      accountingKeyPrefix: prefix,
      freshAt: f.freshAt,
    }),
  ).rejects.toBeInstanceOf(ProviderAccountingError);
  const checkpoint = capture.states.at(-1)!;
  expect(checkpoint.calls[0]).toMatchObject({
    status: 'IN_FLIGHT',
    failure: 'ProviderAccountingError',
    physicalAttempts: [{ success: true, usage: { inputTokens: 101 } }],
  });
  await expect(
    generateEvidenceLedger(unresolved, f.packet, f.input, {
      checkpoint,
      accountingKeyPrefix: prefix,
      freshAt: f.freshAt,
    }),
  ).rejects.toThrow('refuse duplicate spend');
  expect(physicalCalls).toBe(1);
});

it('a returned malformed extraction uses one local retry, preserving failed copy and both costs', async () => {
  const f = fixture(),
    p = provider(f.claims, { badShapeFirst: true }),
    capture = snapshots();
  const r = await generateEvidenceLedger(p.api, f.packet, f.input, {
    ...capture,
    freshAt: f.freshAt,
  });
  expect(p.requests.map((c) => c.promptVersion)).toEqual([
    EVIDENCE_EXTRACTION_PROMPT,
    EVIDENCE_EXTRACTION_PROMPT,
    'evidence-ledger-review@1',
  ]);
  expect(r.checkpoint.calls).toHaveLength(3);
  expect(r.checkpoint.calls[0]!.data).toEqual({ claims: 'invalid paid shape' });
  expect(r.checkpoint.calls[0]!.failure).toBeDefined();
  expect(r.checkpoint.calls.every((c) => c.meta?.estimatedCostUsd === 0.001)).toBe(true);
});

it('an interrupted returned review resumes by its exact receipt without rediscovering facts or spending', async () => {
  const f = fixture(),
    p = provider(f.claims);
  let saved: EvidenceAuthoringCheckpoint | undefined;
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, {
      freshAt: f.freshAt,
      onCheckpoint: async (c) => {
        saved = structuredClone(c);
        if (c.calls.some((call) => call.kind === 'REVIEW' && call.status === 'RETURNED'))
          throw Error('Lease expired after paid review.');
      },
    }),
  ).rejects.toThrow('Lease expired');
  expect(p.requests).toHaveLength(2);
  expect(saved?.calls[1]?.status).toBe('RETURNED');
  const resumed = await generateEvidenceLedger(p.api, f.packet, f.input, {
    checkpoint: saved,
    freshAt: f.freshAt,
  });
  expect(authorizedFactClaims(resumed.ledger)).toHaveLength(4);
  expect(p.requests).toHaveLength(2);
});

it('in-flight and cross-packet checkpoints cannot trigger duplicate or substituted paid calls', async () => {
  const f = fixture(),
    p = provider(f.claims);
  const state: EvidenceAuthoringCheckpoint = {
    version: 'evidence-authoring-checkpoint@1',
    packetId: f.packet.id,
    calls: [
      {
        id: planHash({ packetId: f.packet.id, ordinal: 0, kind: 'EXTRACT' }),
        kind: 'EXTRACT',
        status: 'IN_FLIGHT',
      },
    ],
  };
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: state }),
  ).rejects.toThrow('refuse duplicate spend');
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, {
      checkpoint: { ...state, packetId: planHash('foreign') },
    }),
  ).rejects.toThrow('cross-promise evidence checkpoint');
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { freshAt: '2026-12-01T00:00:00.000Z' }),
  ).rejects.toThrow('stale');
  expect(p.requests).toHaveLength(0);
});

it('changed pending knowledge or missing/changed exact extraction/review receipts fail before new calls', async () => {
  const f = fixture(),
    p = provider(f.claims);
  const r = await generateEvidenceLedger(p.api, f.packet, f.input);
  const before = p.requests.length;
  const changed = structuredClone(r.checkpoint);
  changed.pending!.claims[0]!.relation = 'proves money already available for a goal';
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: changed }),
  ).rejects.toThrow('exact returned extraction receipt');
  const noReview = structuredClone(r.checkpoint);
  noReview.calls[1]!.meta = undefined;
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: noReview }),
  ).rejects.toThrow(/exact paid (?:review receipt|response contract)/);
  const badReview = structuredClone(r.checkpoint);
  badReview.calls[1]!.data = { packetId: f.packet.id, pendingId: planHash('stale'), claims: [] };
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: badReview }),
  ).rejects.toThrow('exact paid review receipt');
  expect(p.requests).toHaveLength(before);
});

it('a cached below-coverage ledger remains an honest failure on every resume', async () => {
  const f = fixture(),
    p = provider(f.claims, { rejectLast: true });
  let state: EvidenceAuthoringCheckpoint | undefined;
  try {
    await generateEvidenceLedger(p.api, f.packet, f.input);
  } catch (error) {
    expect(error).toBeInstanceOf(EvidenceAuthoringError);
    state = (error as EvidenceAuthoringError).checkpoint;
  }
  expect(state?.ledger).toBeDefined();
  expect(authorizedFactClaims(state!.ledger!)).toHaveLength(3);
  const before = p.requests.length;
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: state }),
  ).rejects.toThrow('Insufficient supported explanatory knowledge');
  expect(p.requests).toHaveLength(before);
});

it('returned extraction reuse requires its exact accounted metadata even before pending was checkpointed', async () => {
  const f = fixture(),
    p = provider(f.claims);
  const state: EvidenceAuthoringCheckpoint = {
    version: 'evidence-authoring-checkpoint@1',
    packetId: f.packet.id,
    calls: [
      {
        id: planHash({ packetId: f.packet.id, ordinal: 0, kind: 'EXTRACT' }),
        kind: 'EXTRACT',
        status: 'RETURNED',
        data: { claims: f.claims },
      },
    ],
  };
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: state }),
  ).rejects.toThrow();
  expect(p.requests).toHaveLength(0);
  const changed = structuredClone(state);
  changed.calls[0]!.meta = {
    provider: 'fixture',
    model: 'fixture',
    promptVersion: 'unrelated-paid-task',
    timestamp: '2026-10-08T00:00:02.000Z',
  };
  await expect(
    generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: changed }),
  ).rejects.toThrow();
  expect(p.requests).toHaveLength(0);
});

it('a paid malformed JSON extraction is retained and uses only its bounded replacement attempt', async () => {
  const f = fixture(),
    p = provider(f.claims, { badJsonFirst: true }),
    capture = snapshots();
  const r = await generateEvidenceLedger(p.api, f.packet, f.input, { ...capture });
  expect(p.requests).toHaveLength(3);
  expect(r.checkpoint.calls[0]!.status).toBe('FAILED');
  expect(r.checkpoint.calls[0]!.meta?.estimatedCostUsd).toBe(0.001);
  expect(r.checkpoint.calls[1]!.kind).toBe('EXTRACT');
  expect(r.checkpoint.calls[2]!.kind).toBe('REVIEW');
});

it('unknown checkpoint call kinds or statuses cannot evade the bounded paid lifecycle', async () => {
  const f = fixture(),
    p = provider(f.claims);
  for (const [kind, status] of [
    ['UNREGISTERED', 'FAILED'],
    ['EXTRACT', 'UNKNOWN'],
  ] as const) {
    const state = {
      version: 'evidence-authoring-checkpoint@1',
      packetId: f.packet.id,
      calls: [{ id: planHash({ packetId: f.packet.id, ordinal: 0, kind }), kind, status }],
    } as unknown as EvidenceAuthoringCheckpoint;
    await expect(
      generateEvidenceLedger(p.api, f.packet, f.input, { checkpoint: state }),
    ).rejects.toThrow();
    expect(p.requests).toHaveLength(0);
  }
});
