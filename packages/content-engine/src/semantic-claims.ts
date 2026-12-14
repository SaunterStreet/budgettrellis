import { z } from 'zod';
import { planHash, ContentPlanError } from './plan-contract';
import type { ContentPackage } from './content-package';
import type { PlanBrief } from './content-plan';
import { compileDecisionMap } from './decision-map';
import { semanticContextSourceIssues, semanticContextSchema } from './semantic-context';
import { authorizedFactClaims, verifyFactLedger } from './evidence';

/** Claims describe the supplied utility, not capabilities of an external
 * bank, receipt or app. The compiler has no free-text relation or implication
 * field for a planner to fill with a plausible assertion. */
export const financialRoleSchema = z.enum([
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
const bindingSchema = z
  .object({
    path: z.string().min(1),
    sourceHash: z.string().length(64),
    exact: z.unknown(),
  })
  .strict();
const claimCoreSchema = z
  .object({
    actor: z.enum(['DISPLAYED_UTILITY', 'READER', 'CERTIFIED_CALCULATION', 'EXTERNAL_SOURCE']),
    relation: z.enum([
      'HAS_MEMBER',
      'HAS_COLUMN',
      'HAS_ROW',
      'PRESCRIBES_ACTION',
      'DEFINES_TERM',
      'OFFERS_PERSONAL_EXAMPLE',
      'HAS_INPUT',
      'MAPS_CONFIRMED_STATE',
      'PRESERVES_UNRESOLVED',
      'CALCULATES',
      'MAY_ENTER_PERSONAL_INPUT',
      'MAY_COMPARE_DISPLAYED_CELLS',
      'MAY_ANNOTATE_PERSONAL_CONTEXT',
      'EVIDENCED_RELATION',
    ]),
    scope: z.enum(['UTILITY', 'ROW', 'MEMBER', 'ORDERED_ACTION', 'CALCULATION', 'RELATION']),
    modality: z.enum(['STRUCTURAL', 'SOURCE_ACTION', 'PERSONAL_OPTIONAL', 'CHECKED', 'EVIDENCED']),
    financialRoles: z.array(financialRoleSchema),
    binding: bindingSchema,
  })
  .strict();
export const semanticClaimSchema = claimCoreSchema.extend({ id: z.string().length(64) }).strict();
export const semanticClaimGraphSchema = z
  .object({
    version: z.literal('semantic-claims@1'),
    id: z.string().length(64),
    sourceIdentity: z.string().length(64),
    contextEvidence: semanticContextSchema.optional(),
    claims: z.array(semanticClaimSchema).max(512),
    rules: z
      .object({
        externalCapabilities: z.literal('NO_INFERENCE'),
        unknownInputs: z.literal('PRESERVE'),
        financialRoles: z.literal('NO_SUBSTITUTION'),
        personalActions: z.literal('NO_EMBEDDED_FACT_EXCEPTION'),
        sourceQualifications: z.literal('PRESERVE_COMPLETE_SCOPE'),
      })
      .strict(),
  })
  .strict();
export type SemanticClaimGraph = z.infer<typeof semanticClaimGraphSchema>;
export type SemanticClaim = z.infer<typeof semanticClaimSchema>;

/** Token roles are cumulative. "recorded as expected" retains BOTH roles;
 * recording is not receipt/payment. Bare cost/owner establishes no money state. */
export function literalFinancialRoles(value: unknown): z.infer<typeof financialRoleSchema>[] {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const roles = financialRoleSchema.options.filter((role) => {
    if (role === 'PERSONAL_INPUT') return false;
    return new RegExp(`\\b${role.toLowerCase()}\\b`, 'i').test(text);
  });
  return roles.length ? roles : ['UNKNOWN'];
}

/** Brief-time graph. Every binding is a complete source cell/row/action or
 * checked request; owner/article binding is added by the ordinary plan seal.
 * Secondary suggestions remain PERSONAL_OPTIONAL, never evidence that an
 * external document actually possesses a field, automation or attribution. */
export function compileSemanticClaims(
  brief: Pick<PlanBrief, 'contentPackage' | 'calculationRequests'>,
): SemanticClaimGraph {
  const p = brief.contentPackage;
  if (!p) throw new ContentPlanError('Semantic claims require a content package.');
  const contextIssues = semanticContextSourceIssues(
    p.semanticContext,
    p.centralSource,
    p.secondarySources,
  );
  if (contextIssues.length) throw new ContentPlanError(contextIssues.join('; '));
  const sourceIdentity = planHash({
    promiseId: p.promiseId,
    topicInputHash: p.topicInputHash,
    centralSource: p.centralSource,
    secondarySources: p.secondarySources,
    decisionMap: p.decisionMap,
    calculationRequests: brief.calculationRequests,
    semanticContext: p.semanticContext,
    ...(p.evidencePacket || p.factLedger
      ? { evidencePacket: p.evidencePacket, factLedger: p.factLedger }
      : {}),
  });
  const claims: SemanticClaim[] = [];
  const add = (core: z.infer<typeof claimCoreSchema>) => {
    const parsed = claimCoreSchema.parse(core);
    claims.push({
      ...parsed,
      id: planHash({ version: 'semantic-claims@1', sourceIdentity, ...parsed }),
    });
  };
  const bind = (path: string, exact: unknown) => ({ path, exact, sourceHash: planHash(exact) });
  if (p.evidencePacket || p.factLedger) {
    if (!p.evidencePacket || !p.factLedger || p.narrativeComposition !== 'evidence-first@1')
      throw new ContentPlanError('Incomplete or unowned research evidence.');
    const ledger = verifyFactLedger(p.factLedger, p.evidencePacket, {
      promiseId: p.promiseId,
      topicInputHash: p.topicInputHash,
    });
    for (const claim of authorizedFactClaims(ledger)) {
      if (claim.origin.kind !== 'EXTERNAL')
        throw new ContentPlanError(
          'External ledger cannot assume a calculation or canonical binding.',
        );
      const excerpts = claim.origin.excerpts.map((ref) => {
        const source = p.evidencePacket!.sources.find((s) => s.id === ref.sourceId)!;
        const excerpt = source.excerpts.find((e) => e.id === ref.excerptId)!;
        return {
          url: source.url,
          authority: source.authority,
          authorityIdentity: source.authorityIdentity,
          retrievedAt: source.retrievedAt,
          sourceHash: source.textSha256,
          ...excerpt,
        };
      });
      add({
        actor: 'EXTERNAL_SOURCE',
        relation: 'EVIDENCED_RELATION',
        scope: 'RELATION',
        modality: 'EVIDENCED',
        financialRoles: claim.temporalRoles,
        binding: bind(`/contentPackage/factLedger/claims/${claim.id}`, { claim, excerpts }),
      });
    }
  }
  const compileSource = (
    source: NonNullable<ContentPackage['centralSource']>,
    path: string,
    secondary = false,
  ) => {
    const b = source.block;
    if (b.type === 'list')
      b.items.forEach((item, i) =>
        add({
          actor: b.ordered ? 'READER' : 'DISPLAYED_UTILITY',
          relation: b.ordered ? 'PRESCRIBES_ACTION' : 'HAS_MEMBER',
          scope: b.ordered ? 'ORDERED_ACTION' : 'MEMBER',
          modality: b.ordered ? 'SOURCE_ACTION' : 'STRUCTURAL',
          financialRoles: literalFinancialRoles(item),
          binding: bind(`${path}/block/items/${i}`, {
            item,
            ordered: b.ordered,
            position: i,
            completeScope: b.items,
          }),
        }),
      );
    else {
      b.columns.forEach((column, i) =>
        add({
          actor: 'DISPLAYED_UTILITY',
          relation: 'HAS_COLUMN',
          scope: 'UTILITY',
          modality: 'STRUCTURAL',
          financialRoles: literalFinancialRoles(column),
          binding: bind(`${path}/block/columns/${i}`, {
            column,
            columnIndex: i,
            columns: b.columns,
          }),
        }),
      );
      b.rows.forEach((row, i) =>
        add({
          actor: secondary ? 'READER' : 'DISPLAYED_UTILITY',
          relation: secondary
            ? 'OFFERS_PERSONAL_EXAMPLE'
            : /^(?:term|word)$/i.test(b.columns[0] ?? '')
              ? 'DEFINES_TERM'
              : 'HAS_ROW',
          scope: 'ROW',
          modality: secondary ? 'PERSONAL_OPTIONAL' : 'STRUCTURAL',
          financialRoles: literalFinancialRoles(row),
          binding: bind(`${path}/block/rows/${i}`, {
            columns: b.columns,
            row,
            rowIndex: i,
            ...(b.caption ? { caption: b.caption } : {}),
          }),
        }),
      );
      // Reader-owned operations follow actual geometry, not assumed record
      // capabilities. Blank cells authorize entering personal information;
      // a row permits comparing its displayed cells without promising an
      // automatic total, affordability verdict or per-line owner mapping.
      if (!secondary)
        b.rows.forEach((row, i) => {
          const blankColumns = row.flatMap((cell, j) => (cell.trim() === '' ? [j] : []));
          add({
            actor: 'READER',
            relation: blankColumns.length
              ? 'MAY_ENTER_PERSONAL_INPUT'
              : 'MAY_COMPARE_DISPLAYED_CELLS',
            scope: 'ROW',
            modality: 'PERSONAL_OPTIONAL',
            financialRoles: blankColumns.length
              ? ['PERSONAL_INPUT', ...literalFinancialRoles(b.columns)]
              : literalFinancialRoles(row),
            binding: bind(`${path}/block/rows/${i}`, {
              columns: b.columns,
              row,
              rowIndex: i,
              blankColumns,
              ...(b.caption ? { caption: b.caption } : {}),
            }),
          });
        });
    }
  };
  if (p.centralSource) compileSource(p.centralSource, '/contentPackage/centralSource');
  p.secondarySources?.forEach((s, i) =>
    compileSource(s, `/contentPackage/secondarySources/${i}`, true),
  );
  if (p.decisionMap) {
    const map = p.decisionMap;
    compileDecisionMap(map); // every confirmed state, reachable choice and unresolved case
    map.inputs.forEach((input, i) =>
      add({
        actor: 'READER',
        relation: 'HAS_INPUT',
        scope: 'UTILITY',
        modality: 'STRUCTURAL',
        financialRoles: literalFinancialRoles(input),
        binding: bind(`/contentPackage/decisionMap/inputs/${i}`, { input, index: i }),
      }),
    );
    map.cases.forEach((row, i) =>
      add({
        actor: 'DISPLAYED_UTILITY',
        relation: 'MAPS_CONFIRMED_STATE',
        scope: 'ROW',
        modality: 'STRUCTURAL',
        financialRoles: literalFinancialRoles(map.inputs),
        binding: bind(`/contentPackage/decisionMap/cases/${i}`, {
          inputs: map.inputs,
          answers: row.answers,
          outcome: row.choice,
        }),
      }),
    );
    add({
      actor: 'DISPLAYED_UTILITY',
      relation: 'PRESERVES_UNRESOLVED',
      scope: 'UTILITY',
      modality: 'STRUCTURAL',
      financialRoles: ['UNKNOWN'],
      binding: bind('/contentPackage/decisionMap', {
        inputs: map.inputs,
        cases: map.cases,
        unknown:
          'An unconfirmed input is not No. Only a confirmed declared combination determines an outcome.',
      }),
    });
  }
  brief.calculationRequests?.forEach((request, i) =>
    add({
      actor: 'CERTIFIED_CALCULATION',
      relation: 'CALCULATES',
      scope: 'CALCULATION',
      modality: 'CHECKED',
      financialRoles:
        request.kind === 'savings-goal' ? ['TARGET', 'PLANNED'] : literalFinancialRoles(request),
      binding: bind(`/calculationRequests/${i}`, {
        request,
        authority:
          'Values and operations must verify through the ordinary certified calculation lifecycle; narrative stays qualitative.',
        ...(request.kind === 'savings-goal'
          ? {
              inputRoles: { goalDollars: 'TARGET', months: 'PERSONAL_INPUT' },
              resultRole: 'PLANNED',
              resultMeaning:
                'A required per-period contribution for the stated target and duration; not an available balance or proof of affordability.',
            }
          : {}),
      }),
    }),
  );
  add({
    actor: 'READER',
    relation: 'MAY_ANNOTATE_PERSONAL_CONTEXT',
    scope: 'UTILITY',
    modality: 'PERSONAL_OPTIONAL',
    financialRoles: ['PERSONAL_INPUT', 'UNKNOWN'],
    binding: bind('/contentPackage', {
      centralUtilityName: p.centralUtilityName,
      purpose:
        'The reader may note their own chosen scope, question or uncertainty beside their personal use of this utility. This establishes no external record capability, agreement, money state or outcome.',
    }),
  });
  const core = {
    version: 'semantic-claims@1' as const,
    sourceIdentity,
    ...(p.semanticContext ? { contextEvidence: p.semanticContext } : {}),
    claims,
    rules: {
      externalCapabilities: 'NO_INFERENCE' as const,
      unknownInputs: 'PRESERVE' as const,
      financialRoles: 'NO_SUBSTITUTION' as const,
      personalActions: 'NO_EMBEDDED_FACT_EXCEPTION' as const,
      sourceQualifications: 'PRESERVE_COMPLETE_SCOPE' as const,
    },
  };
  return { ...core, id: planHash(core) };
}

export function verifySemanticClaims(
  brief: Pick<PlanBrief, 'contentPackage' | 'calculationRequests'>,
): SemanticClaimGraph {
  const graph = semanticClaimGraphSchema.parse(brief.contentPackage?.semanticClaims);
  const expected = compileSemanticClaims(brief);
  if (planHash(graph) !== planHash(expected))
    throw new ContentPlanError('Changed semantic claims or canonical source binding.');
  return graph;
}

export const semanticSentenceSchema = z
  .object({
    text: z.string().min(5).max(800),
    claimIds: z.array(z.string().length(64)).max(8),
    personalAction: z
      .enum(['QUESTION', 'NOTE', 'PREFERENCE', 'INSPECT_PRESENT_RECORD', 'ASK_SOURCE_OWNER'])
      .nullable(),
  })
  .strict();
export const semanticParagraphSchema = z
  .object({ id: z.string(), sentences: z.array(semanticSentenceSchema).min(1).max(12) })
  .strict();
export const semanticDraftSchema = z
  .object({ paragraphs: z.array(semanticParagraphSchema).min(1).max(32) })
  .strict();
export type SemanticDraft = z.infer<typeof semanticDraftSchema>;

/** A citation is a necessary binding, not proof of entailment. The independent
 * sentence-level review must reject embedded unsupported predicates even for
 * personally framed copy. No untagged text survives assembly. */
export function validateSemanticDraft(
  raw: unknown,
  graph: SemanticClaimGraph,
  ids: readonly string[],
): SemanticDraft {
  const draft = semanticDraftSchema.parse(raw),
    allowed = new Set(graph.claims.map((c) => c.id));
  if (draft.paragraphs.length !== ids.length || draft.paragraphs.some((p, i) => p.id !== ids[i]))
    throw new ContentPlanError(
      'Semantic draft must cover exactly the requested paragraphs in order.',
    );
  for (const p of draft.paragraphs)
    for (const s of p.sentences) {
      if (
        !s.claimIds.length ||
        new Set(s.claimIds).size !== s.claimIds.length ||
        s.claimIds.some((id) => !allowed.has(id))
      )
        throw new ContentPlanError(
          'Every semantic sentence needs distinct exact claims from this sealed graph.',
        );
      if (/[\n\r]/.test(s.text))
        throw new ContentPlanError('Semantic sentences must remain complete plain reader copy.');
    }
  return draft;
}
