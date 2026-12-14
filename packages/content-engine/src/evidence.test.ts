import { expect, it } from 'vitest';
import type { TextGenerationResult } from '@budgettrellis/ai';
import { planHash } from './plan-contract';
import { readContentPlan } from './content-plan';
import legacy from './fixtures/development-plain23-entry-context.json';
import {
  buildEvidencePacket,
  verifyEvidencePacket,
  createPendingFactLedger,
  ledgerReviewRequest,
  sealFactLedger,
  verifyFactLedger,
  authorizedFactClaims,
  evidenceTextHash,
  validateLedgerReview,
  FACT_LEDGER_REVIEW_PROMPT,
  type FactClaimInput,
  type EvidenceSourceInput,
  type FactLedgerReview,
} from './evidence';

/** Synthetic unit evidence, never a claimed live citation or article input. */
function fixture() {
  const owner = { promiseId: planHash('promise-one'), topicInputHash: planHash('topic-one') };
  const text =
    'Synthetic context before the relevant paragraph. A statement records transactions for its stated period. A statement does not, by itself, establish the amount earmarked for a personal savings goal. Synthetic context after the paragraph.';
  const sourceStart = text.indexOf('A statement records');
  const sourceEnd = text.indexOf(' Synthetic context after');
  const excerpt = text.slice(sourceStart, sourceEnd);
  const source: EvidenceSourceInput = {
    url: 'https://www.consumerfinance.gov/synthetic-binding-fixture/',
    title: 'Synthetic transaction evidence fixture',
    authority: 'GOVERNMENT',
    authorityIdentity: 'Synthetic test authority metadata',
    retrievedAt: '2026-10-08T00:00:00.000Z',
    expiresAt: '2026-11-07T00:00:00.000Z',
    freshness: 'EVERGREEN',
    bodySha256: evidenceTextHash(`Synthetic HTML: ${text}`),
    textSha256: evidenceTextHash(text),
    text,
    scopeTags: ['statements', 'transactions'],
    excerpts: [{ text: excerpt, sourceStart, sourceEnd, sha256: evidenceTextHash(excerpt) }],
  };
  const packet = buildEvidencePacket([source], owner, { sealedAt: '2026-10-08T00:00:01.000Z' });
  const claim: FactClaimInput = {
    entity: 'Statement',
    relation: 'records transactions for its stated period',
    object: 'transactions',
    scope: 'The statement and its stated period',
    condition: null,
    temporalRoles: ['RECORDED'],
    modality: 'QUALIFIED_FACT',
    origin: {
      kind: 'EXTERNAL',
      excerpts: [
        { sourceId: packet.sources[0]!.id, excerptId: packet.sources[0]!.excerpts[0]!.id },
      ],
    },
  };
  const pending = createPendingFactLedger([claim], packet);
  const review: FactLedgerReview = {
    packetId: packet.id,
    pendingId: pending.id,
    claims: pending.claims.map((c) => ({
      claimId: c.id,
      verdict: 'SUPPORTED',
      support: c.origin.kind === 'EXTERNAL' ? c.origin.excerpts : [],
      reason: null,
    })),
  };
  const receipt: TextGenerationResult<FactLedgerReview> = {
    data: review,
    meta: {
      provider: 'fixture',
      model: 'fixture',
      promptVersion: FACT_LEDGER_REVIEW_PROMPT,
      timestamp: '2026-10-08T00:00:02.000Z',
      inputTokens: 123,
      outputTokens: 45,
      estimatedCostUsd: 0.0001,
    },
  };
  return { owner, source, packet, claim, pending, receipt };
}

it('preserves complete exact evidence/qualifiers and independently reviewed authorized relations', () => {
  const f = fixture();
  expect(verifyEvidencePacket(f.packet, f.owner)).toEqual(f.packet);
  const request = ledgerReviewRequest(f.packet, f.pending);
  const body = JSON.parse(request.prompt);
  expect(body.evidencePacket.sources[0].excerpts[0].text).toContain('does not, by itself');
  expect(body.evidencePacket.sources[0].text).toContain('Synthetic context before');
  expect(body.pendingLedger.claims[0]).toEqual(f.pending.claims[0]);
  const ledger = sealFactLedger(f.pending, f.receipt);
  expect(verifyFactLedger(ledger, f.packet, f.owner)).toEqual(ledger);
  expect(authorizedFactClaims(ledger)).toEqual(f.pending.claims);
});

it('cross-promise, changed source, URL, authority, retrieval and range/hash forgeries fail', () => {
  const f = fixture();
  expect(() =>
    verifyEvidencePacket(f.packet, { ...f.owner, promiseId: planHash('foreign') }),
  ).toThrow(/Cross-promise/);
  for (const change of [
    (p: typeof f.packet) => (p.sources[0]!.text += ' Invented capability.'),
    (p: typeof f.packet) => (p.sources[0]!.url = 'https://example.org/foreign'),
    (p: typeof f.packet) => (p.sources[0]!.authority = 'OFFICIAL'),
    (p: typeof f.packet) => (p.sources[0]!.authorityIdentity = 'Foreign authority'),
    (p: typeof f.packet) => (p.sources[0]!.retrievedAt = '2026-10-07T00:00:00.000Z'),
    (p: typeof f.packet) => p.sources[0]!.excerpts[0]!.sourceStart++,
    (p: typeof f.packet) =>
      (p.sources[0]!.excerpts[0]!.text = 'The record establishes goal funds.'),
    (p: typeof f.packet) => (p.sources[0]!.excerpts[0]!.sha256 = planHash('forged')),
  ]) {
    const changed = structuredClone(f.packet);
    change(changed);
    expect(() => verifyEvidencePacket(changed, f.owner)).toThrow();
  }
  const injected = { ...f.source, url: 'https://credential:secret@example.org/fixture' };
  expect(() => buildEvidencePacket([injected], f.owner, { sealedAt: f.packet.sealedAt })).toThrow();
});

it('source expiration is enforced for new generation while historical seals reproduce exactly', () => {
  const f = fixture();
  expect(verifyEvidencePacket(f.packet, f.owner)).toEqual(f.packet);
  expect(() =>
    verifyEvidencePacket(f.packet, f.owner, { freshAt: '2026-11-07T00:00:00.000Z' }),
  ).toThrow(/stale/);
  expect(() =>
    verifyEvidencePacket(f.packet, f.owner, { freshAt: '2026-12-01T00:00:00.000Z' }),
  ).toThrow(/stale/);
  const sensitive = { ...f.source, freshness: 'TIME_SENSITIVE' as const };
  expect(() => buildEvidencePacket([sensitive], f.owner, { sealedAt: f.packet.sealedAt })).toThrow(
    /stale evidence/,
  );
  const future = { ...f.source, retrievedAt: '2026-10-08T00:10:00.000Z' };
  expect(() => buildEvidencePacket([future], f.owner, { sealedAt: f.packet.sealedAt })).toThrow();
  const ledger = sealFactLedger(f.pending, f.receipt);
  expect(verifyFactLedger(ledger, f.packet, f.owner)).toEqual(ledger);
  expect(() =>
    verifyFactLedger(ledger, f.packet, f.owner, { freshAt: '2026-12-01T00:00:00.000Z' }),
  ).toThrow(/stale/);
});

it('changed actors/relations/scopes/conditions/states/modality need a new complete review identity', () => {
  const f = fixture();
  for (const change of [
    (c: FactClaimInput) => (c.entity = 'Reader savings goal'),
    (c: FactClaimInput) => (c.relation = 'shows money already earmarked for the personal goal'),
    (c: FactClaimInput) => (c.scope = 'Every personal goal and every period'),
    (c: FactClaimInput) => (c.condition = 'Only if the reader confirms a transfer'),
    (c: FactClaimInput) => (c.temporalRoles = ['AVAILABLE']),
    (c: FactClaimInput) => (c.modality = 'FACT'),
  ]) {
    const claim = structuredClone(f.claim);
    change(claim);
    const pending = createPendingFactLedger([claim], f.packet);
    expect(pending.id).not.toBe(f.pending.id);
    expect(pending.claims[0]!.id).not.toBe(f.pending.claims[0]!.id);
    expect(() => sealFactLedger(pending, f.receipt)).toThrow(/every exact current relation/);
  }
});

it('mentions never prove invented relationships; deterministic dropping preserves complete failed review audit', () => {
  const f = fixture();
  const invented = {
    ...f.claim,
    relation: 'shows money earmarked for the reader\u2019s personal goal',
    object: 'earmarked goal funds',
    temporalRoles: ['AVAILABLE'] as FactClaimInput['temporalRoles'],
  };
  // Binding is deliberately allowed here: only the independent review can
  // assess semantic entailment. The negative verdict must remove authority.
  const pending = createPendingFactLedger([f.claim, invented], f.packet);
  const receipt: TextGenerationResult<FactLedgerReview> = {
    ...f.receipt,
    data: {
      packetId: f.packet.id,
      pendingId: pending.id,
      claims: pending.claims.map((c, i) => ({
        claimId: c.id,
        verdict: i ? 'OVERSTATED' : 'SUPPORTED',
        support: c.origin.kind === 'EXTERNAL' ? c.origin.excerpts : [],
        reason: i
          ? 'Transactions alone do not establish a personal goal earmarking relationship.'
          : null,
      })),
    },
  };
  const ledger = sealFactLedger(pending, receipt);
  expect(ledger.pending.claims).toHaveLength(2);
  expect(ledger.reviewReceipt.review.claims).toHaveLength(2);
  expect(authorizedFactClaims(ledger)).toEqual([pending.claims[0]]);
  expect(verifyFactLedger(ledger, f.packet, f.owner)).toEqual(ledger);
  const forged = structuredClone(ledger);
  forged.authorizedClaimIds.push(pending.claims[1]!.id);
  expect(() => authorizedFactClaims(forged)).toThrow(/authorized fact subset/);
  expect(() => verifyFactLedger(forged, f.packet, f.owner)).toThrow();
});

it('unsupported/contradictory/overstated/uncertain-only knowledge cannot become authorized facts', () => {
  const f = fixture();
  for (const verdict of ['UNSUPPORTED', 'CONTRADICTORY', 'OVERSTATED', 'UNCERTAIN'] as const) {
    const receipt = structuredClone(f.receipt);
    receipt.data.claims[0]!.verdict = verdict;
    receipt.data.claims[0]!.reason =
      'The complete retained source does not entail the declared relationship.';
    expect(() => sealFactLedger(f.pending, receipt)).toThrow(/No supported fact relations/);
  }
});

it('omitted/foreign/duplicate review coverage, invented support and stale receipts cannot seal', () => {
  const f = fixture();
  for (const change of [
    (r: FactLedgerReview) => r.claims.pop(),
    (r: FactLedgerReview) => r.claims.push(structuredClone(r.claims[0]!)),
    (r: FactLedgerReview) => (r.pendingId = planHash('foreign')),
    (r: FactLedgerReview) => (r.packetId = planHash('changed-source')),
    (r: FactLedgerReview) => (r.claims[0]!.claimId = planHash('foreign-claim')),
    (r: FactLedgerReview) => (r.claims[0]!.support[0]!.excerptId = planHash('fake-quote')),
  ]) {
    const review = structuredClone(f.receipt.data);
    change(review);
    expect(() => validateLedgerReview(review, f.pending)).toThrow();
  }
  for (const timestamp of ['2026-10-07T00:00:00.000Z', '2026-11-07T00:00:00.000Z'])
    expect(() =>
      sealFactLedger(f.pending, { ...f.receipt, meta: { ...f.receipt.meta, timestamp } }),
    ).toThrow(/stale or predates/);
  expect(() =>
    sealFactLedger(f.pending, {
      ...f.receipt,
      meta: { ...f.receipt.meta, promptVersion: 'another-review' },
    }),
  ).toThrow();
});

it('foreign evidence and unverified origin types cannot bypass existing source/math/personal compilers', () => {
  const f = fixture();
  const changed = structuredClone(f.claim);
  if (changed.origin.kind !== 'EXTERNAL') throw Error('fixture');
  changed.origin.excerpts[0]!.sourceId = planHash('foreign-source');
  expect(() => createPendingFactLedger([changed], f.packet)).toThrow(/Foreign, forged/);
  expect(() =>
    createPendingFactLedger(
      [{ ...f.claim, origin: { kind: 'PERSONAL', action: 'INPUT', target: 'Available funds' } }],
      f.packet,
    ),
  ).toThrow(/existing certified compiler/);
  expect(() =>
    createPendingFactLedger(
      [
        {
          ...f.claim,
          origin: {
            kind: 'CALCULATION',
            sourceObjectId: planHash('object'),
            checkHash: planHash('check'),
            inputOrResult: 'availableDollars',
          },
        },
      ],
      f.packet,
    ),
  ).toThrow(/existing certified compiler/);
  const newOwner = { ...f.owner, topicInputHash: planHash('different-topic') };
  const packet = buildEvidencePacket([f.source], newOwner, { sealedAt: f.packet.sealedAt });
  const ledger = sealFactLedger(f.pending, f.receipt);
  expect(() => verifyFactLedger(ledger, packet, newOwner)).toThrow(
    /Cross-promise or changed-source/,
  );
});

it('duplicates and oversized research are honest bounded failures', () => {
  const f = fixture();
  expect(() =>
    buildEvidencePacket([f.source, f.source], f.owner, { sealedAt: f.packet.sealedAt }),
  ).toThrow(/bounded unique-source/);
  expect(() => createPendingFactLedger([f.claim, f.claim], f.packet)).toThrow(
    /Duplicate fact relation/,
  );
  const repeatedRole = {
    ...f.claim,
    temporalRoles: ['PLANNED', 'PLANNED'] as FactClaimInput['temporalRoles'],
  };
  expect(() => createPendingFactLedger([repeatedRole], f.packet)).toThrow(
    /Duplicate temporal role/,
  );
});

it('historical packages with no evidence contract retain exact seals and source meaning', () => {
  for (const c of legacy.cases) expect(readContentPlan(c.plan)).toEqual(c.plan);
});
