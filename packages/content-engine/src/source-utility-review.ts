import { comparisonDimensionIssues } from './comparison-dimension-quality';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { TextGenerationProvider, GenerationMetadata } from '@budgettrellis/ai';
import type { PlanBrief } from './content-plan';
import type { BriefVariables } from './prompts';
import { GenerationContractError } from './validation-error';
import { previewCheckedCalculations } from './plan-catalog';
import { freshSourceOperationIssues } from './source-operation-adequacy';
import { authorizedFactClaims } from './evidence';

/** A failed additional receipt is not permission for another source candidate. */
export class SourceUtilityReviewReceiptError extends GenerationContractError {}

const issueSchema = z
  .object({
    kind: z.enum([
      'MISSING_INPUT',
      'UNSUPPORTED_PROPERTY',
      'ARBITRARY_CHOICE',
      'UNRESOLVED_ACTION',
      'DIMENSION_MISMATCH',
    ]),
    quote: z.string().min(2).max(400),
    reason: z.string().min(15).max(700),
  })
  .strict();
const schema = z.object({ issue: issueSchema.nullable() }).strict();

/** Fresh planning only. Code still proves cardinality, source shape, complete
 * confirmed states and exact outcomes. This bounded review can reject, never
 * override those gates or edit a source. Old seals are never sent for review. */
export async function reviewFreshSourceUtility(
  provider: TextGenerationProvider,
  brief: PlanBrief,
  vars: BriefVariables,
): Promise<{ issues: string[]; meta?: GenerationMetadata }> {
  const pkg = brief.contentPackage;
  if (
    (pkg?.narrativeComposition !== 'evidence-first@1' &&
      ![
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
      ].includes(pkg?.narrativeOutput ?? '')) ||
    vars.readerPromise?.kind === 'ARTIFACT_OPTIONAL' ||
    brief.utilityPlan?.missingReasons?.length
  )
    return { issues: [] };
  if (!pkg) return { issues: [] };
  const fresh16 = [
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
  ].includes(pkg.narrativeOutput ?? '');
  const fresh15 = fresh16 || pkg.narrativeOutput === 'plain-slot@15';
  const fresh14 = fresh15 || pkg.narrativeOutput === 'plain-slot@14';
  const fresh13 = fresh14 || pkg.narrativeOutput === 'plain-slot@13';
  const fresh11 =
    pkg.narrativeOutput === 'plain-slot@11' || pkg?.narrativeOutput === 'plain-slot@12' || fresh13;
  const fresh10 = fresh11 || pkg.narrativeOutput === 'plain-slot@10';
  const fresh9 = fresh10 || pkg.narrativeOutput === 'plain-slot@9';
  const fresh8 = fresh9 || pkg.narrativeOutput === 'plain-slot@8';
  const fresh7 = fresh8 || pkg.narrativeOutput === 'plain-slot@7';
  const fresh6 = [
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
  ].includes(pkg.narrativeOutput ?? '');
  const fresh5 = fresh6 || pkg.narrativeOutput === 'plain-slot@5';
  const fresh4 = fresh5 || pkg.narrativeOutput === 'plain-slot@4';
  const actionCopy = pkg.centralSource?.block;
  const actions =
    actionCopy?.type === 'list'
      ? actionCopy.items
      : actionCopy?.type === 'table'
        ? actionCopy.rows.flat()
        : [];
  const irreversible = actions.some((copy) =>
    /(?:^|[.!?;:]\s*)(?:then )?(?:pay|purchase|buy|discard|delete|shred|recycle|dispose|toss)\b|\b(?:toss[- ]pile|act on (?:it|them|the receipts))\b/i.test(
      copy,
    ),
  );
  const kind = vars.readerPromise?.kind;
  const operationIssues = freshSourceOperationIssues(brief, kind);
  if (operationIssues.length) return { issues: operationIssues };
  const fresh25 = [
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
  ].includes(pkg.narrativeOutput ?? '');
  if (fresh25 && kind === 'COMPARISON') {
    const duplicates = comparisonDimensionIssues(brief);
    if (duplicates.length) return { issues: duplicates };
  }
  const allowedKinds = [
    'UNSUPPORTED_PROPERTY',
    'DIMENSION_MISMATCH',
    ...(fresh25 && kind === 'COMPARISON' ? ['REDUNDANT_DIMENSION'] : []),
    ...(['plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
      pkg.narrativeOutput ?? '',
    ) &&
    kind === 'COUNTED_LIST' &&
    pkg.secondarySources?.length
      ? ['INSUFFICIENT_SUPPORT']
      : []),
    ...((fresh6
      ? ['DECISION_RULE', 'WORKSHEET', 'CALCULATION', 'STEP_PROCESS', 'SCHEDULE', 'CHALLENGE']
      : ['DECISION_RULE', 'WORKSHEET', 'CALCULATION']
    ).includes(kind ?? '')
      ? ['MISSING_INPUT']
      : []),
    ...(['DECISION_RULE', 'COMPARISON'].includes(kind ?? '') ? ['ARBITRARY_CHOICE'] : []),
    ...((
      fresh5
        ? kind === 'DECISION_RULE' || irreversible
        : ['DECISION_RULE', 'CHECKLIST', 'STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(
            kind ?? '',
          )
    )
      ? ['UNRESOLVED_ACTION']
      : []),
  ];
  const scopedSchema = fresh4
    ? z
        .object({
          issue: issueSchema
            .extend({ kind: z.enum(allowedKinds as [string, ...string[]]) })
            .nullable(),
        })
        .strict()
    : schema;
  const source = {
    name: pkg.centralUtilityName,
    block: pkg.centralSource?.block,
    decisionMap: pkg.decisionMap,
    calculationRequests: brief.calculationRequests,
    ...([
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(pkg.narrativeOutput ?? '') && pkg.secondarySources?.length
      ? { secondarySources: pkg.secondarySources }
      : {}),
    ...(fresh7 && brief.calculationRequests?.length
      ? { checkedCalculations: previewCheckedCalculations(brief.calculationRequests) }
      : {}),
  };
  const wire = JSON.stringify(source);
  // A budget comparison needs a spending side as well as reader-owned funds.
  // Do not infer amounts or add fields to the response; reject for a new brief.
  if (vars.readerPromise?.kind === 'WORKSHEET' && /\bbudget\b/i.test(vars.topicTitle)) {
    const b = pkg.centralSource?.block;
    if (
      b?.type === 'table' &&
      b.rows.every(([label]) =>
        /^(?:(?:available|remaining|total) (?:funds|money|balance|limit)|notes?|date|purpose|project name|item name)$/i.test(
          (label ?? '').trim(),
        ),
      ) &&
      !b.rows.some(([label]) =>
        /\b(?:cost|costs|expense|expenses|spending|price|allocation|allocated|assigned|planned amount|amount needed)\b/i.test(
          label ?? '',
        ),
      )
    )
      return {
        issues: [
          'A budget worksheet needs a named planned spending/cost input; available funds alone cannot represent the promised budget. Preserve required fields and supply the missing reader-owned input in a complete replacement source.',
        ],
      };
  }
  if (fresh4 && kind === 'COMPARISON') {
    const b = pkg.centralSource?.block;
    if (
      fresh6 &&
      b?.type === 'table' &&
      b.rows.some((row) => /\b(?:shortfall|surplus)\b/i.test(row[0] ?? '')) &&
      !/\b(?:expected|planned|required|needed|target|agreed) (?:contributions?|amounts?|spending|expenses?|costs?|balance|payments?|totals?)\b|\b(?:bills?|payments?|expenses?) (?:due|owed)\b|\b(?:spending|funds|costs) (?:limit|target)\b/i.test(
        [...b.columns, ...b.rows.flat()].join(' '),
      )
    )
      return {
        issues: [
          'An adequacy comparison needs its explicit expected contribution or spending baseline in the complete visible dimensions/cells. A gap appearing in a balance/log alone cannot establish shortfall or surplus.',
        ],
      };
    if (
      fresh5 &&
      b?.type === 'table' &&
      b.columns
        .slice(1)
        .some(
          (label, i) =>
            /\bspreadsheet\b/i.test(label) &&
            !/\b(?:formula|configured|setup|calculated|calculating)\b/i.test(label) &&
            b.rows.some((row) =>
              /\b(?:formula sums|formulas? .*(?:update|automatic)|automatic(?:ally)? .*(?:sum|total))\b/i.test(
                row[i + 1] ?? '',
              ),
            ),
        )
    )
      return {
        issues: [
          'Automatic spreadsheet totals require an explicitly configured formula-based alternative. A generic format name does not establish its setup; preserve the dimension and state the actual reader-chosen configuration.',
        ],
      };
    if (
      b?.type === 'table' &&
      b.rows.some(
        (row) =>
          /\b(?:shortfall|surplus)\b/i.test(row[0] ?? '') &&
          row
            .slice(1)
            .some(
              (cell) =>
                /\b(?:balance (?:drops|rises|falls)|(?:log|contribution) falls behind)\b/i.test(
                  cell,
                ) && !/\b(?:expected|planned|required|needed|target|budget)\b/i.test(cell),
            ),
      )
    )
      return {
        issues: [
          'A balance change or a smaller contribution does not establish shortfall/surplus. The comparison needs its actual expected baseline before asserting adequacy.',
        ],
      };
  }
  const fresh20 = [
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
  ].includes(pkg.narrativeOutput ?? '');
  const request = {
    task: 'brief.source-review',
    promptVersion: vars.factLedger
      ? 'source-utility-review@evidence1'
      : ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(pkg.narrativeOutput ?? '')
        ? 'source-utility-review@19'
        : ['plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
              pkg.narrativeOutput ?? '',
            )
          ? 'source-utility-review@18'
          : [
                'plain-slot@28',
                'plain-slot@29',
                'plain-slot@30',
                'plain-slot@31',
                'plain-slot@32',
                'plain-slot@33',
                'plain-slot@34',
                'plain-slot@35',
              ].includes(pkg.narrativeOutput ?? '')
            ? 'source-utility-review@17'
            : pkg.narrativeOutput === 'plain-slot@27'
              ? 'source-utility-review@16'
              : fresh25
                ? 'source-utility-review@15'
                : fresh20
                  ? 'source-utility-review@14'
                  : fresh16
                    ? 'source-utility-review@13'
                    : fresh15
                      ? 'source-utility-review@12'
                      : fresh14
                        ? 'source-utility-review@11'
                        : fresh13
                          ? 'source-utility-review@10'
                          : fresh11
                            ? 'source-utility-review@9'
                            : fresh10
                              ? 'source-utility-review@8'
                              : fresh9
                                ? 'source-utility-review@7'
                                : fresh8
                                  ? 'source-utility-review@6'
                                  : fresh7
                                    ? 'source-utility-review@5'
                                    : fresh6
                                      ? 'source-utility-review@4'
                                      : fresh5
                                        ? 'source-utility-review@3'
                                        : fresh4
                                          ? 'source-utility-review@2'
                                          : 'source-utility-review@1',
    temperature: 0,
    thinkingBudget: fresh13 ? 1024 : 0,
    ...(fresh13 ? { thinkingEffort: 'low' as const } : {}),
    maxOutputTokens: fresh14 ? 8192 : fresh13 ? 4096 : 1200,
    schemaHint: zodToJsonSchema(scopedSchema, { $refStrategy: 'none' }),
    system:
      (vars.factLedger
        ? 'POSITIVE EVIDENCE: Independently assess whether each factual central-source difference, definition, condition or relationship is supported by the reviewedRelations, with identical scope, financial roles and recommendation strength. A relation absent from those facts cannot be authorized merely because its nouns occur in the research. Reader-controlled tool configurations and exact operator requirements remain distinct from external factual claims. Research cannot replace the promised utility.\n'
        : '') +
      (vars.semanticClaims === 'semantic-claims@1'
        ? 'SEMANTIC SOURCE AUTHORITY: The supplied Topic/Notes are constraints and evidence; a generated utility is a locally proposed reader tool. Its labels, fields and actions may define that tool, but do not establish external record capabilities, population frequencies, causes, obligations, agreement, money availability or payment. A receipt/date/amount cannot establish contributor identity without an explicit identity relation; a standalone owner field has no per-row map. Planned, expected, recorded, received, paid and available are distinct states. Any source cell asserting an external relationship must have explicit retained evidence, rather than merely a plausible noun. Reader-owned checks/questions preserve uncertainty about what a personal record actually contains. Secondary compiler-rendered suggestions are personal optional actions, not factual capabilities. Reject unsupported source relationships before sealing; prose cannot repair a false canonical source.\n'
        : '') +
      (['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(pkg.narrativeOutput ?? '')
        ? 'MONEY COMPARISON SCOPE: A remaining balance and contributions alone do not represent the same included money after expenses are deducted. A balance check needs actual matching records, opening/closing scope and outflows; never assume a missing opening balance or arithmetic. Comparing a record with its own unspecified balance is not a concrete independent check. Use DIMENSION_MISMATCH with a literal source quote for this comparison defect.\n'
        : '') +
      (['plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
        pkg.narrativeOutput ?? '',
      )
        ? 'NAMED PROMISE MEMBERSHIP: Check the actual thing promised by the original Topic/Notes, not just count and topical relevance. Every counted member and every or alternative must have the promised semantic type. An adjacent record, maintenance action or status is not automatically that thing; use UNSUPPORTED_PROPERTY with a literal member quote when its membership is not established. Never invent importance or substitute a different title. SUPPORTING VALUE: For a counted set, a supporting row must add actual source-specific content/use information, not merely repeat the primary filing/bringing task. Use INSUFFICIENT_SUPPORT with the literal supporting row when the table adds only that recap. Do not invent new properties to fill it. RECORD DETAILS: Existing/present paperwork does not establish fields inside it; suggested price/date/terms uses must remain conditional on those details being shown. Payer/payment alone establishes no personal-versus-project expense scope.\n'
        : '') +
      ([
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(pkg.narrativeOutput ?? '') && pkg.secondarySources?.length
        ? ([
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(pkg.narrativeOutput ?? '')
            ? 'SUPPORTING CONTEXT: Category examples must not be imperative fund/pay/set-aside steps. A suggested record use does not establish that a document contains a field; if shown/if present is needed for unestablished receipt/record details. Optional examples do not redefine a category as planned-only or make new conditions mandatory.\n'
            : '') +
          'SUPPORTING SOURCE: Review the exact secondary scope/use table too. Its suggested scopes are source-owned explanatory material, not evidence for new empirical, legal, financial or service facts. Reject a generic name rewording with no concrete use, unsupported property, narrowed qualification, paid-state inference or a prerequisite hidden from the central object. Necessary standalone qualifications must remain visible in the central member itself. Do not replace or rank a secondary object over the central promised set.\n'
        : '') +
      (fresh25 && kind === 'COMPARISON'
        ? 'COMPARISON VALUE: REDUNDANT_DIMENSION requires literal evidence that multiple rows merely restate the same distinction rather than different reader-use questions. A different heading alone adds no information. Judge the full pair of cell meanings; physical-versus-digital repeated as medium, storage place and browsing is one distinction. Distinct storage, retrieval method and backup actions can add different information. Do not reject simply because the options or subject repeat, invent another feature, or rank importance. Quote an actual source cell and explain which other cell/dimension repeats its distinction.\n'
        : '') +
      (fresh11
        ? 'A reader-chosen or recorded planned amount/limit is a scalar baseline, not a derived total that must be summed. Positive recording/writing that amount acquires it. A later same-scope reference to its planned amount can use the preceding acquisition without restating its day/step index. Still check the other operand: per-receipt/category values are not an overall expense aggregate, and vector versus scalar comparisons need their actual sum or explicit per-item scope. Judge the literal defect, not a new computation requirement for a chosen scalar. Optional source actions are not factual features; actual disposal/payment still needs confirmed prerequisites.\n'
        : '') +
      (fresh10
        ? 'A comparison baseline is distinct from its expense total. Acquiring a planned total does not acquire a spending limit. Summed prices must actually be summed or obtained; separate category totals do not automatically establish an overall total. A generic log records money but does not establish where funds are held. Review literal operand acquisition and scope before approving.\n'
        : '') +
      (fresh8
        ? 'Review the exact operation and types. An item/list is not a price or monetary total. A generic wallet/log does not restrict viewing; access limits require an explicitly scoped configuration. A recorded running balance is not proof of where actual funds sit. Neutral deciding when to review or potentially purchase is planning, not a commitment to spend; do not demand current affordability for that neutral planning action. Actual payment still requires confirmed feasibility. Do not invent an unresolved next-step classifier from neutral organizing tasks.\n'
        : '') +
      (fresh7
        ? 'Checked calculation previews are produced by the existing code formula registry from exactly the supplied assumptions. Code owns the arithmetic and result; do not demand a model-authored formula or another monthly input for an operation already shown by that checked preview. Review source completeness/semantics, not whether the model redundantly printed the calculation. Quote only a literal substring from this complete supplied source.\n'
        : '') +
      (fresh6
        ? 'Judge the action actually selected. Waiting/deferment requires no money or promised future funding event; it does not guarantee a later purchase. Choosing a potential supplier is planning, not a purchase/payment commitment. Actual buying/paying/disposal still needs its confirmed prerequisites. When a process sums reader figures, its actions must explicitly obtain the operands, but do not demand a printed numerical result or arithmetic from a neutral record. A shortfall/surplus claim requires its expected baseline, not merely the word gap.\n'
        : '') +
      (fresh5
        ? 'Separate reader-controlled actions from factual assertions. Recording who has paid is a record task, not a payment decision. A reader choosing their own target needs no derivation rule unless the source claims to calculate it. UNRESOLVED_ACTION concerns an actual payment/disposal/action-selection prerequisite, not evidence for neutral personal recordkeeping. Still reject unsafe disposal without reader-confirmed prerequisites and invented default outcomes.\n'
        : '') +
      (fresh4
        ? `Review ONLY these defect kinds for ${kind}: ${allowedKinds.join(', ')}. A counted set, category set, reference or tracker is not a decision. Do not demand payment availability from a record of planned contributions unless it actually selects a purchase/payment action. A comparison about adequacy needs the correct expected baseline: balance decline alone does not prove a shortfall, and unequal contributions alone do not prove one member is behind. Named generic formats do not guarantee formula setup, backups or a specific storage medium; explicit reader-chosen configurations must be stated.\n`
        : '') +
      `Return one JSON object {"issue":null or {"kind":"${fresh25 ? allowedKinds.join('|') : 'MISSING_INPUT|UNSUPPORTED_PROPERTY|ARBITRARY_CHOICE|UNRESOLVED_ACTION|DIMENSION_MISMATCH'}","quote":"exact source substring","reason":"specific defect"}}. Review the supplied central utility against the original Topic and Notes. You may reject an actual defect; never invent source content, rewrite, rank importance or waive truth/provenance gates.
Check usefulness, not stylistic preference. A decision's confirmed inputs must support the selected action, including its availability and reader-controlled feasibility. A preference, shopping list or desire alone does not establish payment availability or affordability. Distinct outcomes need distinct actionable scenarios. Unknown inputs and unsupported cases remain unresolved; null is allowed in the complete map. Do not force a choice merely because the Boolean states are exhaustive.
A comparison must state a relevant actual difference between clearly scoped alternatives. Do not claim a configurable record cannot contain a detail it can record, assume behavior from a format's name, or invent product/service features, fees, legal effects or measured benefits. Defined reader-controlled configurations are allowed when those configurations are explicit in the source; do not treat their chosen setup as a universal property of the format.
A blank form must contain inputs needed for its promised operation, not just an outcome or available balance. Recording a number and date does not make them comparable quantities; temporal and monetary roles must be clear. A period plan must contain distinct useful actions with all needed conditions. Irreversible disposal or payment actions require a reader-confirmed prerequisite, not unresolved classification labels or an invented default. Do not assert laws or retention periods.
Names and blank fields can be useful by themselves for a reference or record. Do not demand arithmetic from a record, a decision from a checklist, extra fields unrelated to its promise, or prose definitions for familiar expense categories. Concise copy is acceptable if the complete object stands alone. If no material defect, return null. Every quoted defect must be literally present in the source, with a reason that explains its mismatch with the reader task.`,
    prompt: JSON.stringify({
      ...(vars.factLedger
        ? { authoritativeResponseSchema: zodToJsonSchema(scopedSchema, { $refStrategy: 'none' }) }
        : {}),
      topic: vars.readerPromise?.topicSnapshot,
      promiseKind: vars.readerPromise?.kind,
      source,
      ...(vars.factLedger
        ? {
            reviewedRelations: authorizedFactClaims(vars.factLedger),
            knowledgeRule:
              'The central utility must agree with these independently reviewed relations, including exact scope, condition, financial roles and recommendation strength. Research supports factual differences; mere relevance does not authorize them.',
          }
        : {}),
      ...(vars.semanticClaims === 'semantic-claims@1'
        ? { retainedNotes: vars.notes ?? '', semanticClaims: pkg.semanticClaims }
        : {}),
    }),
  };
  const freshReceiptLimit = fresh20 || vars.factLedger ? 2 : 1;
  let firstMeta: GenerationMetadata | undefined;
  let receiptReason: 'SCHEMA' | 'QUOTE' | undefined;
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : Array.isArray(value)
        ? value.flatMap(strings)
        : value && typeof value === 'object'
          ? Object.values(value).flatMap(strings)
          : [];
  for (let attempt = 0; attempt < freshReceiptLimit; attempt++) {
    const result = await provider.generateStructured<unknown>({
      ...request,
      ...(attempt
        ? {
            prompt: JSON.stringify({
              topic: vars.readerPromise?.topicSnapshot,
              promiseKind: vars.readerPromise?.kind,
              source,
              formatCorrection:
                'The previous receipt had an invalid shape or a quote outside the supplied source. Return ONLY the exact issue object schema; no type/json_object/API wrapper. Every quote must be an exact substring of this unchanged source. An acceptable source gets {"issue":null}; a material defect gets its actual grounded issue. Do not rewrite the source.',
            }),
          }
        : {}),
    });
    const checked = scopedSchema.safeParse(result.data);
    const quoteMatches =
      checked.success &&
      (!checked.data.issue ||
        strings(source).some((text) => text.includes(checked.data.issue!.quote)) ||
        wire.includes(checked.data.issue.quote));
    if ((!checked.success || !quoteMatches) && fresh20 && attempt === 0) {
      firstMeta = result.meta;
      receiptReason = checked.success ? 'QUOTE' : 'SCHEMA';
      continue;
    }
    if (firstMeta)
      result.meta = {
        ...result.meta,
        sourceUtilityReviewReceiptRecovery: { used: true, reason: receiptReason!, firstMeta },
      };
    if (!checked.success)
      throw new SourceUtilityReviewReceiptError(
        'Source utility review receipt',
        checked.error.issues,
        result,
      );
    const parsed = checked.data;
    if (!parsed.issue) return { issues: [], meta: result.meta };
    // Decode before matching so quotes inside names/cells are literal copy.
    if (
      !strings(source).some((s) => s.includes(parsed.issue!.quote)) &&
      !wire.includes(parsed.issue.quote)
    )
      throw new SourceUtilityReviewReceiptError(
        'Source utility review binding',
        [
          {
            code: 'custom',
            path: ['quote'],
            message: 'Source utility review cited copy outside the supplied candidate.',
          },
        ],
        result,
      );
    return {
      issues: [
        `Source utility ${parsed.issue.kind}: "${parsed.issue.quote}" — ${parsed.issue.reason}`,
      ],
      meta: result.meta,
    };
  }
  throw Error('Source review receipt bound exhausted');
}
