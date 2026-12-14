import type { Block } from './blocks';
import { financialClauses, operationIsNegated } from './financial-language';

/** Ordinary QA vocabulary, not a claim ledger or a persisted plan format.
 * These states describe what a record establishes, not interchangeable labels. */
export const FINANCIAL_STATES = [
  'UNKNOWN',
  'ZERO',
  'ESTIMATED',
  'EXPECTED',
  'PLANNED',
  'AVAILABLE',
  'PAID',
  'SPENT',
  'REFUNDED',
  'OWED',
  'SAVED',
  'NOT_APPLICABLE',
] as const;
export type FinancialState = (typeof FINANCIAL_STATES)[number];
export const AMOUNT_SCOPES = [
  'PER_ITEM',
  'PER_PAYMENT',
  'PER_PERIOD',
  'COMPONENT',
  'ADDITIONAL',
  'INCLUDED',
  'SUBTOTAL',
  'TOTAL',
] as const;
export type AmountScope = (typeof AMOUNT_SCOPES)[number];
export interface FinancialAmount {
  state: FinancialState;
  scope: AmountScope;
  /** Same task and unit/period, e.g. "this job:per session". */
  basis: string;
  /** The actual monetary components covered by this amount. */
  covers: string[];
  value?: number;
}
export type FinancialOperation =
  | { kind: 'SUM' | 'COMPARE' | 'SAVING'; amounts: FinancialAmount[]; conversionVerified?: boolean }
  | { kind: 'RECORD'; from: FinancialState; to: FinancialState; evidenceConfirmed?: boolean };

/** Minimal arithmetic/state semantics. Unknowns never supply zero operands;
 * planned/estimated records never establish actual payment, refunds or savings. */
export function financialOperationIssues(operation: FinancialOperation): string[] {
  if (operation.kind === 'RECORD') {
    if (operation.from === operation.to) return [];
    return operation.evidenceConfirmed
      ? []
      : [
          `FINANCIAL_STATE: ${operation.from} cannot establish ${operation.to} without confirmation.`,
        ];
  }
  const amounts = operation.amounts;
  if (amounts.some((a) => ['UNKNOWN', 'NOT_APPLICABLE'].includes(a.state)))
    return ['FINANCIAL_STATE: an unknown or inapplicable amount cannot become a money operand.'];
  if (amounts.some((a) => a.value !== undefined && !Number.isFinite(a.value)))
    return ['FINANCIAL_STATE: a monetary operand must be finite.'];
  if (amounts.some((a) => a.state === 'ZERO' && a.value !== 0))
    return ['FINANCIAL_STATE: a confirmed zero must remain explicitly zero.'];
  if (!operation.conversionVerified && new Set(amounts.map((a) => a.basis)).size > 1)
    return [
      'FINANCIAL_SCOPE: amounts require the same task and period or an explicit verified conversion.',
    ];
  if (operation.kind === 'SUM') {
    const covered = new Set<string>();
    for (const amount of amounts)
      for (const component of amount.covers) {
        if (covered.has(component))
          return ['FINANCIAL_SCOPE: a component is already covered by another amount in this sum.'];
        covered.add(component);
      }
  }
  if (operation.kind === 'SAVING') {
    const [baseline, actual] = amounts;
    if (
      amounts.length !== 2 ||
      baseline?.value === undefined ||
      actual?.value === undefined ||
      !['PAID', 'SPENT', 'ZERO'].includes(actual.state) ||
      baseline.value <= actual.value
    )
      return [
        'FINANCIAL_SCOPE: realized positive savings need a comparable supported baseline and a lower actual cost.',
      ];
  }
  return [];
}

export const FINANCIAL_RECORD_INSTRUCTIONS =
  'Keep UNKNOWN, ZERO, ESTIMATED, EXPECTED, PLANNED, AVAILABLE, PAID, SPENT, REFUNDED, OWED and SAVED distinct. Missing evidence and not-applicable are distinct too. A confirmed zero is written as zero; blank means unrecorded, not zero or not-applicable. An unknown without a figure is not an estimate: an estimate requires an actual reader-owned figure and its basis. Mark estimates explicitly and keep them outside actual-paid totals. Expected/planned/owed amounts are not paid; a possible refund is neither owed nor received money. Owed needs a confirmed refund obligation, received needs actual receipt. Only documented evidence changes record state. Keep per-item, per-payment and per-period amounts on a common basis before comparing or subtracting; a job quote is not automatically a per-session quote. Sum non-overlapping components once: INCLUDED is already inside its SUBTOTAL or TOTAL, and ADDITIONAL requires confirmation that it is charged outside that total. Missing gear does not prove a new charge. A receipt proves only its documented items and amounts, never an undocumented category allocation. Keep a whole mixed bill separate from category totals when its split is unknown; recording it once in a service or product column still invents that allocation. A reusable-cup scheme does not prove refundable terms; verify terms and record a received refund only when received. A decision outcome chosen for coverage or feasibility does not prove a lower price or available savings. Savings need an explicit comparable baseline and a confirmed positive difference; do not assume every other branch frees money. An illustrative number, including a number written in words, still needs financial ownership; use only supplied checked financial figures.';

function stateConversionIssues(clause: string, actualRecord: boolean): string[] {
  const issues: string[] = [];
  const state =
    '(?:blank|unfilled|unknown|unrecorded|missing evidence|not[- ]applicable|nothing applies|zero)';
  const relation = new RegExp(
    `\\b(${state})(?:\\s+(?:entry|entries|cell|cells|field|fields|amount|amounts|figure|figures|record|records|cost|costs|status|still|simply|just|really|actually)){0,4}\\s+(is|are|means?|represents?|establishes?|equals?|counts? as|does not mean|doesn't mean|is not|isn't)\\s+(?:not\\s+)?(?:(?:a|an|the|same|as|confirmed)\\s+){0,4}(zero|no spending|not[- ]applicable|nothing applies|unknown|unrecorded|an? estimate|estimated)\\b`,
    'gi',
  );
  for (const m of clause.matchAll(relation)) {
    const at = (m.index ?? 0) + m[0].indexOf(m[2]!);
    if (operationIsNegated(clause, at) || /\b(?:not|n't)\b/i.test(m[2]!)) continue;
    const source = m[1]!.toLowerCase(),
      target = m[3]!.toLowerCase();
    const unknown = /blank|unfilled|unknown|unrecorded|missing/.test(source);
    if (unknown && /zero|no spending|applicable|nothing applies/.test(target))
      issues.push('A blank/unknown does not establish zero or non-applicability.');
    if (/applicable|nothing applies/.test(source) && /unknown|unrecorded/.test(target))
      issues.push('Not-applicable and unknown/unrecorded must remain distinct.');
    if (/zero/.test(source) && /unknown|unrecorded|applicable/.test(target))
      issues.push('Confirmed zero is neither unknown nor non-applicable.');
    if (unknown && /estimate/.test(target))
      issues.push('An unknown without a figure cannot be relabeled as an estimate.');
  }
  const imperative =
    /\b(?:treat|count|record|enter|mark|use)\b[^.!?]{0,25}\b(?:blank|unfilled|unknown|unrecorded)\b[^.!?]{0,25}\b(?:as|to mean|as meaning)\s+(?:a\s+)?(?:zero|no spending|not[- ]applicable)\b/gi;
  for (const m of clause.matchAll(imperative))
    if (!operationIsNegated(clause, m.index ?? 0))
      issues.push('A blank/unknown does not establish zero or non-applicability.');
  // Conditional instructions have a negated applicability predicate but a
  // positive record operation. Negation of apply does not negate leave.
  const inapplicableBlank =
    /\b(?:does not apply|doesn't apply|not[- ]applicable|nothing applies)\b[^.!?]{0,55}\b(?:leave|keep|record)\b[^.!?]{0,25}\bblank\b/gi;
  for (const m of clause.matchAll(inapplicableBlank)) {
    const op = /\b(?:leave|keep|record)\b/i.exec(m[0])!;
    if (
      !operationIsNegated(clause, (m.index ?? 0) + op.index) &&
      !/\b(?:mark|label|note|write)\b[^.!?]{0,25}\b(?:not[- ]applicable|N\/?A)\b/i.test(clause)
    )
      issues.push('Not-applicable needs its own marker, not an unknown/unrecorded blank.');
  }
  if (/\bblank\b/i.test(clause)) {
    for (const m of clause.matchAll(
      /\b(?:means?|represents?|establishes?|is)\b\s+(?:simply\s+|just\s+)?(?:(?:a|the|cost|category|that)\s+){0,4}(?:nothing applies|not[- ]applicable|does not apply|doesn't apply)\b/gi,
    ))
      if (!operationIsNegated(clause, m.index ?? 0))
        issues.push('A blank/unknown does not establish non-applicability.');
  }
  // The same conversion expressed as an instruction rather than a copula.
  for (const estimate of clause.matchAll(
    /\b(?:mark|label|record|enter|treat|count|is marked|are marked)\b[^.!?]{0,125}?\b(?:as an?|as|an?)\s+estimate\b/gi,
  )) {
    if (
      !operationIsNegated(clause, estimate.index ?? 0) &&
      (/\b(?:unknown|no figure|no amount|missing figure|missing amount)\b/i.test(
        clause.slice(0, estimate.index + estimate[0].length),
      ) ||
        /\bevery amount\b[^.!?]{0,50}\b(?:cannot|can't|not)\b[^.!?]{0,20}\bconfirm\b/i.test(
          estimate[0],
        )) &&
      !/\b(?:after|once|only when|only if)\b[^.!?]{0,60}\b(?:find|obtain|have|derive)\b[^.!?]{0,30}\b(?:figure|estimate|quote|basis)\b/i.test(
        clause,
      )
    )
      issues.push('An unknown without a figure cannot be relabeled as an estimate.');
  }
  for (const refund of clause.matchAll(
    /\b(?:record|note|mark|treat|count|is|becomes?)\b[^.!?]{0,100}?\b(?:as\s+)?(?:owed|due|received|refunded)\b/gi,
  ))
    if (
      /\b(?:possible|potential|unconfirmed)\s+refund\b/i.test(clause) &&
      !operationIsNegated(clause, refund.index ?? 0) &&
      !/\b(?:only after|only if|only when|once)\b[^.!?]{0,85}\b(?:confirm|confirmed|approved|received|obligation)\b/i.test(
        clause,
      )
    )
      issues.push('A possible refund does not establish an owed or received refund.');
  const allocation =
    /\b(?:enter|record|assign|allocate|put)\b[^.!?]{0,130}\b(?:one|single)\s+(?:column|category)\b/i.exec(
      clause,
    );
  if (
    actualRecord &&
    allocation &&
    /\b(?:mixed|combined|service-and-product)\b/i.test(clause) &&
    !operationIsNegated(clause, allocation.index) &&
    !/\b(?:separate|combined|whole[- ]bill|unallocated|mixed[- ]total)\s+(?:column|field|record|total)\b/i.test(
      clause,
    )
  )
    issues.push(
      'Recording a mixed bill once in one category still invents an undocumented category allocation.',
    );
  return issues;
}

export function financialBlockCopy(block: Block): string[] {
  if (block.type === 'table')
    return [...(block.caption ? [block.caption] : []), ...block.rows.map((row) => row.join(' → '))];
  if (block.type === 'list') return block.items;
  if (block.type === 'faq') return block.items.map((item) => `${item.q} ${item.a}`);
  if ('text' in block) return [block.text];
  if (block.type === 'example') return [block.body, block.result ?? ''];
  return [];
}

/** Recognize direct operational assertions only. This deliberately does not
 * attempt entailment of every English sentence or reject ordinary advice.
 * Conditions/negation stay in the same clause; a later caveat cannot undo an
 * earlier instruction to record an unsupported state. */
export function financialMeaningIssues(blocks: readonly Block[]): string[] {
  const issues: string[] = [];
  const actualRecord = blocks.some(
    (b) => b.type === 'table' && b.columns.some((c) => /\b(?:paid|spent|actual)\b/i.test(c)),
  );
  const uncertainCostBranch = blocks.some(
    (b) =>
      b.type === 'table' &&
      b.columns[0]?.toLowerCase() === 'if' &&
      b.rows.some(([condition]) => /\bOR\b/.test(condition ?? '') && /: No/.test(condition ?? '')),
  );
  const record = (index: number, code: string, message: string) =>
    issues.push(`blocks.${index}: ${code} — ${message}`);
  blocks.forEach((block, index) => {
    const copies = financialBlockCopy(block).map((s) => s.replace(/[’‘]/g, "'"));
    for (const copy of copies) {
      const clauses = financialClauses(copy);
      for (const clause of clauses) {
        for (const issue of stateConversionIssues(clause, actualRecord))
          record(index, /allocation/.test(issue) ? 'FINANCIAL_SCOPE' : 'FINANCIAL_STATE', issue);
        // "do not treat a blank as zero" is guidance, not a state conversion.
        const prohibited = /\b(?:never|do not|don't|cannot|can't|does not|doesn't|is not|isn't)\b/i;
        if (
          /\b(?:receipt is missing|missing receipt|missing evidence|unknown amount|unreadable amount)\b.{0,100}\b(?:record|enter|write|use|treat)\b.{0,30}\bzero\b/i.test(
            clause,
          ) &&
          !prohibited.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'Missing or unreadable evidence cannot establish zero spending.',
          );
        if (
          /\bunreadable amount\b.{0,65}\b(?:filled|infer|computed|derive)\b.{0,50}\b(?:date|merchant|description)\b/i.test(
            clause,
          ) &&
          !prohibited.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'A readable date, merchant or description does not establish an unreadable monetary amount.',
          );
        if (
          /\b(?:one|a|the) receipt\b.{0,80}\b(?:and|mixed)\b.{0,80}\b(?:enter|record|assign)\b.{0,30}\b(?:whole|full|entire)\b.{0,30}\bas\b/i.test(
            clause,
          ) &&
          !/\b(?:only if|documented|not|never)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'A mixed receipt does not establish an undocumented category allocation.',
          );
        if (
          /\b(?:nothing (?:was )?spent|no spending|no spend|zero)\b.{0,100}\b(?:leave|keep|record)\b.{0,35}\bblank\b/i.test(
            clause,
          ) &&
          !/\b(?:unrecorded|unknown|unconfirmed|not.{0,15}established)\b/i.test(clause) &&
          !/\b(?:do not|don't|never)\s+(?:leave|keep|record)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'Confirmed no spending must remain explicit zero, not an ambiguous blank.',
          );
        if (
          actualRecord &&
          /\b(?:remember roughly|rough recollection|estimate)\b.{0,100}\b(?:write|enter|record)\b/i.test(
            clause,
          ) &&
          !/\b(?:mark|label|separate|estimated|outside|not.{0,15}actual)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'An estimate needs its own marker; it cannot be recorded as actual paid.',
          );
        if (
          /\b(?:expected|planned|owed)\s+(?:payment|amount|money)\b.{0,65}\b(?:counts? as|is|record.{0,20}as)\s+(?:already\s+)?(?:paid|spent|available)\b/i.test(
            clause,
          ) &&
          !prohibited.test(clause) &&
          !/\b(?:confirmed|confirmation|received|posted)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'A planned/expected/owed record does not establish paid or available money.',
          );
        if (
          /\b(?:missing|lack|do not own|don't own)\b.{0,90}\b(?:becomes?|is|are|counts? as)\b.{0,35}\b(?:additional|extra)\s+cost/i.test(
            clause,
          ) &&
          !/\b(?:if|unless|confirm|may|might|could|not)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'Missing equipment does not prove a charge outside the quote.',
          );
        if (
          /\b(?:cup|scheme|possible|potential)\b.{0,100}\b(?:refundable deposit|money that comes back|received refund)\b/i.test(
            clause,
          ) &&
          !/\b(?:if|confirm|verify|may|might|could|whether|not|never)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'A scheme or possible refund does not establish refundable terms or a received refund.',
          );
        if (
          /\btreat\b.{0,30}\bdeposit\b.{0,35}\bas refundable (?:rather than|instead of) spent\b/i.test(
            clause,
          ) &&
          !/\b(?:if|confirm|verify|received|not|never)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_STATE',
            'A deposit remains an outflow until a refund is actually received; terms alone do not refund it.',
          );
        if (
          /\b(?:add|sum|total)\b.{0,90}\b(?:quoted|inclusive|combined)\s+total\b.{0,100}\b(?:included|its)\b.{0,65}\b(?:materials|components?|costs?|tools)\b/i.test(
            clause,
          ) &&
          !/\b(?:not|never|once|exclude|separate|do not|don't)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'The proposed sum counts included components and their inclusive total twice.',
          );
        if (
          /\b(?:add|sum)\b.{0,120}\b(?:distance|work hours|travel time|price difference)\b/i.test(
            clause,
          ) &&
          /\b(?:cost|paid|money|expense)\b/i.test(clause) &&
          !/\b(?:not|never|separate|convert|valu|do not|don't)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'A duration, distance or price comparison is not another monetary expense.',
          );
        if (
          /\b(?:compare|subtract|add|sum)\b/i.test(clause) &&
          /\b(?:monthly|per month)\b/i.test(clause) &&
          /\b(?:weekly|per week)\b/i.test(clause) &&
          /\b(?:amount|cost|payment|income|net|total|expense)\b/i.test(clause) &&
          !/\b(?:convert|conversion|same period|common period|not|never|do not|don't)\b/i.test(
            clause,
          )
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'Weekly and monthly money need a stated common period before arithmetic or comparison.',
          );
        if (
          actualRecord &&
          /\b(?:full|whole|entire)\b.{0,25}\b(?:bill|receipt|amount)\b.{0,65}\b(?:one category|category total)\b/i.test(
            clause,
          ) &&
          !/\b(?:not|never|only if|documented|separate|do not|don't)\b/i.test(clause)
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'A mixed bill does not establish the undocumented amount belonging to one category.',
          );
        if (
          uncertainCostBranch &&
          /\b(?:if not|otherwise|any no|a no)\b/i.test(clause) &&
          /\b(?:spend|save|set aside|free)\b.{0,35}\b(?:difference|saving|money)\b/i.test(clause) &&
          !/\b(?:only if|confirmed|actually costs less|positive|not|never)\b/i.test(
            clause.replace(/if not/gi, 'otherwise'),
          )
        )
          record(
            index,
            'FINANCIAL_SCOPE',
            'A coverage/feasibility fallback does not prove positive savings. Verify a comparable lower cost first.',
          );
      }
    }
  });
  // A source worksheet itself can mix an unqualified whole-job payment with
  // per-session costs/net. No rewriting of that sealed source can fix its basis.
  const mixedJob = blocks.some(
    (b) =>
      b.type === 'table' &&
      b.rows.some(
        ([label]) =>
          /\b(?:payment|pay|income)\s+for the job\b/i.test(label ?? '') &&
          !/per session/i.test(label ?? ''),
      ) &&
      b.rows.some(([label]) => /\bnet per session\b/i.test(label ?? '')),
  );
  if (mixedJob)
    issues.push(
      'FINANCIAL_SCOPE: whole-job payment and per-session net need an explicit common basis before subtraction.',
    );
  return [...new Set(issues)];
}
