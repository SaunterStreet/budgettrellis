import { expect, it, vi } from 'vitest';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-semantic-realization.json';
import {
  generateBrief,
  generateContentPlan,
  readContentPlan,
  writeArticleFromPlan,
  articlePlanIssues,
} from './index';
import { planHash } from './plan-contract';
import { readNarrativeCheckpoint, type NarrativeCheckpoint } from './narrative-writer';
import {
  buildEvidencePacket,
  createPendingFactLedger,
  sealFactLedger,
  evidenceTextHash,
  FACT_LEDGER_REVIEW_PROMPT,
  type FactClaimInput,
} from './evidence';

const withheld = 'SOURCE_CORPUS_CONTEXT_NOT_SENT_TO_PROSE';
/** Exact retained positive calculation/prose; synthetic evidence exercises
 * lifecycle and projection, never an assertion of live/human semantic quality. */
async function fixture(
  options: { rejectMain?: boolean; badAssessment?: boolean; amountAlways?: boolean } = {},
) {
  const old = readContentPlan(incident.plan),
    promise = old.readerPromise!;
  const quote =
    'A savings target describes the amount chosen for a stated purpose. A chosen timeframe describes when the reader wants to reach that target. A planned contribution does not establish money already available. A personal annotation can identify what a target covers.';
  const text = `${withheld}. ${quote} Additional unrelated source context stays outside the prose projection.`;
  const sourceStart = text.indexOf(quote),
    sourceEnd = sourceStart + quote.length;
  const packet = buildEvidencePacket(
    [
      {
        url: 'https://www.consumerfinance.gov/synthetic-narrative-fixture/',
        title: 'Synthetic narrative evidence',
        authority: 'GOVERNMENT',
        authorityIdentity: 'Synthetic unit authority',
        retrievedAt: '2026-10-08T00:00:00.000Z',
        expiresAt: '2026-11-07T00:00:00.000Z',
        bodySha256: evidenceTextHash(`synthetic:${text}`),
        textSha256: evidenceTextHash(text),
        text,
        scopeTags: ['savings targets'],
        excerpts: [{ text: quote, sourceStart, sourceEnd, sha256: evidenceTextHash(quote) }],
      },
    ],
    { promiseId: promise.id, topicInputHash: promise.inputHash },
    { sealedAt: '2026-10-08T00:00:01.000Z' },
  );
  const ref = { sourceId: packet.sources[0]!.id, excerptId: packet.sources[0]!.excerpts[0]!.id };
  const claims: FactClaimInput[] = [
    {
      entity: 'Savings target',
      relation: 'is the amount chosen for a stated purpose',
      object: 'chosen amount',
      scope: 'Reader-selected savings target',
      condition: null,
      temporalRoles: ['TARGET', 'PERSONAL_INPUT'],
      modality: 'DEFINITION',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Chosen timeframe',
      relation: 'describes when the reader wants to reach the target',
      object: 'chosen deadline',
      scope: 'Reader-selected savings timeframe',
      condition: null,
      temporalRoles: ['PERSONAL_INPUT'],
      modality: 'DEFINITION',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Planned contribution',
      relation: 'does not establish money already available',
      object: 'available funds',
      scope: 'Planning intention versus available cash',
      condition: null,
      temporalRoles: ['PLANNED', 'AVAILABLE'],
      modality: 'QUALIFIED_FACT',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Personal annotation',
      relation: 'can identify what a target covers',
      object: 'chosen target scope',
      scope: 'Reader-owned annotation',
      condition: null,
      temporalRoles: ['PERSONAL_INPUT'],
      modality: 'QUALIFIED_FACT',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
  ];
  const pending = createPendingFactLedger(claims, packet),
    ledger = sealFactLedger(pending, {
      data: {
        packetId: packet.id,
        pendingId: pending.id,
        claims: pending.claims.map((c) => ({
          claimId: c.id,
          verdict: 'SUPPORTED',
          support: c.origin.kind === 'EXTERNAL' ? c.origin.excerpts : [],
          reason: null,
        })),
      },
      meta: {
        provider: 'fixture',
        model: 'fixture',
        promptVersion: FACT_LEDGER_REVIEW_PROMPT,
        timestamp: '2026-10-08T00:00:02.000Z',
      },
    });
  const requests: TextGenerationRequest[] = [];
  let mainRejected = false;
  const copy: Record<string, string> = {
    opening:
      'Choose the amount you want to save for your telescope and the timeframe for reaching it. The worked calculation pairs a target with that timeframe; your own purchase scope and funds remain personal inputs to review before using its result.',
    'section-0': incident.narrative['section-0'][0]!,
    'section-1': incident.narrative['section-1'][0]!,
    'section-2': incident.narrative['section-2'][0]!,
  };
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Evidence prose must retain structured receipts.');
    },
    generateStructured: async <T>(r: TextGenerationRequest) => {
      requests.push(r);
      const p = JSON.parse(r.prompt),
        meta = {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: '2026-10-08T00:00:03.000Z',
          estimatedCostUsd: 0.001,
        };
      if (r.task === 'brief.generate')
        return {
          data: {
            centralUtilityName: old.briefSnapshot.contentPackage!.centralUtilityName,
            calculationRequests: old.briefSnapshot.calculationRequests,
          } as T,
          meta,
        };
      if (r.task === 'brief.source-review') return { data: { issue: null } as T, meta };
      expect(p.authoritativeResponseSchema).toEqual(r.schemaHint);
      if (r.promptVersion === 'article-evidence-realization@1') {
        expect(r.prompt).not.toContain(withheld);
        expect(p.evidencePacket).toBeUndefined();
        const ids = p.claimGraph.authorizedClaimViews.slice(0, 4).map((c: { id: string }) => c.id);
        return {
          data: {
            paragraphs: p.requestedParagraphs.map((s: { id: string }) => {
              let text = copy[s.id]!;
              if (mainRejected && s.id === 'section-1')
                text = text.replace(
                  'The months field sets how long you give yourself.',
                  'The months entry records the timeframe you personally selected.',
                );
              if (options.amountAlways && s.id === 'opening')
                text += ' Imagine adding a fifteen-dollar purchase to the target.';
              return {
                id: s.id,
                sentences: [
                  ...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text),
                ].map((x) => ({ text: x.segment.trim(), claimIds: ids, personalAction: null })),
              };
            }),
          } as T,
          meta,
        };
      }
      if (r.promptVersion !== 'article-evidence-review@1')
        throw Error(`Unexpected task ${r.promptVersion}`);
      const out = structuredClone(p.reviewShape);
      if (options.badAssessment) {
        for (const q of out.paragraphs) for (const s of q.sentences) delete s.assessment;
      }
      if (options.rejectMain && !mainRejected) {
        const main = out.paragraphs.find((q: { id: string }) => q.id === 'section-1');
        if (main) {
          main.sentences[0].supported = false;
          main.sentences[0].assessment = 'OVERSTATED';
          main.sentences[0].reason = 'The fixture requires local revision of this exact passage.';
          mainRejected = true;
        }
      }
      return { data: out as T, meta };
    },
  };
  const vars = {
    readerPromise: promise,
    topicTitle: old.topicTitle,
    notes: promise.topicSnapshot.notes,
    primaryKeyword: promise.topicSnapshot.primaryKeyword,
    categoryName: 'Household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'CALCULATION',
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3' as const,
    evidencePacket: packet,
    factLedger: ledger,
    internalLinks: [],
  };
  const { brief } = await generateBrief(provider, project, vars);
  const { plan } = await generateContentPlan(provider, {
    ...old.owner,
    readerPromise: promise,
    topicTitle: old.topicTitle,
    brief,
    internalLinks: [],
  });
  return { old, plan, provider, requests, copy, packet };
}

it('full normal planner → evidence writer → classified critic → code-owned assembly retains math and supports zero-call replay', async () => {
  const f = await fixture(),
    before = JSON.stringify(f.plan),
    r = await writeArticleFromPlan(f.provider, f.plan);
  expect(f.requests.map((q) => q.promptVersion)).toEqual([
    'brief-evidence-source-design@1',
    'source-utility-review@evidence1',
    'article-evidence-realization@1',
    'article-evidence-review@1',
  ]);
  expect(articlePlanIssues({ id: f.plan.owner.articleId, content: r.content })).toEqual([]);
  expect(r.article.blocks.find((b) => b.type === 'example')).toMatchObject({
    ...f.old.objects[0]!.block,
    sourceObjectId: f.plan.objects[0]!.id,
  });
  expect(
    r.narrativeCheckpoint!.calls[1]!.semanticReview!.paragraphs.every((p) =>
      p.sentences.every((s) => s.assessment === 'SUPPORTED'),
    ),
  ).toBe(true);
  const writing = JSON.parse(f.requests[2]!.prompt);
  expect(writing.requestedParagraphs[0].sectionEvidence).toHaveLength(2);
  expect(
    writing.requestedParagraphs
      .slice(1)
      .every((p: { sectionEvidence: unknown[] }) => p.sectionEvidence.length <= 6),
  ).toBe(true);
  expect(
    writing.claimGraph.authorizedClaimViews.some(
      (c: { actor: string }) => c.actor === 'EXTERNAL_SOURCE',
    ),
  ).toBe(true);
  expect(readNarrativeCheckpoint(r.narrativeCheckpoint, f.plan)).toEqual(r.narrativeCheckpoint);
  const replay = await writeArticleFromPlan(f.provider, f.plan, {
    checkpoint: r.narrativeCheckpoint,
  });
  expect(replay.article).toEqual(r.article);
  expect(f.requests).toHaveLength(4);
  expect(JSON.stringify(f.plan)).toBe(before);
});

it('failed exact passage is locally repaired while accepted neighboring prose and receipts remain immutable', async () => {
  const f = await fixture({ rejectMain: true }),
    r = await writeArticleFromPlan(f.provider, f.plan);
  expect(f.requests.map((q) => q.promptVersion)).toEqual([
    'brief-evidence-source-design@1',
    'source-utility-review@evidence1',
    'article-evidence-realization@1',
    'article-evidence-review@1',
    'article-evidence-realization@1',
    'article-evidence-review@1',
  ]);
  expect(
    JSON.parse(f.requests[4]!.prompt).requestedParagraphs.map((p: { id: string }) => p.id),
  ).toEqual(['section-1']);
  expect(r.narrativeCheckpoint!.valid['section-0']).toEqual([f.copy['section-0']]);
  expect(r.narrativeCheckpoint!.valid['section-2']).toEqual([f.copy['section-2']]);
  expect(r.narrativeCheckpoint!.valid['section-1']![0]).toContain(
    'timeframe you personally selected',
  );
  expect(
    r.narrativeCheckpoint!.calls[1]!.semanticReview!.paragraphs.find((p) => p.id === 'section-1')!
      .sentences[0]!.assessment,
  ).toBe('OVERSTATED');
});

it('every evidence sentence requires classified, consistent exact-current-copy review; forged approvals fail', async () => {
  const f = await fixture(),
    r = await writeArticleFromPlan(f.provider, f.plan);
  for (const mutate of [
    (c: NarrativeCheckpoint) => {
      delete c.calls[1]!.semanticReview!.paragraphs[0]!.sentences[0]!.assessment;
    },
    (c: NarrativeCheckpoint) => {
      c.calls[1]!.semanticReview!.paragraphs[0]!.sentences[0]!.assessment = 'OVERSTATED';
    },
    (c: NarrativeCheckpoint) => {
      c.calls[1]!.semanticReview!.paragraphs[0]!.sentences[0]!.sentenceId =
        planHash('foreign-sentence');
    },
    (c: NarrativeCheckpoint) => {
      c.calls[0]!.semanticDraft!.paragraphs[0]!.sentences[0]!.claimIds = [
        planHash('foreign-ledger-claim'),
      ];
    },
    (c: NarrativeCheckpoint) => {
      c.skeletonId = planHash('stale-plan');
    },
  ]) {
    const changed = structuredClone(r.narrativeCheckpoint!);
    mutate(changed);
    expect(() => readNarrativeCheckpoint(changed, f.plan)).toThrow();
  }
  expect(f.requests).toHaveLength(4);
});

it('unclassified paid critic output cannot become accepted prose through schema retry', async () => {
  const f = await fixture({ badAssessment: true });
  await expect(writeArticleFromPlan(f.provider, f.plan)).rejects.toThrow(
    /review schema bound exhausted/,
  );
  expect(f.requests.filter((r) => r.promptVersion === 'article-evidence-review@1')).toHaveLength(2);
});

it('the retained spelled-out money incident remains a hard failure under evidence authoring', async () => {
  const f = await fixture({ amountAlways: true });
  await expect(writeArticleFromPlan(f.provider, f.plan)).rejects.toThrow(/exhausted/);
  expect(
    f.requests.filter((r) => r.promptVersion === 'article-evidence-realization@1'),
  ).toHaveLength(3);
});

it('expired evidence remains historically sealed but blocks a fresh writer before any provider call or checkpoint write', async () => {
  const f = await fixture(),
    before = JSON.stringify(f.plan),
    saves = vi.fn();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-07T00:00:00.000Z'));
  try {
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    await expect(writeArticleFromPlan(f.provider, f.plan, { onCheckpoint: saves })).rejects.toThrow(
      /stale/,
    );
    expect(f.requests).toHaveLength(2);
    expect(saves).not.toHaveBeenCalled();
    expect(JSON.stringify(f.plan)).toBe(before);
  } finally {
    vi.useRealTimers();
  }
});

it('an exact pending review checkpoint cannot start a new critic after evidence expires', async () => {
  const f = await fixture();
  let pending: NarrativeCheckpoint | undefined;
  await expect(
    writeArticleFromPlan(f.provider, f.plan, {
      onCheckpoint: async (checkpoint) => {
        if (Object.keys(checkpoint.pendingReview ?? {}).length) {
          pending = structuredClone(checkpoint);
          throw Error('STOP_AT_PENDING_EXACT_REVIEW');
        }
      },
    }),
  ).rejects.toThrow('STOP_AT_PENDING_EXACT_REVIEW');
  expect(f.requests).toHaveLength(3);
  expect(readNarrativeCheckpoint(pending, f.plan)).toEqual(pending);
  const before = JSON.stringify(pending),
    saves = vi.fn();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-07T00:00:00.001Z'));
  try {
    await expect(
      writeArticleFromPlan(f.provider, f.plan, { checkpoint: pending, onCheckpoint: saves }),
    ).rejects.toThrow(/stale/);
    expect(f.requests).toHaveLength(3);
    expect(
      f.requests.filter((request) => request.promptVersion === 'article-evidence-review@1'),
    ).toHaveLength(0);
    expect(saves).not.toHaveBeenCalled();
    expect(JSON.stringify(pending)).toBe(before);
  } finally {
    vi.useRealTimers();
  }
});

it('freshness is checked again between a paid draft and its critic, preserving the exact paid draft receipt', async () => {
  const f = await fixture();
  let pending: NarrativeCheckpoint | undefined;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-08T00:00:03.000Z'));
  try {
    await expect(
      writeArticleFromPlan(f.provider, f.plan, {
        onCheckpoint: async (checkpoint) => {
          if (Object.keys(checkpoint.pendingReview ?? {}).length) {
            pending = structuredClone(checkpoint);
            vi.setSystemTime(new Date('2026-11-07T00:00:00.000Z'));
          }
        },
      }),
    ).rejects.toThrow(/stale/);
    expect(f.requests).toHaveLength(3);
    expect(pending!.calls[0]!.status).toBe('RETURNED');
    expect(pending!.calls[0]!.meta).toBeDefined();
    expect(readNarrativeCheckpoint(pending, f.plan)).toEqual(pending);
  } finally {
    vi.useRealTimers();
  }
});

it('fully reviewed completed replay remains zero-call after evidence expires', async () => {
  const f = await fixture(),
    written = await writeArticleFromPlan(f.provider, f.plan);
  const beforePlan = JSON.stringify(f.plan),
    beforeCheckpoint = JSON.stringify(written.narrativeCheckpoint);
  const saves = vi.fn();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
  try {
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    expect(readNarrativeCheckpoint(written.narrativeCheckpoint, f.plan)).toEqual(
      written.narrativeCheckpoint,
    );
    const replay = await writeArticleFromPlan(f.provider, f.plan, {
      checkpoint: written.narrativeCheckpoint,
      onCheckpoint: saves,
    });
    expect(replay.article).toEqual(written.article);
    expect(f.requests).toHaveLength(4);
    expect(saves).not.toHaveBeenCalled();
    expect(JSON.stringify(f.plan)).toBe(beforePlan);
    expect(JSON.stringify(written.narrativeCheckpoint)).toBe(beforeCheckpoint);
  } finally {
    vi.useRealTimers();
  }
});
