import { developedMemberReferences } from './distributed-source-references';
import { obviousCanonicalDuplicateIssues } from './canonical-duplication';
import { usesBoundedComparison } from './comparison-bounds';
import { freshSourceOperationIssues } from './source-operation-adequacy';
import { populationAssertionCopy } from './personal-lookup-language';
import { editorialTaskDesignIssues } from './editorial-task-design';
import { repeatedContextIssues } from './repeated-context';
import { wordFinancialQuantityTokens } from './financial-language';
/** A source-owned article and visual utility are planned together. This is
 * additive metadata inside the brief seal; historical briefs retain their
 * original lifecycle and hashes. No provider can certify source truth. */
import { z } from 'zod';
import { semanticClaimGraphSchema, verifySemanticClaims } from './semantic-claims';
import { semanticContextSchema, semanticContextSourceIssues } from './semantic-context';
import { evidencePacketSchema, factLedgerSchema, verifyFactLedger } from './evidence';
import { softPropositions, scanPropositions } from './proposition-scanner';

/** Package-only ownership boundary. A word fraction of money is a measured
 * decision threshold even when the legacy advisory scanner misses it. Keep
 * idioms and structural fractions (half a page, double-check) outside it. */
function wordFinancialQuantities(
  copy: string,
  completeCurrencyWords = false,
  completePercentWords = false,
): string[] {
  const cardinal =
    'a|an|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|dozens|half|halves|quarter|quarters';
  const completeWords = new RegExp(
    `\\b(?:${cardinal})(?:[ -]+(?:and|${cardinal}))*[ -]+(?:dollars?|cents?|euros?|pounds?)\\b`,
    'gi',
  );
  const completePercentages = new RegExp(
    `\\b(?:${cardinal})(?:[ -]+(?:and|point|${cardinal}))*[ -]+(?:percent(?:age)?(?:[ -]+points?)?|per[ -]+cent|basis[ -]+points?|bps)\\b`,
    'gi',
  );
  return [
    ...(completeCurrencyWords ? [...copy.matchAll(completeWords)].map((m) => m[0]) : []),
    ...(completePercentWords ? [...copy.matchAll(completePercentages)].map((m) => m[0]) : []),
    ...softPropositions(copy)
      .filter(
        (x) =>
          x.category === 'financial-amount' &&
          /\b(?:dollars?|cents?|euros?|pounds?)\b/i.test(x.token),
      )
      .map((x) => x.token),
    ...Array.from(
      copy.matchAll(
        /\b(?:half|twice|double|triple|(?:one|a)[- ](?:third|quarter)|two[- ]thirds|three[- ]quarters)\s+(?:(?:of|as|much|your|the|a|an|total|monthly|annual|replacement|repair|essential)\s+){0,5}(?:price|cost|income|salary|pay|savings|debt|balance|expenses?|amount|spending|budget)\b/gi,
      ),
      (m) => m[0],
    ),
  ];
}
import {
  hasLeadingStructuralCount,
  isDesignedReaderPromise,
  deriveReaderPromise,
  type ReaderPromise,
} from './reader-promise';
import type { PlanBrief, ContentPlan } from './content-plan';
import { narrativeQualityIssues } from './narrative-quality';
import type { Block } from './blocks';
import { ContentPlanError } from './plan-contract';
import { decisionMapSchema, decisionMapSourceIssues, DECISION_MAP_CAPTION } from './decision-map';

export const creativeRepresentationSchema = z.enum([
  'COMPLETE_LIST',
  'GROUPED_REFERENCE',
  'DECISION_BRANCHES',
  'SIDE_BY_SIDE',
  'FILL_IN_FIELDS',
  'PERIOD_ACTIONS',
  'CHECKED_CALCULATION',
  'ORDERED_ACTIONS',
]);
const packageSourceSchema = z
  .object({
    sectionIndex: z.number().int().nonnegative(),
    block: z.union([
      z
        .object({
          type: z.literal('list'),
          ordered: z.boolean(),
          items: z.array(z.string().min(1).max(600)).min(1).max(128),
        })
        .strict(),
      z
        .object({
          type: z.literal('table'),
          columns: z.array(z.string().min(1).max(80)).min(2).max(6),
          rows: z
            .array(z.array(z.string().max(600)).min(2).max(6))
            .min(1)
            .max(128),
          caption: z.string().max(160).optional(),
        })
        .strict(),
    ]),
  })
  .strict();

export const contentPackageSchema = z
  .object({
    articleWriting: z.literal('WHOLE_ARTICLE').optional(),
    version: z.enum(['content-package@1', 'content-package@2']),
    /** Code-owned authoring contract. Absent on historical sealed packages. */
    authoringVersion: z
      .enum(['article-skeleton@1', 'article-skeleton@2', 'article-skeleton@3'])
      .optional(),
    /** One joint draft, followed only by paragraph-local recovery. Code-selected before sealing. */
    narrativeComposition: z
      .enum(['coherent-draft@1', 'semantic-claims@1', 'evidence-first@1'])
      .optional(),
    evidencePacket: evidencePacketSchema.optional(),
    factLedger: factLedgerSchema.optional(),
    /** Deterministic explanatory permissions, inside the ordinary immutable brief seal. */
    semanticClaims: semanticClaimGraphSchema.optional(),
    semanticContext: semanticContextSchema.optional(),
    /** Code-selected wire contract, absent on retained source packages. */
    narrativeOutput: z
      .enum([
        'plain-slot@1',
        'plain-slot@2',
        'plain-slot@3',
        'plain-slot@4',
        'plain-slot@5',
        'plain-slot@6',
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
        'plain-slot@10',
        'plain-slot@11',
        'plain-slot@12',
        'plain-slot@13',
        'plain-slot@14',
        'plain-slot@15',
        'plain-slot@16',
        'plain-slot@17',
        'plain-slot@18',
        'plain-slot@19',
        'plain-slot@20',
        'plain-slot@21',
        'plain-slot@22',
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ])
      .optional(),
    promiseId: z.string().length(64),
    topicInputHash: z.string().length(64),
    readerIntent: z.string().min(20).max(600),
    centralUtilityName: z.string().min(5).max(120),
    centralSource: packageSourceSchema.optional(),
    decisionMap: decisionMapSchema.optional(),
    secondarySources: z.array(packageSourceSchema).max(4).optional(),
    articleSections: z
      .array(
        z
          .object({
            sectionIndex: z.number().int().nonnegative(),
            role: z.enum(['CENTRAL', 'EXPLANATION', 'APPLICATION', 'SECONDARY']),
            explanationGoal: z.string().min(20).max(500),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    creativeRepresentations: z.array(creativeRepresentationSchema).max(4),
  })
  .strict();
export type ContentPackage = z.infer<typeof contentPackageSchema>;
export const DECISION_EVALUATION_CAPTION = 'Use the first matching row.';

/** Newly authored utility must encode the reader operation, not merely look
 * like an artifact. Historical @1 source and seals keep their original rules. */
export function designedSourceIssues(p: ContentPackage, promise: ReaderPromise): string[] {
  const b = p.centralSource?.block,
    issues: string[] = [];
  if (p.centralUtilityName.length > (promise.origin === 'TOPIC_PACKAGE' ? 120 : 60))
    issues.push(
      'The reader-facing utility name exceeds the complete headline capacity; use a concise complete purpose before sealing.',
    );
  if (
    ['reader-promise@6', 'reader-promise@7'].includes(promise.version) &&
    promise.cardinality &&
    hasLeadingStructuralCount(p.centralUtilityName) &&
    deriveReaderPromise({ title: p.centralUtilityName }, 'TOPIC', promise.version).cardinality !==
      promise.cardinality
  )
    issues.push(
      'A counted utility headline must name the counted object or action; a number followed only by a context or timing phrase is incomplete. Preserve the promised count and a complete member noun.',
    );
  if (!b) return issues;
  issues.push(...freshSourceOperationIssues({ contentPackage: p }, promise.kind));
  if (
    [
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(p.narrativeOutput ?? '') &&
    p.articleWriting !== 'WHOLE_ARTICLE' &&
    usesBoundedComparison(promise) &&
    b.type === 'table' &&
    b.rows.length !== 3
  )
    issues.push(
      'An open-ended fresh comparison owns three complete useful dimensions before sealing. Explicit original requirements retain their full object and may exceed presentation capacity.',
    );
  if (
    [
      'plain-slot@6',
      'plain-slot@7',
      'plain-slot@8',
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(p.narrativeOutput ?? '') &&
    p.articleWriting !== 'WHOLE_ARTICLE' &&
    usesBoundedComparison(promise) &&
    b.type === 'table' &&
    (b.rows.length < 2 || b.rows.length > 4)
  )
    issues.push(
      'An open-ended fresh comparison needs 2–4 complete useful dimensions before sealing; explicit required dimensions stay complete.',
    );
  if (
    [
      'plain-slot@3',
      'plain-slot@4',
      'plain-slot@5',
      'plain-slot@6',
      'plain-slot@7',
      'plain-slot@8',
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(p.narrativeOutput ?? '')
  ) {
    if (
      promise.kind === 'WORKSHEET' &&
      b.type === 'table' &&
      /\bone row per\b/i.test(b.caption ?? '') &&
      b.columns[0]?.toLowerCase() === 'field'
    )
      issues.push(
        'A vertical field/entry worksheet has one row per field, not one complete record per need. Its caption must describe the actual form orientation.',
      );
    const numberWords: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
      eleven: 11,
      twelve: 12,
      thirteen: 13,
      fourteen: 14,
      fifteen: 15,
      sixteen: 16,
      seventeen: 17,
      eighteen: 18,
      nineteen: 19,
      twenty: 20,
    };
    const units: Partial<Record<ReaderPromise['kind'], string>> = {
      COUNTED_LIST: 'suggestions?|objects?|records?|items?|ways|options?',
      CATEGORY_SET: 'categories|groups',
      REFERENCE: 'terms?|labels?|definitions?',
      CHECKLIST: 'checks?|checkpoints?',
      STEP_PROCESS: 'steps?|actions?',
      COMPARISON: 'dimensions?|points?|differences?',
      WORKSHEET: 'fields?|inputs?',
      TRACKER: 'days?|weeks?|months?|rows?',
      SCHEDULE: 'days?|weeks?|months?|periods?',
      CHALLENGE: 'days?|weeks?|months?|periods?',
    };
    const unit = units[promise.kind];
    if (unit) {
      const countPattern = new RegExp(
        `\\b(\\d+|${Object.keys(numberWords).join('|')})(?:[- ]+[a-z]+){0,4}?[- ]+(?:${unit})\\b`,
        'gi',
      );
      const actual = b.type === 'list' ? b.items.length : b.type === 'table' ? b.rows.length : null;
      for (const m of p.centralUtilityName.matchAll(countPattern)) {
        const declared = numberWords[m[1]!.toLowerCase()] ?? Number(m[1]);
        if (actual !== null && declared !== actual)
          issues.push(
            `Utility headline declares ${declared} source members but the complete object contains ${actual}. Name the actual complete source cardinality before sealing.`,
          );
      }
    }
  }
  if (
    ['COUNTED_LIST', 'CATEGORY_SET'].includes(promise.kind) &&
    (b.type !== 'list' || b.items.some((s) => s.length > 74))
  )
    issues.push(
      'Reference/category members need complete source-owned names of at most 74 characters; explain category scope in prose instead of hiding long definitions in a name.',
    );
  if (
    promise.version === 'reader-promise@7' &&
    promise.kind === 'CATEGORY_SET' &&
    /\b(?:cost|budget|spending|expenses?)\b/i.test(promise.topicSnapshot.title) &&
    b.type === 'list' &&
    b.items.some(
      (s) =>
        /(?:\bunknowns|\bquestions|\bcompletion status|\breview dates?|\bnot sure yet)\s*$/i.test(
          s,
        ) &&
        !promise.requiredNamedMembers.some(
          (name) => name.trim().toLowerCase() === s.trim().toLowerCase(),
        ),
    )
  )
    issues.push(
      'An expense-category promise needs expense groups, not planning-status or unknown-detail buckets. Preserve explicitly required names; otherwise author actual cost categories.',
    );
  if (
    promise.kind === 'COMPARISON' &&
    (b.type !== 'table' ||
      b.columns.length !== 3 ||
      b.rows.some(
        (r) =>
          r.length !== 3 ||
          r.some((c) => !c.trim()) ||
          (p.articleWriting !== 'WHOLE_ARTICLE' &&
            (r[0]!.length > 36 || r.slice(1).some((c) => c.length > 50))),
      ))
  )
    issues.push(
      'Comparison source needs complete concise differences (at most 50 characters per option cell) and named dimensions (at most 36 characters); explain their context in prose.',
    );
  if (promise.kind === 'STEP_PROCESS' && (b.type !== 'list' || b.ordered !== true))
    issues.push('A step process must preserve its actual action sequence as an ordered list.');
  if (promise.kind === 'TRACKER') {
    if (
      b.type !== 'table' ||
      b.columns.length < 2 ||
      b.columns.length > 4 ||
      !/^(?:day|week|month|period)$/i.test(b.columns[0] ?? '') ||
      !b.rows.every((r) => r.length === b.columns.length && r.slice(1).every((c) => c === ''))
    )
      issues.push(
        'A tracker must contain period rows and explicit blank recording columns. Repeated recording instructions or Done checkboxes are not a record.',
      );
  }
  if (promise.kind === 'REFERENCE') {
    if (
      b.type !== 'table' ||
      b.columns.join('|').toLowerCase() !== 'term|meaning' ||
      !b.rows.every((r) => r.length === 2 && r[0]!.trim().length > 0 && r[1]!.trim().length > 0)
    )
      issues.push(
        'A reference must own every Term and its Meaning; a name-only reference is incomplete.',
      );
  }
  if (['SCHEDULE', 'CHALLENGE'].includes(promise.kind) && b.type === 'list') {
    const actions = b.items.map((x) =>
      x
        .replace(/^(?:day|week|month)\s+\d+\s*[:.]\s*/i, '')
        .trim()
        .toLowerCase(),
    );
    if (new Set(actions).size !== actions.length)
      issues.push(
        'A schedule or challenge needs distinct source-owned actions for its periods, not repeated generic instructions.',
      );
  }
  if (promise.kind === 'DECISION_RULE') {
    const completeMap =
      p.decisionMap?.version === 'decision-map@2' && !!p.decisionMap.unknownOutcome;
    if (
      b.type !== 'table' ||
      b.columns.join('|').toLowerCase() !== 'if|choose' ||
      (completeMap
        ? b.rows.length < promise.minimumOutcomes
        : b.rows.length !== promise.minimumOutcomes) ||
      new Set(b.rows.map((r) => r[1]?.trim().toLowerCase())).size !==
        (completeMap ? b.rows.length : promise.minimumOutcomes) ||
      b.rows.some((r) => r.length !== 2 || r[0]!.trim().length < 8 || r[1]!.trim().length < 2)
    )
      issues.push(
        'Every distinct promised decision outcome needs one complete explicit condition and a stable outcome label. Never combine title choices.',
      );
    if (
      ['reader-promise@4', 'reader-promise@5'].includes(promise.version ?? '') &&
      (b.type !== 'table' ||
        b.caption !== DECISION_EVALUATION_CAPTION ||
        b.rows.at(-1)?.[0] !== 'Otherwise' ||
        b.rows.slice(0, -1).some((r) => /^otherwise$/i.test(r[0]?.trim() ?? '')))
    )
      issues.push(
        'A new decision must define ordered first-match evaluation in its source caption and finish with one Otherwise outcome. This covers unmatched cases without inventing conditions in prose; earlier conditions take priority.',
      );
    if (
      ['reader-promise@6', 'reader-promise@7'].includes(promise.version) &&
      (b.type !== 'table' ||
        b.caption !== (p.decisionMap ? DECISION_MAP_CAPTION : DECISION_EVALUATION_CAPTION) ||
        b.rows.some((r) => /^otherwise\b/i.test(r[0]?.trim() ?? '')))
    )
      issues.push(
        'Every fresh decision needs ordered first-match evaluation in its source caption and an explicit visible condition for each outcome, including the final row. Do not use an implicit Otherwise/default choice; unknown or unmatched cases stay unresolved.',
      );
  }
  const copy = b.type === 'list' ? b.items.join(' ') : b.rows.flat().join(' ');
  if (
    softPropositions(copy).some((x) =>
      ['empirical-claim', 'percentage', 'ratio', 'comparative-quantity'].includes(x.category),
    )
  )
    issues.push(
      'Canonical utility contains an unsupported measured or empirical assertion. Use reader-controlled conditions or checked numeric calculations.',
    );
  return issues;
}

/** Families describe truthful complete representations, not a promised
 * renderer/topology or permission to shorten the source. */
export function compatibleRepresentations(
  promise: ReaderPromise,
): ContentPackage['creativeRepresentations'] {
  switch (promise.kind) {
    case 'COUNTED_LIST':
    case 'CATEGORY_SET':
    case 'REFERENCE':
      return ['COMPLETE_LIST', 'GROUPED_REFERENCE'];
    case 'CHECKLIST':
    case 'STEP_PROCESS':
      return ['ORDERED_ACTIONS', 'COMPLETE_LIST'];
    case 'DECISION_RULE':
      return ['DECISION_BRANCHES'];
    case 'COMPARISON':
      return ['SIDE_BY_SIDE'];
    case 'WORKSHEET':
      return ['FILL_IN_FIELDS'];
    case 'TRACKER':
    case 'SCHEDULE':
    case 'CHALLENGE':
      return ['PERIOD_ACTIONS'];
    case 'CALCULATION':
      return ['CHECKED_CALCULATION'];
    default:
      return [];
  }
}

/** Presentation metadata is code-owned. A provider may suggest a secondary
 * calculation alongside the primary list; it cannot expand the primary
 * promise's representation families. No member/condition/source is changed. */
export function certifyPackageRepresentations(brief: PlanBrief, promise: ReaderPromise) {
  if (!brief.contentPackage) return null;
  const suggested = [...brief.contentPackage.creativeRepresentations];
  const compatible = compatibleRepresentations(promise);
  const primary = [...new Set(suggested.filter((r) => compatible.includes(r)))];
  brief.contentPackage = {
    ...brief.contentPackage,
    creativeRepresentations: primary.length ? primary : compatible,
  };
  return { suggested, certified: brief.contentPackage.creativeRepresentations };
}

export function packageContractIssues(brief: PlanBrief, promise: ReaderPromise): string[] {
  if (!brief.contentPackage) return [];
  const parsed = contentPackageSchema.safeParse(brief.contentPackage);
  if (!parsed.success) return ['Content package failed its bounded schema.'];
  const p = parsed.data,
    issues: string[] = [];
  if (
    p.articleWriting === 'WHOLE_ARTICLE' &&
    (p.version !== 'content-package@2' ||
      promise.version !== 'reader-promise@7' ||
      p.narrativeOutput ||
      p.narrativeComposition ||
      p.semanticClaims ||
      p.semanticContext ||
      p.evidencePacket ||
      p.factLedger)
  )
    issues.push(
      'Whole-article authoring requires its source-designed plan without experimental narrative contracts.',
    );
  if (['semantic-claims@1', 'evidence-first@1'].includes(p.narrativeComposition ?? '')) {
    issues.push(
      ...semanticContextSourceIssues(
        p.semanticContext,
        p.centralSource,
        p.secondarySources,
        promise,
      ),
    );
    if (p.version !== 'content-package@2' || p.authoringVersion !== 'article-skeleton@3')
      issues.push('Semantic realization requires the source-designed authoring contract.');
    try {
      verifySemanticClaims(brief);
      if (p.narrativeComposition === 'evidence-first@1') {
        if (!p.evidencePacket || !p.factLedger)
          throw new ContentPlanError(
            'Evidence authoring requires retrieved evidence and reviewed knowledge.',
          );
        verifyFactLedger(p.factLedger, p.evidencePacket, {
          promiseId: promise.id,
          topicInputHash: promise.inputHash,
        });
      }
    } catch (error) {
      issues.push(error instanceof Error ? error.message : 'Invalid semantic claim seal.');
    }
  } else if (p.semanticClaims)
    issues.push('Semantic claims require their explicit realization contract.');
  if (p.narrativeComposition !== 'evidence-first@1' && (p.evidencePacket || p.factLedger))
    issues.push('Research evidence requires its explicit evidence-first authoring contract.');
  issues.push(...editorialTaskDesignIssues(brief, promise));
  if (
    p.narrativeOutput &&
    (p.authoringVersion !== 'article-skeleton@3' || promise.version !== 'reader-promise@7')
  )
    issues.push('Plain-slot narrative requires the fresh sealed source authoring contract.');
  if (p.decisionMap) {
    if (promise.kind !== 'DECISION_RULE' || promise.version !== 'reader-promise@7')
      issues.push('A confirmed-input decision map belongs only to a fresh decision promise.');
    issues.push(...decisionMapSourceIssues(p.decisionMap, p.centralSource?.block));
  }
  if (p.authoringVersion && p.version !== 'content-package@2')
    issues.push('Skeleton authoring requires the source-designed package contract.');
  if (
    ['reader-promise@4', 'reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(
      promise.version ?? '',
    )
  ) {
    const b = p.centralSource?.block;
    const same = (s: string) => s.normalize('NFKC').trim().toLowerCase();
    if (promise.kind === 'CALCULATION') {
      if (
        ['reader-promise@6', 'reader-promise@7'].includes(promise.version) &&
        /\bcalculator\b/i.test(p.centralUtilityName)
      )
        issues.push(
          'A static checked worked example must not be titled a calculator. Name the calculation or worked example; no interactive input tool is supplied.',
        );
      if (['article-skeleton@2', 'article-skeleton@3'].includes(p.authoringVersion ?? '')) {
        for (const request of brief.calculationRequests ?? []) {
          if (
            request.kind === 'percent' &&
            (!request.labels ||
              new Set(Object.values(request.labels).map((s) => s.toLowerCase())).size !== 3 ||
              /^(?:value|total|percentage)$/i.test(request.labels.value) ||
              /^(?:value|total|percentage)$/i.test(request.labels.total))
          )
            issues.push(
              'A percentage source needs distinct semantic labels for its numerator, denominator and resulting share before sealing. Generic Value/Total labels are insufficient.',
            );
        }
      }
      if (b)
        issues.push(
          'A calculation source is code-owned; omit centralSource and use checked calculationRequests only.',
        );
      // Exact explicitly named assumptions in Topic Notes remain inputs, not
      // an invitation to manufacture a different illustrative example.
      const bindings = [
        ...promise.topicSnapshot.notes.matchAll(
          /\b([a-zA-Z][a-zA-Z0-9]*)\s*=\s*(-?\d+(?:\.\d+)?)/g,
        ),
      ];
      for (const binding of bindings) {
        const key = binding[1]!,
          value = Number(binding[2]);
        if (
          !(brief.calculationRequests ?? []).some(
            (r) => r.inputs[key as keyof typeof r.inputs] === value,
          )
        )
          issues.push(`Checked calculation did not preserve the explicitly supplied ${key} input.`);
      }
    }
    if (promise.kind === 'WORKSHEET' && b) {
      if (
        b.type !== 'table' ||
        b.columns.map(same).join('|') !== 'field|your entry' ||
        !b.rows.every((r) => r.length === 2 && r[0]!.trim() && r[1] === '')
      )
        issues.push(
          'A worksheet must be a vertical Field/Your entry form with named fields and genuinely blank entries.',
        );
    }
    if (b?.type === 'table' && ['WORKSHEET', 'REFERENCE'].includes(promise.kind)) {
      const labels = b.rows.map((r) => same(r[0] ?? ''));
      if (promise.requiredNamedMembers.some((name) => !labels.includes(same(name))))
        issues.push(
          'Exact named fields/terms must be actual row labels, not mentioned only in a caption or definition.',
        );
    }
    if (b?.type === 'table' && promise.kind === 'TRACKER') {
      const fields =
        promise.topicSnapshot.notes
          .match(/\brecording fields\s*:\s*([^.!?\n]+)/i)?.[1]
          ?.split(/\s*[|;]\s*/)
          .map(same) ?? [];
      if (fields.some((field) => !b.columns.slice(1).map(same).includes(field)))
        issues.push(
          'A tracker must preserve every explicitly named recording column from Topic Notes.',
        );
    }
    if (b?.type === 'table' && promise.kind === 'COMPARISON') {
      const dimensions = promise.topicSnapshot.notes.match(
        /\b(?:use|required)\s+(\d+)\s+dimensions?\s*:\s*([^.!?\n]+)/i,
      );
      if (dimensions) {
        const names = dimensions[2]!.split(/\s*[|;]\s*/).map(same);
        const labels = b.rows.map((r) => same(r[0] ?? ''));
        if (b.rows.length !== Number(dimensions[1]) || names.some((name) => !labels.includes(name)))
          issues.push(
            'A comparison must preserve the exact requested dimensions as complete source rows.',
          );
      }
    }
  }
  if (
    !/[a-z0-9]/i.test(p.centralUtilityName) ||
    (/\b(?:and|or|nor|but|that|which|to|of|for|with|without|your|the|a|an|in|on|at|by|from|per)[.!?:;,\s]*$/i.test(
      p.centralUtilityName,
    ) &&
      // An infinitive relative phrase can strand its preposition: the noun
      // before "to" supplies its object. This is not a missing noun tail.
      // Only the fresh practical contract gains this grammar correction;
      // historical seals keep the contract used when they were authored.
      !(
        promise.origin === 'TOPIC_PACKAGE' &&
        /\b[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)*\s+to\s+(?:plan|budget|prepare|save)\s+for[.!?\s]*$/i.test(
          p.centralUtilityName,
        )
      ))
  )
    issues.push(
      'The canonical utility name must be a complete reader-facing phrase, never punctuation or a dangling connective.',
    );

  if (
    p.promiseId !== promise.id ||
    p.topicInputHash !== promise.inputHash ||
    brief.utilityPlan?.promiseId !== promise.id
  )
    issues.push('Content package changed the original topic promise.');
  for (const source of [p.centralSource, ...(p.secondarySources ?? [])].filter(
    (x) => x !== undefined,
  )) {
    const copy =
      source.block.type === 'list'
        ? source.block.items.join(' ')
        : source.block.rows.flat().join(' ');
    if (wordFinancialQuantities(copy, Boolean(p.narrativeComposition)).length)
      issues.push(
        'Canonical package source cannot introduce spelled-out monetary assumptions; quantitative inputs belong to checked calculation requests.',
      );
  }
  if (p.version === 'content-package@2') issues.push(...designedSourceIssues(p, promise));
  const indices = p.articleSections.map((s) => s.sectionIndex);
  if (
    new Set(indices).size !== indices.length ||
    indices.length !== brief.outline.length ||
    indices.some((i) => !brief.outline[i])
  )
    issues.push('Every article section needs exactly one source-bound explanation role.');
  const central = p.articleSections
    .filter((s) => s.role === 'CENTRAL')
    .map((s) => s.sectionIndex)
    .sort((a, b) => a - b);
  const planned = [...(brief.utilityPlan?.sourceSections ?? [])].sort((a, b) => a - b);
  if (JSON.stringify(central) !== JSON.stringify(planned))
    issues.push('Central article sections differ from the canonical utility source sections.');
  if (p.centralSource && (planned.length !== 1 || planned[0] !== p.centralSource.sectionIndex))
    issues.push(
      'The explicit central source must be bound to its single canonical article section.',
    );
  const secondary = p.secondarySources ?? [];
  if (
    new Set(secondary.map((s) => s.sectionIndex)).size !== secondary.length ||
    secondary.some(
      (s) =>
        !p.articleSections.some(
          (role) => role.sectionIndex === s.sectionIndex && role.role === 'SECONDARY',
        ),
    )
  )
    issues.push('Explicit secondary sources need distinct, declared secondary article sections.');
  const optional = promise.kind === 'ARTIFACT_OPTIONAL';
  const missing = !!brief.utilityPlan?.missingReasons?.length && !planned.length;
  if (!optional && !missing && (!central.length || !p.creativeRepresentations.length))
    issues.push(
      'The article package needs a complete central source and compatible representation.',
    );
  const compatible = compatibleRepresentations(promise);
  if (
    new Set(p.creativeRepresentations).size !== p.creativeRepresentations.length ||
    p.creativeRepresentations.some((r) => !compatible.includes(r))
  )
    issues.push('Creative representations do not match the original utility family.');
  const headings = brief.outline.map((s) => s.heading.trim().toLowerCase());
  if (new Set(headings).size !== headings.length)
    issues.push('Article package section headings must be distinct for exact source placement.');
  return issues;
}

export function assertContentPackage(brief: PlanBrief, promise?: ReaderPromise) {
  if (!brief.contentPackage) return;
  if (!promise) throw new ContentPlanError('Content package has no original reader promise.');
  const issues = packageContractIssues(brief, promise);
  if (issues.length) throw new ContentPlanError(issues.join(' '));
}

/** Validate narrative BEFORE assembly: appending a lost canonical object at
 * the end is not successful authorship. Exact source blocks remain code-owned. */
export function packageNarrativeIssues(blocks: readonly Block[], plan: ContentPlan): string[] {
  const p = plan.briefSnapshot.contentPackage;
  if (!p) return [];
  const issues: string[] = [];
  const headings = blocks.flatMap((b, index) =>
    b.type === 'heading' ? [{ index, text: b.text.trim().toLowerCase() }] : [],
  );
  for (const section of p.articleSections.filter(
    (s) => s.role === 'CENTRAL' || plan.objects.some((o) => o.sourceSections[0] === s.sectionIndex),
  )) {
    const title = plan.briefSnapshot.outline[section.sectionIndex]!.heading;
    const hits = headings.filter((h) => h.text === title.trim().toLowerCase());
    if (hits.length !== 1) {
      issues.push(`Central source section "${title}" must appear exactly once.`);
      continue;
    }
    const start = hits[0]!.index,
      end = headings.find((h) => h.index > start)?.index ?? blocks.length;
    if (
      !blocks
        .slice(start + 1, end)
        .some((b) => b.type === 'paragraph' && b.text.trim().length >= 40)
    )
      issues.push(
        `Explain the utility naturally in "${title}"; a heading and inserted object alone are insufficient.`,
      );
  }
  return [...issues, ...packageProseIssues(blocks, plan)];
}

/** The unchanged prose guard, reusable for a single narrative slot. Section
 * placement remains a separate document contract; a slot cannot author it. */
export function packageProseIssues(blocks: readonly Block[], plan: ContentPlan): string[] {
  const p = plan.briefSnapshot.contentPackage;
  if (!p) return [];
  const issues: string[] = [
    ...narrativeQualityIssues(blocks, plan),
    ...repeatedContextIssues(blocks, plan),
  ];
  const normalized = (text: string) =>
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!?]+$/, '');
  const prose = normalized(
    blocks
      .flatMap((b) =>
        b.type === 'paragraph' || b.type === 'callout'
          ? [b.text]
          : b.type === 'faq'
            ? b.items.map((i) => i.a)
            : [],
      )
      .join(' '),
  );
  // Future package prose cannot use spelled-out money to bypass numerical
  // ownership. Use the plan's checked numeric notation, or qualitative prose.
  // The historical scanner's advisory policy and sealed source blocks are unchanged.
  const unboundWordAmounts = wordFinancialQuantities(prose, Boolean(p.narrativeComposition));
  if (unboundWordAmounts.length)
    issues.push(
      `Package narrative contains spelled-out currency or a financial fraction (${unboundWordAmounts.join(', ')}). Use exact checked plan facts in numeric notation or rewrite qualitatively; never introduce unowned money or decision thresholds.`,
    );
  if (p.version === 'content-package@2') {
    issues.push(...packageOperationIssues(prose, plan));
    if (blocks[0]?.type !== 'paragraph')
      issues.push(
        'Open with a brief useful paragraph answering the reader need before the first heading.',
      );
    const quantitative = scanPropositions(
      prose,
      plan.internalLinks.map((l) => l.title),
    ).filter(
      (x) =>
        x.confidence === 'hard' ||
        ['empirical-claim', 'percentage', 'ratio', 'comparative-quantity'].includes(x.category),
    );
    if (quantitative.length)
      issues.push(
        'Narrative introduced an unowned measured assertion. Explain the sealed calculation qualitatively; code inserts its exact numeric facts. Unsupported empirical or percentage claims cannot be prose decoration.',
      );
    if (
      /\b(?:central utility|canonical (?:source|object|utility)|sealed plan|source.object id|content plan)\b/i.test(
        prose,
      )
    )
      issues.push(
        'Reader-facing article contains planning terminology rather than a natural explanation.',
      );
    const sentences = prose.split(/(?<=[.!?])\s+/).filter((x) => x.length >= 80);
    if (new Set(sentences).size !== sentences.length)
      issues.push(
        'Narrative repeats complete explanatory sentences; each section must add reader value.',
      );
    issues.push(...decisionNarrativeIssues(prose, plan));
  }
  for (const object of plan.objects) {
    const members =
      object.block.type === 'list'
        ? object.block.items
        : object.block.type === 'table'
          ? object.block.rows.map((r) => r.join(' '))
          : [];
    const substantial = members.map(normalized).filter((m) => m.length >= 30);
    const fresh10 = [
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(p.narrativeOutput ?? '');
    const paragraphs = blocks.flatMap((b) =>
      b.type === 'paragraph' || b.type === 'callout'
        ? [normalized(b.text)]
        : b.type === 'faq'
          ? b.items.map((i) => normalized(i.a))
          : [],
    );
    // Mentioning focused entries in separate explanations is not a duplicate
    // partial list. Complete-set copying anywhere, or a substantial set copied
    // into one paragraph, still fails before assembly and on reverification.
    const distributedUse =
      [
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(p.narrativeOutput ?? '') &&
      ['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '') &&
      developedMemberReferences(substantial, paragraphs);
    const repeated = fresh10
      ? (substantial.every((m) => prose.includes(m)) && !distributedUse) ||
        paragraphs.some(
          (copy) =>
            substantial.filter((m) => copy.includes(m)).length >=
            Math.max(2, Math.ceil(substantial.length / 2)),
        )
      : substantial.filter((m) => prose.includes(m)).length >=
        Math.max(2, Math.ceil(substantial.length / 2));
    if (substantial.length >= 2 && repeated)
      issues.push(
        'Narrative repeats the canonical member set verbatim. Explain its use and limitations instead of disguising a duplicate list/table as prose.',
      );
  }
  if (blocks.some((b) => b.type === 'list' || b.type === 'table' || b.type === 'example'))
    issues.push(
      'Narrative authored an unowned structured utility. Canonical lists, tables and calculations are inserted from the sealed plan.',
    );
  return issues;
}

// Keep the existing explicit branch contradiction guard independent of old
// prose-style checks so whole-article writing preserves this hard boundary.
function decisionNarrativeIssues(prose: string, plan: ContentPlan): string[] {
  if (plan.readerPromise?.kind !== 'DECISION_RULE') return [];
  const normalized = (text: string) =>
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!?]+$/, '');
  const rows = plan.objects.flatMap((o) =>
    o.block.type === 'table' && o.block.columns[1]?.toLowerCase() === 'choose' ? o.block.rows : [],
  );
  return normalized(prose)
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) => {
      const restates = rows.some((row) => {
        const label = normalized(row[1] ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return (
          label &&
          new RegExp(`\\b(?:choose|pick|lean toward|go with)\\s+${label}\\b`).test(sentence) &&
          /\b(?:if|when|unless)\b/.test(sentence)
        );
      });
      return restates && !rows.some((row) => sentence.includes(normalized(row[0] ?? '')))
        ? [
            'Narrative authors a separate condition-to-outcome rule. The canonical table owns executable conditions; explain use and limitations without introducing or paraphrasing another rule.',
          ]
        : [];
    });
}

/** Explicit contradictions and unsupported population claims are blockers,
 * not a claim that arbitrary natural-language truth is decidable by regex. */
export function packageOperationIssues(prose: string, plan: ContentPlan): string[] {
  if (plan.briefSnapshot.contentPackage?.version !== 'content-package@2') return [];
  const issues: string[] = [];
  const copy = prose.toLowerCase();
  const sentences = copy.split(/(?<=[.!?])\s+/);
  const populationSentences = [
    'plain-slot@9',
    'plain-slot@10',
    'plain-slot@11',
    'plain-slot@12',
    'plain-slot@13',
    'plain-slot@14',
    'plain-slot@15',
    'plain-slot@16',
    'plain-slot@17',
    'plain-slot@18',
    'plain-slot@19',
    'plain-slot@20',
    'plain-slot@21',
    'plain-slot@22',
    'plain-slot@23',
    'plain-slot@24',
    'plain-slot@25',
    'plain-slot@26',
    'plain-slot@27',
    'plain-slot@28',
    'plain-slot@29',
    'plain-slot@30',
    'plain-slot@31',
    'plain-slot@32',
    'plain-slot@33',
    'plain-slot@34',
    'plain-slot@35',
  ].includes(plan.briefSnapshot.contentPackage.narrativeOutput ?? '')
    ? sentences.map(populationAssertionCopy)
    : sentences;
  const affirmative = (sentence: string) =>
    !/\b(?:not|never|don't|do not|cannot|can't|doesn't|does not|isn't|is not|avoid)\b/.test(
      sentence,
    );
  if (
    populationSentences.some(
      (s) =>
        !/\b(?:do not|don't|never)\s+(?:assume|claim|assert|say)\b/.test(s) &&
        /\b(?:most|many|the majority of|typical|average)\s+(?:people|households|families|shoppers|users|readers)\b|\bpeople\s+(?:usually|typically|often|tend to)\b/.test(
          s,
        ),
    )
  )
    issues.push(
      'Narrative makes an unsupported population claim; explain reader choices without claiming what most or typical people do.',
    );
  const kind = plan.readerPromise?.kind;
  if (
    kind === 'TRACKER' &&
    sentences.some(
      (s) =>
        affirmative(s) &&
        /\b(?:one|a|each|every|new)\s+row\s+(?:per|for(?:\s+(?:each|every))?)\s+(?:purchase|transaction|item|expense)\b|\bunlimited\s+(?:rows|entries|records)\b/.test(
          s,
        ),
    )
  )
    issues.push(
      'Tracker instructions contradict its period rows: explain one record per labeled period, not per purchase or unlimited entries.',
    );
  if (
    kind === 'WORKSHEET' &&
    sentences.some(
      (s) =>
        affirmative(s) &&
        /\b(?:one|a|each|every|new)\s+row\s+(?:per|for(?:\s+(?:each|every))?)\s+(?:purchase|supply|item|person|expense)\b/.test(
          s,
        ),
    )
  )
    issues.push(
      'Worksheet instructions contradict its vertical field form: rows are named fields for one plan, not separate items.',
    );
  if (
    kind === 'REFERENCE' &&
    sentences.some(
      (s) =>
        affirmative(s) &&
        /\bmutually exclusive\b|\b(?:exactly|only) one\s+(?:label|term|category)\b/.test(s),
    )
  )
    issues.push(
      'Reference prose invents exclusive classification; meanings alone do not establish a one-label decision rule.',
    );
  if (
    kind === 'DECISION_RULE' &&
    !['reader-promise@4', 'reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(
      plan.readerPromise?.version ?? '',
    ) &&
    sentences.some(
      (s) =>
        affirmative(s) &&
        /\b(?:every|each|all)\s+(?:case|scenario|situation)s?\b[^.!?]{0,70}\b(?:exactly|only) one\s+(?:outcome|choice|answer)\b/.test(
          s,
        ),
    )
  )
    issues.push(
      'Decision prose claims exhaustive exclusive coverage that the natural-language table has not proved.',
    );
  return issues;
}

export function packageTitleIssues(title: string, plan: ContentPlan): string[] {
  if (!plan.briefSnapshot.contentPackage || !plan.readerPromise) return [];
  const original = plan.readerPromise;
  const current = deriveReaderPromise(
    { ...original.topicSnapshot, title },
    original.origin,
    original.version,
  );
  return current.kind !== original.kind ||
    current.cardinality !== original.cardinality ||
    JSON.stringify(current.periodRequirement) !== JSON.stringify(original.periodRequirement) ||
    (isDesignedReaderPromise(original) &&
      (current.minimumOutcomes !== original.minimumOutcomes ||
        original.requiredOutcomeSubjects.some(
          (words) =>
            !current.requiredOutcomeSubjects.some((currentWords) =>
              words.every((word) => currentWords.includes(word)),
            ),
        )))
    ? ['Article title changed the sealed utility type, completeness or period promise.']
    : [];
}

export function articlePackageInstructions(plan: ContentPlan): string {
  const p = plan.briefSnapshot.contentPackage;
  if (!p) return '';
  return `ARTICLE + UTILITY PACKAGE\nOriginal search/reader intent: ${p.readerIntent}\nCentral utility: ${p.centralUtilityName}\nThe sealed plan owns all members, counts, conditions, branches and numbers. You explain this useful object; you never independently redesign it.\n${packageOperationInstructions(plan)}\nSection roles and explanation goals: ${JSON.stringify(p.articleSections.map((s) => ({ ...s, heading: plan.briefSnapshot.outline[s.sectionIndex]!.heading })))}\nReturn narrative paragraphs, exact planned headings, useful callouts and optional FAQs. Do not author lists, tables or examples: code inserts the canonical source objects exactly once below their source headings. Every CENTRAL heading must occur exactly once and have a useful explanatory paragraph. Place it early enough to answer the search intent, before secondary maintenance. Explain why/how a reader uses the object; do not restate each member in prose. Support sections should add practical context, limitations or application, not duplicate the object. Never mention Pinterest, source-object IDs, seals or implementation machinery to the reader. Keep the article useful without its creative. Do not paste numbered members into paragraphs or repeat canonical member wording. Never introduce monetary assumptions outside the sealed plan, including amounts or fractions written as words. Never add a new numeric decision threshold outside the canonical conditions. Use exact checked plan quantities in numeric notation or explain qualitatively. Do not invent claims about typical people, the most common mistake, frequency, prevalence or guaranteed results; those require verified source evidence. Avoid formulaic intros, recap loops, generic motivational filler and quota padding. Finish with a concrete next action only when it adds value.`;
}

/** The table's physical recording operation is code-owned, just like its
 * cells. Do not ask the writer to infer row meaning from the subject alone. */
export function packageOperationInstructions(plan: ContentPlan): string {
  if (plan.briefSnapshot.contentPackage?.version !== 'content-package@2') return '';
  const kind = plan.readerPromise?.kind;
  const tables = plan.objects.flatMap((o) => (o.block.type === 'table' ? [o.block] : []));
  if (
    ['article-skeleton@2', 'article-skeleton@3'].includes(
      plan.briefSnapshot.contentPackage.authoringVersion ?? '',
    )
  ) {
    if (kind === 'TRACKER' || kind === 'WORKSHEET')
      return 'RECORD CONTRACT: The printed rows, fields and period labels stay exactly as supplied. Explain recording the information those labels request; do not infer one transaction per period, new totals, thresholds or a required recording cadence. The reader can keep supplemental notes or extend their own record. Immutability of published source does not prohibit reader-owned additions. A blank field has no factual or legal implication.';
    if (kind === 'DECISION_RULE')
      return 'DECISION CONTRACT: Code displays every complete branch and its exact evaluation instruction. Prose explains gathering and verifying the requested information, recording an unresolved input or recording the table result. Never define an outcome label, interpret or paraphrase a branch, add an eligibility test, or map any condition to any choice. Do not convert unknown into false. State the reading procedure once.';
  }
  if (kind === 'TRACKER')
    return tables
      .map(
        (t) =>
          `RECORDING CONTRACT: Exactly ${t.rows.length} rows, one row per ${t.columns[0]}. The recording columns are ${JSON.stringify(t.columns.slice(1))}. Row labels are ${JSON.stringify(t.rows.map((r) => r[0]))}. Explain that exact record. Do not describe one row per purchase/item/transaction, unlimited entries, or a column that is absent. Additional records would require a separate copy, not imaginary rows in this object.`,
      )
      .join('\n');
  if (kind === 'WORKSHEET')
    return tables
      .map(
        (t) =>
          `FORM CONTRACT: One vertical form. Its rows are field labels ${JSON.stringify(t.rows.map((r) => r[0]))}; the second column is the corresponding blank entry. The rows are NOT separate purchases, supplies, people or periods. Explain completing the fields for one plan; a separate plan would require a separate copy.`,
      )
      .join('\n');
  if (kind === 'REFERENCE')
    return 'REFERENCE CONTRACT: Explain the exact definitions. Do not infer mutual exclusivity, an ordering, a decision tree or that every item must receive exactly one label. Those relationships require explicit source evidence; a vocabulary table does not establish them.';
  if (kind === 'COMPARISON')
    return 'COMPARISON CONTRACT: Explain only the named dimensions and exact option cells. Do not infer bank/app/card features, costs, convenience, safety or typical-user results. A budgeting-method comparison is not a product specification.';
  if (kind === 'DECISION_RULE')
    return ['reader-promise@6', 'reader-promise@7'].includes(plan.readerPromise?.version ?? '')
      ? 'DECISION CONTRACT: Every outcome owns its complete visible condition. Code explains ordered first-match evaluation. Unknown inputs and cases matching none of the visible conditions remain unresolved; there is no Otherwise/default outcome. Do not duplicate the code reading protocol, paraphrase branches, assign a fallback, invent a new rule or claim conditions are mutually exclusive.'
      : ['reader-promise@4', 'reader-promise@5'].includes(plan.readerPromise?.version ?? '')
        ? 'DECISION CONTRACT: Apply the table from top to bottom; the first matching row decides. The last Otherwise row applies only when no earlier row matches. Explain this evaluation once without duplicating or paraphrasing conditions, inventing a new rule or claiming the underlying conditions are mutually exclusive.'
        : 'DECISION CONTRACT: The table owns every condition-to-outcome mapping. Do not add or paraphrase a rule in prose. Do not claim every scenario has exactly one outcome unless coverage and exclusivity are explicitly established. If no source condition applies, state that this guide does not decide that case; never guess an outcome.';
  if (kind === 'SCHEDULE' || kind === 'CHALLENGE')
    return `PERIOD CONTRACT: Actions belong to their exact ${plan.readerPromise?.periodRequirement?.unit ?? 'source'} labels. Explain how to use the sequence without promising that its duration guarantees readiness, savings or success. Do not recap all period actions in multiple sections.`;
  return 'Explain the operation without repeating its complete sequence in an introduction, application and conclusion. Each narrative section must add a different practical point.';
}

/** Revalidate source placement after repairs/edits too. Source identity and
 * member completeness are checked separately by the existing seal verifier. */
export function packageArticleIssues(blocks: readonly Block[], plan: ContentPlan): string[] {
  const p = plan.briefSnapshot.contentPackage;
  if (!p) return [];
  const narrative = blocks.filter((b) => !b.sourceObjectId);
  const issues =
    p.articleWriting === 'WHOLE_ARTICLE' ? [] : packageNarrativeIssues(narrative, plan);
  if (p.articleWriting === 'WHOLE_ARTICLE') {
    const texts = narrative.flatMap((b) =>
      b.type === 'paragraph' || b.type === 'heading'
        ? [b.text]
        : b.type === 'callout'
          ? [b.title ?? '', b.text]
          : b.type === 'faq'
            ? b.items.flatMap((item) => [item.q, item.a])
            : [],
    );
    if (texts.some((text) => wordFinancialQuantityTokens(text).length))
      issues.push(
        'Whole-article prose contains unowned spelled-out financial amounts, percentages or fractions.',
      );
    issues.push(...obviousCanonicalDuplicateIssues(narrative, plan.objects));
  }
  for (const role of p.articleSections.filter(
    (s) => s.role === 'CENTRAL' || plan.objects.some((o) => o.sourceSections[0] === s.sectionIndex),
  )) {
    const title = plan.briefSnapshot.outline[role.sectionIndex]!.heading.trim().toLowerCase();
    const start = blocks.findIndex(
      (b) => b.type === 'heading' && b.text.trim().toLowerCase() === title,
    );
    const next = blocks.findIndex((b, i) => i > start && b.type === 'heading');
    const end = next < 0 ? blocks.length : next;
    const objects = plan.objects.filter((o) => o.sourceSections[0] === role.sectionIndex);
    for (const object of objects) {
      const index = blocks.findIndex((b) => b.sourceObjectId === object.id);
      if (start < 0 || index <= start || index >= end)
        issues.push(
          `Canonical utility moved outside its planned article section "${plan.briefSnapshot.outline[role.sectionIndex]!.heading}".`,
        );
    }
  }
  return issues;
}
