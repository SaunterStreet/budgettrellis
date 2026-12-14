import { createHash } from 'node:crypto';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type {
  GenerationMetadata,
  TextGenerationRequest,
  TextGenerationResult,
} from '@budgettrellis/ai';
import { planHash, ContentPlanError } from './plan-contract';

/** The packet preserves evidence; the ledger owns the meaning independently
 * reviewed against it. Hash/offset checks prove quotation and scope identity,
 * never natural-language entailment or that a source was actually retrieved.
 * Acquisition and paid review receipts belong to the normal service lifecycle. */
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const utcSchema = z.string().datetime({ offset: false });
export const evidenceOwnerSchema = z
  .object({ promiseId: hashSchema, topicInputHash: hashSchema })
  .strict();
export type EvidenceOwner = z.infer<typeof evidenceOwnerSchema>;
export const evidenceAuthoritySchema = z.enum([
  'GOVERNMENT',
  'NONPROFIT',
  'OFFICIAL',
  'INSTITUTIONAL',
  'RESEARCH',
]);
const evidenceUrlSchema = z
  .string()
  .url()
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Evidence needs an exact HTTPS source URL without embedded credentials.');
export const evidenceExcerptInputSchema = z
  .object({
    text: z.string().min(20).max(4000),
    sourceStart: z.number().int().nonnegative(),
    sourceEnd: z.number().int().positive(),
    sha256: hashSchema,
  })
  .strict();
export const evidenceSourceInputSchema = z
  .object({
    url: evidenceUrlSchema,
    title: z.string().min(3).max(300),
    authority: evidenceAuthoritySchema,
    authorityIdentity: z.string().min(3).max(160),
    retrievedAt: utcSchema,
    expiresAt: utcSchema,
    freshness: z.enum(['EVERGREEN', 'TIME_SENSITIVE']).default('EVERGREEN'),
    bodySha256: hashSchema,
    textSha256: hashSchema,
    text: z.string().min(20).max(30000),
    scopeTags: z.array(z.string().min(2).max(100)).min(1).max(12),
    excerpts: z.array(evidenceExcerptInputSchema).min(1).max(4),
  })
  .strict();
export type EvidenceSourceInput = z.input<typeof evidenceSourceInputSchema>;
const evidenceExcerptSchema = evidenceExcerptInputSchema.extend({ id: hashSchema }).strict();
const evidenceSourceSchema = evidenceSourceInputSchema
  .extend({ id: hashSchema, excerpts: z.array(evidenceExcerptSchema).min(1).max(4) })
  .strict();
export const evidencePacketSchema = z
  .object({
    version: z.literal('evidence-packet@1'),
    id: hashSchema,
    owner: evidenceOwnerSchema,
    sealedAt: utcSchema,
    sources: z.array(evidenceSourceSchema).min(1).max(4),
    policy: z
      .object({
        version: z.literal('bounded-primary-evidence@1'),
        offsets: z.literal('UTF16_IN_RETAINED_NORMALIZED_TEXT'),
        maximumEvergreenAgeDays: z.literal(30),
        maximumTimeSensitiveAgeDays: z.literal(1),
        excerptsAreEvidence: z.literal('FULL_RELEVANT_EXCERPTS_NOT_SEARCH_SNIPPETS'),
      })
      .strict(),
  })
  .strict();
export type EvidencePacket = z.infer<typeof evidencePacketSchema>;
export const evidenceTextHash = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('hex');
const millis = (utc: string) => Date.parse(utc);
const DAY = 86400_000;
const sameOwner = (a: EvidenceOwner, b: EvidenceOwner) =>
  a.promiseId === b.promiseId && a.topicInputHash === b.topicInputHash;

/** Source policy is acquisition-owned. This function deliberately cannot turn
 * model-supplied URL/authority metadata into a verified retrieval receipt. */
export function buildEvidencePacket(
  rawSources: readonly EvidenceSourceInput[],
  rawOwner: EvidenceOwner,
  options: { sealedAt: string },
): EvidencePacket {
  const owner = evidenceOwnerSchema.parse(rawOwner),
    sealedAt = utcSchema.parse(options.sealedAt),
    sources = z.array(evidenceSourceInputSchema).min(1).max(4).parse(rawSources);
  if (
    sources.reduce((n, s) => n + s.text.length, 0) > 80000 ||
    sources.flatMap((s) => s.excerpts).reduce((n, e) => n + e.text.length, 0) > 16000 ||
    new Set(sources.map((s) => s.url)).size !== sources.length
  )
    throw new ContentPlanError('Evidence exceeds the bounded unique-source research packet.');
  const sealedSources = sources.map((source) => {
    if (
      source.textSha256 !== evidenceTextHash(source.text) ||
      millis(source.retrievedAt) > millis(sealedAt) ||
      millis(source.expiresAt) <= millis(source.retrievedAt) ||
      millis(sealedAt) >= millis(source.expiresAt) ||
      millis(source.expiresAt) - millis(source.retrievedAt) >
        DAY * (source.freshness === 'TIME_SENSITIVE' ? 1 : 30) ||
      new Set(source.scopeTags).size !== source.scopeTags.length
    )
      throw new ContentPlanError(
        'Changed source text/hash, invalid retrieval scope or stale evidence at acquisition.',
      );
    const excerpts = source.excerpts.map((excerpt) => {
      if (
        excerpt.sourceEnd <= excerpt.sourceStart ||
        excerpt.sourceEnd > source.text.length ||
        source.text.slice(excerpt.sourceStart, excerpt.sourceEnd) !== excerpt.text ||
        excerpt.sha256 !== evidenceTextHash(excerpt.text)
      )
        throw new ContentPlanError(
          'Evidence excerpt does not match its complete exact source range/hash.',
        );
      return {
        ...excerpt,
        id: planHash({
          version: 'evidence-excerpt@1',
          url: source.url,
          retrievedAt: source.retrievedAt,
          bodySha256: source.bodySha256,
          textSha256: source.textSha256,
          ...excerpt,
        }),
      };
    });
    if (new Set(excerpts.map((e) => e.id)).size !== excerpts.length)
      throw new ContentPlanError('Duplicate evidence excerpt.');
    const core = { ...source, excerpts };
    return { ...core, id: planHash({ version: 'evidence-source@1', ...core }) };
  });
  const core = {
    version: 'evidence-packet@1' as const,
    owner,
    sealedAt,
    sources: sealedSources,
    policy: {
      version: 'bounded-primary-evidence@1' as const,
      offsets: 'UTF16_IN_RETAINED_NORMALIZED_TEXT' as const,
      maximumEvergreenAgeDays: 30 as const,
      maximumTimeSensitiveAgeDays: 1 as const,
      excerptsAreEvidence: 'FULL_RELEVANT_EXCERPTS_NOT_SEARCH_SNIPPETS' as const,
    },
  };
  return evidencePacketSchema.parse({ ...core, id: planHash(core) });
}

/** Historical verification reproduces the acquisition-time seal. Current
 * freshness is an explicit readiness check and never reinterprets old seals. */
export function verifyEvidencePacket(
  raw: unknown,
  owner: EvidenceOwner,
  options: { freshAt?: string } = {},
): EvidencePacket {
  const packet = evidencePacketSchema.parse(raw);
  if (!sameOwner(packet.owner, evidenceOwnerSchema.parse(owner)))
    throw new ContentPlanError('Cross-promise evidence packet.');
  const rebuilt = buildEvidencePacket(
    packet.sources.map(({ id: _id, excerpts, ...source }) => ({
      ...source,
      excerpts: excerpts.map(({ id: _excerptId, ...excerpt }) => excerpt),
    })),
    owner,
    { sealedAt: packet.sealedAt },
  );
  if (planHash(rebuilt) !== planHash(packet))
    throw new ContentPlanError('Changed source, authority, conditions or evidence packet seal.');
  if (options.freshAt !== undefined) {
    const at = utcSchema.parse(options.freshAt);
    if (
      millis(at) < millis(packet.sealedAt) ||
      packet.sources.some((source) => millis(at) >= millis(source.expiresAt))
    )
      throw new ContentPlanError('Evidence is unavailable or stale for new generation.');
  }
  return packet;
}

export const factOriginSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('EXTERNAL'),
      excerpts: z
        .array(z.object({ sourceId: hashSchema, excerptId: hashSchema }).strict())
        .min(1)
        .max(4),
    })
    .strict(),
  z
    .object({
      kind: z.literal('CANONICAL'),
      sourceObjectId: hashSchema,
      sourceHash: hashSchema,
      path: z.string().min(1).max(300),
      exact: z.unknown(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('CALCULATION'),
      sourceObjectId: hashSchema,
      checkHash: hashSchema,
      inputOrResult: z.string().min(1).max(80),
    })
    .strict(),
  z
    .object({
      kind: z.literal('PERSONAL'),
      action: z.enum(['INPUT', 'QUESTION', 'NOTE', 'PREFERENCE', 'CHECK', 'CLARIFY']),
      target: z.string().min(1).max(160),
    })
    .strict(),
]);
export const factTemporalRoleSchema = z.enum([
  'KNOWN',
  'EXPECTED',
  'PLANNED',
  'AVAILABLE',
  'SPENT',
  'RECORDED',
  'PAID',
  'OWED',
  'ESTIMATED',
  'TARGET',
  'PERSONAL_INPUT',
  'UNKNOWN',
  'RECEIVED',
  'RETURNED',
]);
export const factModalitySchema = z.enum([
  'DEFINITION',
  'FACT',
  'QUALIFIED_FACT',
  'RECOMMENDATION',
  'PERSONAL_OPTIONAL',
]);
export const factClaimInputSchema = z
  .object({
    entity: z.string().min(2).max(160),
    relation: z.string().min(5).max(500),
    object: z.string().min(2).max(240),
    scope: z.string().min(5).max(400),
    condition: z.string().min(5).max(400).nullable(),
    temporalRoles: z.array(factTemporalRoleSchema).min(1).max(8),
    modality: factModalitySchema,
    origin: factOriginSchema,
  })
  .strict();
export type FactClaimInput = z.infer<typeof factClaimInputSchema>;
export const factLedgerDraftSchema = z
  .object({ claims: z.array(factClaimInputSchema).min(4).max(16) })
  .strict();
export const factClaimSchema = factClaimInputSchema.extend({ id: hashSchema }).strict();
export type FactClaim = z.infer<typeof factClaimSchema>;
export const pendingFactLedgerSchema = z
  .object({
    version: z.literal('pending-fact-ledger@1'),
    id: hashSchema,
    owner: evidenceOwnerSchema,
    packetId: hashSchema,
    createdAt: utcSchema,
    evidenceValidUntil: utcSchema,
    claims: z.array(factClaimSchema).min(1).max(16),
  })
  .strict();
export type PendingFactLedger = z.infer<typeof pendingFactLedgerSchema>;
export const FACT_LEDGER_REVIEW_PROMPT = 'evidence-ledger-review@1';
const supportRefSchema = z.object({ sourceId: hashSchema, excerptId: hashSchema }).strict();
export const factLedgerReviewSchema = z
  .object({
    packetId: hashSchema,
    pendingId: hashSchema,
    claims: z
      .array(
        z
          .object({
            claimId: hashSchema,
            verdict: z.enum([
              'SUPPORTED',
              'UNSUPPORTED',
              'CONTRADICTORY',
              'OVERSTATED',
              'UNCERTAIN',
            ]),
            support: z.array(supportRefSchema).min(1).max(4),
            reason: z.string().min(8).max(600).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(16),
  })
  .strict();
export type FactLedgerReview = z.infer<typeof factLedgerReviewSchema>;
const reviewMetaSchema = z
  .object({
    provider: z.string().min(2).max(80),
    model: z.string().min(2).max(100),
    promptVersion: z.literal(FACT_LEDGER_REVIEW_PROMPT),
    timestamp: utcSchema,
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
    totalTokens: z.number().int().nonnegative().optional(),
    thinkingTokens: z.number().int().nonnegative().optional(),
    estimatedCostUsd: z.number().nonnegative().optional(),
    latencyMs: z.number().nonnegative().optional(),
  })
  .strict();
const ledgerReceiptSchema = z
  .object({
    id: hashSchema,
    review: factLedgerReviewSchema,
    meta: reviewMetaSchema,
  })
  .strict();
export const factLedgerSchema = z
  .object({
    version: z.literal('fact-ledger@1'),
    id: hashSchema,
    pending: pendingFactLedgerSchema,
    authorizedClaimIds: z.array(hashSchema).min(1).max(16),
    reviewReceipt: ledgerReceiptSchema,
  })
  .strict();
export type FactLedger = z.infer<typeof factLedgerSchema>;

function checkPendingIdentity(raw: unknown): PendingFactLedger {
  const pending = pendingFactLedgerSchema.parse(raw),
    { id: _id, ...core } = pending;
  if (planHash(core) !== pending.id) throw new ContentPlanError('Changed pending fact ledger.');
  pending.claims.forEach(({ id, ...claim }) => {
    if (
      id !==
        planHash({
          version: 'fact-relation@1',
          owner: pending.owner,
          packetId: pending.packetId,
          ...claim,
        }) ||
      new Set(claim.temporalRoles).size !== claim.temporalRoles.length ||
      claim.origin.kind !== 'EXTERNAL'
    )
      throw new ContentPlanError(
        'Changed fact semantics or unsupported origin in the external research ledger.',
      );
  });
  return pending;
}

/** Existing code-owned canonical/calc/personal claims retain their established
 * compiler lifecycle. This initial research ledger adds EXTERNAL knowledge;
 * another origin cannot bypass its established verifier merely by being typed. */
export function createPendingFactLedger(
  rawClaims: readonly FactClaimInput[],
  rawPacket: EvidencePacket,
): PendingFactLedger {
  const packet = verifyEvidencePacket(rawPacket, rawPacket.owner),
    claims = z.array(factClaimInputSchema).min(1).max(16).parse(rawClaims);
  claims.forEach((claim) => {
    if (claim.origin.kind !== 'EXTERNAL')
      throw new ContentPlanError(
        'Canonical, calculation and personal claims require their existing certified compiler.',
      );
    if (
      new Set(claim.temporalRoles).size !== claim.temporalRoles.length ||
      new Set(claim.origin.excerpts.map((e) => `${e.sourceId}/${e.excerptId}`)).size !==
        claim.origin.excerpts.length
    )
      throw new ContentPlanError('Duplicate temporal role or evidence reference.');
    for (const ref of claim.origin.excerpts) {
      const source = packet.sources.find((s) => s.id === ref.sourceId);
      if (!source?.excerpts.some((e) => e.id === ref.excerptId))
        throw new ContentPlanError('Foreign, forged or changed fact evidence reference.');
    }
  });
  const core = {
    version: 'pending-fact-ledger@1' as const,
    owner: packet.owner,
    packetId: packet.id,
    createdAt: packet.sealedAt,
    evidenceValidUntil: packet.sources.reduce(
      (earliest, s) => (millis(s.expiresAt) < millis(earliest) ? s.expiresAt : earliest),
      packet.sources[0]!.expiresAt,
    ),
    claims: claims.map((claim) => ({
      ...claim,
      id: planHash({
        version: 'fact-relation@1',
        owner: packet.owner,
        packetId: packet.id,
        ...claim,
      }),
    })),
  };
  if (new Set(core.claims.map((c) => c.id)).size !== core.claims.length)
    throw new ContentPlanError('Duplicate fact relation.');
  return checkPendingIdentity({ ...core, id: planHash(core) });
}

export function ledgerReviewRequest(
  rawPacket: EvidencePacket,
  rawPending: PendingFactLedger,
): TextGenerationRequest {
  const packet = verifyEvidencePacket(rawPacket, rawPending.owner),
    pending = checkPendingIdentity(rawPending);
  if (pending.packetId !== packet.id)
    throw new ContentPlanError('Stale or cross-promise evidence ledger review.');
  const schema = zodToJsonSchema(factLedgerReviewSchema, { $refStrategy: 'none' });
  return {
    task: 'brief.source-review',
    promptVersion: FACT_LEDGER_REVIEW_PROMPT,
    temperature: 0,
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 5000,
    schemaHint: schema,
    variables: { packetId: packet.id, pendingId: pending.id },
    system: `Review the complete fact/relation ledger against only the supplied retrieved evidence. Return JSON matching the review shape and one verdict for every exact claim in order. Entailment is required, not related nouns or plausibility. Check entity, relation, object, scope, every condition, temporal/financial role and modality together. Scope and condition are substantive claims, not editorial annotations: every clause must be source-supported. Preserve the original source audience and context; do not accept broadening, a new audience, topic-specific examples or suggested applications merely because the base statement is supported or the application seems useful. Reject the entire claim if any scope/condition clause introduces an editorial application absent from the source. Acquisition scopeTags are routing metadata, never source authority. A source URL/title identifies its original context, not evidence for applying it to another situation. Full source context and complete relevant excerpts are supplied to preserve qualifications. A mention of transactions does not establish goal earmarking, a plan does not establish transferred/available funds, and a document name does not establish its fields. Preserve jurisdiction, product configuration, time, negation and uncertainty. Recommendations cannot become requirements or guarantees. Do not manufacture consensus where sources disagree. Any unsupported clause, missing qualification, conflicting evidence or uncertain entailment must fail with an explicit reason. SUPPORTED requires the declared complete support references, never a new citation or an omitted condition. Do not use latent knowledge, search snippets, title/Notes assumptions or what sounds useful to authorize a relationship.`,
    prompt: JSON.stringify({
      authoritativeResponseSchema: schema,
      evidencePacket: packet,
      pendingLedger: pending,
      reviewShape: {
        packetId: packet.id,
        pendingId: pending.id,
        claims: pending.claims.map((claim) => ({
          claimId: claim.id,
          verdict: 'SUPPORTED',
          support: claim.origin.kind === 'EXTERNAL' ? claim.origin.excerpts : [],
          reason: null,
        })),
      },
    }),
  };
}

export function validateLedgerReview(
  raw: unknown,
  rawPending: PendingFactLedger,
): FactLedgerReview {
  const pending = checkPendingIdentity(rawPending),
    review = factLedgerReviewSchema.parse(raw);
  if (
    review.packetId !== pending.packetId ||
    review.pendingId !== pending.id ||
    review.claims.length !== pending.claims.length ||
    review.claims.some((r, i) => {
      const claim = pending.claims[i]!;
      return (
        r.claimId !== claim.id ||
        claim.origin.kind !== 'EXTERNAL' ||
        planHash(r.support) !== planHash(claim.origin.excerpts) ||
        (r.verdict !== 'SUPPORTED' && r.reason == null)
      );
    })
  )
    throw new ContentPlanError(
      'Fact review must cover every exact current relation and its complete declared source support.',
    );
  return review;
}

/** The caller must retain the normal paid-call/CAS receipt. This seal binds the
 * complete returned review, not an authorization signature or a truth oracle. */
export function sealFactLedger(
  rawPending: PendingFactLedger,
  receipt: TextGenerationResult<unknown>,
): FactLedger {
  const pending = checkPendingIdentity(rawPending),
    review = validateLedgerReview(receipt.data, pending);
  const authorizedClaimIds = review.claims
    .filter((claim) => claim.verdict === 'SUPPORTED')
    .map((claim) => claim.claimId);
  if (!authorizedClaimIds.length)
    throw new ContentPlanError(
      'No supported fact relations remain after independent evidence review.',
    );
  const meta = reviewMetaSchema.parse(
    Object.fromEntries(
      Object.entries(receipt.meta).filter(([key]) => key in reviewMetaSchema.shape),
    ),
  );
  if (
    millis(meta.timestamp) < millis(pending.createdAt) ||
    millis(meta.timestamp) >= millis(pending.evidenceValidUntil)
  )
    throw new ContentPlanError('Fact review receipt is stale or predates its evidence packet.');
  const reviewCore = { review, meta },
    reviewReceipt = {
      ...reviewCore,
      id: planHash({ version: 'fact-ledger-review-receipt@1', ...reviewCore }),
    },
    core = { version: 'fact-ledger@1' as const, pending, authorizedClaimIds, reviewReceipt };
  return factLedgerSchema.parse({ ...core, id: planHash(core) });
}

export function verifyFactLedger(
  rawLedger: unknown,
  rawPacket: EvidencePacket,
  owner: EvidenceOwner,
  options: { freshAt?: string } = {},
): FactLedger {
  const packet = verifyEvidencePacket(rawPacket, owner, options),
    ledger = factLedgerSchema.parse(rawLedger);
  if (!sameOwner(ledger.pending.owner, owner) || ledger.pending.packetId !== packet.id)
    throw new ContentPlanError('Cross-promise or changed-source fact ledger.');
  const pending = createPendingFactLedger(
    ledger.pending.claims.map(({ id: _id, ...claim }) => claim),
    packet,
  );
  if (planHash(pending) !== planHash(ledger.pending))
    throw new ContentPlanError('Changed fact/condition/state/support identity.');
  const rebuilt = sealFactLedger(pending, {
    data: ledger.reviewReceipt.review,
    meta: ledger.reviewReceipt.meta as GenerationMetadata,
  });
  if (planHash(rebuilt) !== planHash(ledger))
    throw new ContentPlanError('Changed fact ledger or independent review receipt.');
  return ledger;
}

/** Use only after normal package/ledger verification. Unsupported extracted
 * candidates remain in the audited pending/review receipt and never become
 * authorized writer knowledge or semantic claims. */
export function authorizedFactClaims(ledger: FactLedger): FactClaim[] {
  const reviewed = validateLedgerReview(ledger.reviewReceipt.review, ledger.pending);
  const supported = reviewed.claims.filter((c) => c.verdict === 'SUPPORTED').map((c) => c.claimId);
  if (planHash(supported) !== planHash(ledger.authorizedClaimIds))
    throw new ContentPlanError('Changed authorized fact subset.');
  return ledger.pending.claims.filter((claim) => ledger.authorizedClaimIds.includes(claim.id));
}
