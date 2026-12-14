import { expect, it } from 'vitest';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-semantic-realization.json';
import { generateBrief, generateContentPlan, readContentPlan, assessPlanPromise } from './index';
import { planHash } from './plan-contract';
import { buildPlanningCatalog } from './plan-catalog';
import { designCases } from './fixtures/designed-package';
import type { BriefVariables } from './prompts';
import {
  buildEvidencePacket,
  evidenceTextHash,
  createPendingFactLedger,
  sealFactLedger,
  authorizedFactClaims,
  FACT_LEDGER_REVIEW_PROMPT,
  type FactClaimInput,
} from './evidence';

/** Synthetic evidence exercises the normal planning lifecycle, not research
 * truth or provider/human article quality. The calculation source is retained. */
function fixture(retainedSourceChars = 0) {
  const old = readContentPlan(incident.plan),
    promise = old.readerPromise!;
  const text =
    'A savings target is an amount the reader chooses for a stated purpose. A planned contribution is an intention, not confirmation of available funds. A selected timeframe describes when the reader wants to reach that target. A personal annotation can identify which purchase scope a target covers.';
  const corpusMarker = 'UNQUOTED_SOURCE_BODY_RETAINED_FOR_BINDING_ONLY',
    sourceText = retainedSourceChars
      ? (text + corpusMarker).padEnd(retainedSourceChars / 4, ' ')
      : text;
  const packet = buildEvidencePacket(
    Array.from({ length: retainedSourceChars ? 4 : 1 }, (_, i) => ({
      url: `https://www.consumerfinance.gov/synthetic-planning-fixture/${i}/`,
      title: 'Synthetic planning evidence',
      authority: 'GOVERNMENT',
      authorityIdentity: 'Synthetic unit authority',
      retrievedAt: '2026-10-08T00:00:00.000Z',
      expiresAt: '2026-11-07T00:00:00.000Z',
      bodySha256: evidenceTextHash(`synthetic:${sourceText}`),
      textSha256: evidenceTextHash(sourceText),
      text: sourceText,
      scopeTags: ['savings goals'],
      excerpts: [{ text, sourceStart: 0, sourceEnd: text.length, sha256: evidenceTextHash(text) }],
    })),
    { promiseId: promise.id, topicInputHash: promise.inputHash },
    { sealedAt: '2026-10-08T00:00:01.000Z' },
  );
  const ref = { sourceId: packet.sources[0]!.id, excerptId: packet.sources[0]!.excerpts[0]!.id };
  const claims: FactClaimInput[] = [
    {
      entity: 'Savings target',
      relation: 'is an amount selected for a stated personal purpose',
      object: 'reader-selected amount',
      scope: 'Reader-owned savings target',
      condition: null,
      temporalRoles: ['TARGET', 'PERSONAL_INPUT'],
      modality: 'DEFINITION',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Planned contribution',
      relation: 'does not establish confirmed available funds',
      object: 'available funds',
      scope: 'Planning intention versus funds availability',
      condition: null,
      temporalRoles: ['PLANNED', 'AVAILABLE'],
      modality: 'QUALIFIED_FACT',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Selected timeframe',
      relation: 'describes when the reader wants to reach the target',
      object: 'chosen target deadline',
      scope: 'Reader-selected savings timeframe',
      condition: null,
      temporalRoles: ['PERSONAL_INPUT'],
      modality: 'DEFINITION',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
    {
      entity: 'Personal annotation',
      relation: 'can identify which purchase scope the selected target covers',
      object: 'purchase scope',
      scope: 'Reader-owned target annotation',
      condition: null,
      temporalRoles: ['PERSONAL_INPUT'],
      modality: 'QUALIFIED_FACT',
      origin: { kind: 'EXTERNAL', excerpts: [ref] },
    },
  ];
  const pending = createPendingFactLedger(claims, packet);
  const ledger = sealFactLedger(pending, {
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
  const vars: BriefVariables = {
    readerPromise: promise,
    topicTitle: old.topicTitle,
    primaryKeyword: promise.topicSnapshot.primaryKeyword,
    notes: promise.topicSnapshot.notes,
    categoryName: 'Household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'CALCULATION',
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
    evidencePacket: packet,
    factLedger: ledger,
    internalLinks: [],
  };
  const raw = {
    centralUtilityName: old.briefSnapshot.contentPackage!.centralUtilityName,
    calculationRequests: old.briefSnapshot.calculationRequests,
  };
  const requests: TextGenerationRequest[] = [];
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Unexpected text call');
    },
    generateStructured: async <T>(r: TextGenerationRequest) => {
      requests.push(r);
      if (!['brief.generate', 'brief.source-review'].includes(r.task))
        throw Error(`Unexpected paid task ${r.task}`);
      return {
        data: (r.task === 'brief.source-review' ? { issue: null } : structuredClone(raw)) as T,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: '2026-10-08T00:00:03.000Z',
        },
      };
    },
  };
  return { old, promise, packet, ledger, vars, raw, provider, requests, corpusMarker };
}

it('acquired evidence → reviewed ledger → normal brief → ordinary sealed source plan preserves exact utility/math/history', async () => {
  const f = fixture(),
    before = JSON.stringify(f.old);
  const { brief } = await generateBrief(f.provider, project, f.vars);
  expect(brief.contentPackage!.narrativeComposition).toBe('evidence-first@1');
  expect(brief.contentPackage!.narrativeOutput).toBeUndefined();
  expect(brief.contentPackage!.evidencePacket).toEqual(f.packet);
  expect(brief.contentPackage!.factLedger).toEqual(f.ledger);
  const facts = brief.contentPackage!.semanticClaims!.claims.filter(
    (c) => c.relation === 'EVIDENCED_RELATION',
  );
  expect(facts).toHaveLength(4);
  expect(facts.map((c) => (c.binding.exact as { claim: { id: string } }).claim.id)).toEqual(
    authorizedFactClaims(f.ledger).map((c) => c.id),
  );
  const context = {
    ...f.old.owner,
    readerPromise: f.promise,
    topicTitle: f.old.topicTitle,
    brief,
    internalLinks: [],
  };
  const { plan } = await generateContentPlan(f.provider, context);
  expect(assessPlanPromise(plan).state).toBe('FULFILLED');
  expect(plan.objects[0]!.block).toEqual(f.old.objects[0]!.block);
  expect(plan.objects[0]!.sourceSections).toEqual([1]);
  expect(readContentPlan(plan)).toEqual(plan);
  expect(
    buildPlanningCatalog({ ...context, brief: plan.briefSnapshot }, 7).entries.map((e) => e.id),
  ).toEqual(plan.selection!.objectIds);
  expect(f.requests).toHaveLength(2);
  expect(f.requests[0]!.promptVersion).toBe('brief-evidence-source-design@1');
  expect(f.requests[1]!.promptVersion).toBe('source-utility-review@evidence1');
  expect(readContentPlan(f.old)).toEqual(f.old);
  expect(JSON.stringify(f.old)).toBe(before);
  expect(plan.id).not.toBe(f.old.id);
});

it('changed source/knowledge/authorized subset/owner and seals cannot be accepted as the original plan', async () => {
  const f = fixture(),
    { brief } = await generateBrief(f.provider, project, f.vars);
  const { plan } = await generateContentPlan(f.provider, {
    ...f.old.owner,
    readerPromise: f.promise,
    topicTitle: f.old.topicTitle,
    brief,
    internalLinks: [],
  });
  for (const mutate of [
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.evidencePacket!.sources[0]!.excerpts[0]!.text =
        'Forged earmarked goal funds relationship.';
    },
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.factLedger!.pending.claims[0]!.relation =
        'proves a reader has available funds';
    },
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.factLedger!.authorizedClaimIds[0] = planHash('foreign-claim');
    },
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.evidencePacket!.owner.promiseId = planHash('foreign-promise');
    },
    (p: typeof plan) => {
      p.owner.articleId = 'cross-article';
    },
    (p: typeof plan) => {
      p.objects[0]!.sourceSections = [2];
    },
  ]) {
    const changed = structuredClone(plan);
    mutate(changed);
    expect(() => readContentPlan(changed)).toThrow();
  }
});

it('four full retained source bodies use their bounded evidence storage, remain sealed and never enter the paid planning prompt', async () => {
  const f = fixture(80000),
    { brief } = await generateBrief(f.provider, project, f.vars),
    context = {
      ...f.old.owner,
      readerPromise: f.promise,
      topicTitle: f.old.topicTitle,
      brief,
      internalLinks: [],
    };
  expect(f.packet.sources.reduce((n, s) => n + s.text.length, 0)).toBe(80000);
  expect(JSON.stringify(brief).length).toBeGreaterThan(24000);
  expect(f.requests.every((r) => !r.prompt.includes(f.corpusMarker))).toBe(true);
  const { plan } = await generateContentPlan(f.provider, context);
  expect(f.requests).toHaveLength(2);
  expect(plan.owner.briefIdentity).toBe(planHash(brief));
  expect(plan.briefSnapshot.contentPackage!.evidencePacket).toEqual(f.packet);
  expect(plan.objects[0]!.block).toEqual(f.old.objects[0]!.block);
  expect(readContentPlan(plan)).toEqual(plan);
  const changed = structuredClone(plan),
    unquoted = changed.briefSnapshot.contentPackage!.evidencePacket!.sources[3]!;
  unquoted.text = unquoted.text.slice(0, -1) + 'X';
  expect(() => readContentPlan(changed)).toThrow();
  const changedInput = structuredClone(context);
  changedInput.brief.contentPackage!.evidencePacket!.sources[0]!.text += 'X';
  expect(() => buildPlanningCatalog(changedInput, 7)).toThrow();
});

it('separating evidence storage does not expand canonical copy or historical planning capacity', async () => {
  const f = fixture(80000),
    { brief } = await generateBrief(f.provider, project, f.vars),
    context = {
      ...f.old.owner,
      readerPromise: f.promise,
      topicTitle: f.old.topicTitle,
      brief: { ...brief, angle: 'Canonical planning copy '.repeat(1100) },
      internalLinks: [],
    };
  expect(() => buildPlanningCatalog(context, 7)).toThrow('Brief exceeds bounded plan context');
  expect(() =>
    buildPlanningCatalog(
      {
        ...context,
        brief: { ...f.old.briefSnapshot, angle: context.brief.angle },
      },
      7,
    ),
  ).toThrow('Brief exceeds bounded plan context');
  expect(readContentPlan(f.old)).toEqual(f.old);
});

it('provider metadata cannot inject retrieval/review authority into the flat source-only response', async () => {
  const f = fixture();
  for (const key of [
    'evidencePacket',
    'factLedger',
    'semanticClaims',
    'narrativeComposition',
    'authoringVersion',
  ]) {
    const provider = {
      ...f.provider,
      generateStructured: async <T>(r: TextGenerationRequest) => ({
        data: {
          ...f.raw,
          [key]: key === 'evidencePacket' ? f.packet : key === 'factLedger' ? f.ledger : 'forged',
        } as T,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: '2026-10-08T00:00:03.000Z',
        },
      }),
    };
    await expect(generateBrief(provider, project, f.vars)).rejects.toThrow('Brief source response');
  }
});

it('full legacy brief metadata is stripped when no acquired caller evidence is supplied', async () => {
  const f = fixture(),
    d = designCases.categories(),
    raw = structuredClone(d.context.brief);
  raw.contentPackage!.evidencePacket = f.packet;
  raw.contentPackage!.factLedger = f.ledger;
  raw.contentPackage!.narrativeComposition = 'evidence-first@1';
  const provider = {
    ...f.provider,
    generateStructured: async <T>(r: TextGenerationRequest) => ({
      data: raw as T,
      meta: {
        provider: 'fixture',
        model: 'fixture',
        promptVersion: r.promptVersion,
        timestamp: '2026-10-08T00:00:03.000Z',
      },
    }),
  };
  const { brief } = await generateBrief(provider, project, {
    ...f.vars,
    readerPromise: d.promise,
    topicTitle: d.context.topicTitle,
    authoringVersion: 'article-skeleton@1',
    evidencePacket: undefined,
    factLedger: undefined,
  });
  expect(brief.contentPackage!.evidencePacket).toBeUndefined();
  expect(brief.contentPackage!.factLedger).toBeUndefined();
  expect(brief.contentPackage!.narrativeComposition).not.toBe('evidence-first@1');
  expect(brief.contentPackage!.authoringVersion).toBe('article-skeleton@1');
});
