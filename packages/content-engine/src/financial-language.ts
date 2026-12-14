/** Local financial-language helpers. These recognize propositions and their
 * polarity, not a claim graph or proof of ordinary explanatory prose. */
export function financialClauses(copy: string): string[] {
  return copy
    .replace(/[’‘]/g, "'")
    .split(
      /(?<=[.!?])\s+|;\s*|,?\s+\b(?:but|whereas|while)\b\s+|\s+and\s+(?=(?:only\s+)?(?:write|record|enter|leave|mark|treat)\b)/i,
    )
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Negation belongs to the operation/predicate it precedes. In particular,
 * "cannot confirm an amount; mark it as estimated" does not negate mark. */
export function operationIsNegated(clause: string, operationIndex: number): boolean {
  const before = clause.slice(0, operationIndex).trim();
  const after = clause.slice(operationIndex);
  return (
    /\b(?:not|never|don't|cannot|can't|doesn't|isn't|aren't|without|avoid|rather than|instead of)\s*(?:ever\s+)?$/i.test(
      before,
    ) ||
    /^(?:is|are|means?|counts?|represents?|establishes?|equals?)\s+(?:not|never)\b/i.test(after) ||
    /^(?:does|do|can|should|must)\s+not\b/i.test(after)
  );
}

/** A negated zero state is not a claim of a zero monetary operand. Every
 * occurrence must be negated; a nearby positive zero still needs ownership.
 * Nonzero operands remain quantitative even in contrasts. */
export function onlyNegatedZeroMentions(copy: string, token: string): boolean {
  if (!/^[$£€]\s*0(?:\.0+)?$/.test(token.replace(/[.,]$/, ''))) return false;
  let at = -1,
    found = false;
  while ((at = copy.indexOf(token, at + 1)) >= 0) {
    found = true;
    const before = copy.slice(Math.max(0, at - 65), at).replace(/[’‘]/g, "'");
    if (
      !/\b(?:is not|isn't|are not|aren't|does not mean|doesn't mean|not the same as|not equal to|not)\s*$/i.test(
        before,
      )
    )
      return false;
  }
  return found;
}

const finance =
  /\b(?:dollars?|cents?|euros?|USD|APR|interest|rates?|discount|fees?|income|salary|budget|savings?|set aside|allocation|payments?|costs?|prices?|tax(?:es)?|tips?|debt|balance|contributions?|refunds?|paid|spent|spend|owe[ds]?|received(?:\s+(?:amount|money|column))?|money|cash|earn(?:ings)?|pay)\b/i;
const nonMoneyPercent =
  /\b(?:battery(?:\s+(?:charge|level))?|completion(?:\s+rate)?|progress(?:\s+rate)?|download|upload|storage|attendance(?:\s+rate)?|processed|finished|completed|phone charge|device charge)\b/i;

export function financialPercentageContext(copy: string, index: number, length: number): boolean {
  const clause =
    financialClauses(copy).find((s) => s.includes(copy.slice(index, index + length))) ?? copy;
  const tokenAt = clause.indexOf(copy.slice(index, index + length));
  const distance = (pattern: RegExp) =>
    Math.min(
      Infinity,
      ...[...clause.matchAll(new RegExp(pattern.source, 'gi'))].map((m) => {
        const at = m.index ?? 0,
          end = at + m[0].length;
        return end <= tokenAt ? tokenAt - end : at >= tokenAt + length ? at - tokenAt - length : 0;
      }),
    );
  const moneyDistance = distance(finance),
    otherDistance = distance(nonMoneyPercent);
  if (otherDistance <= 55 && otherDistance <= moneyDistance) return false;
  return moneyDistance <= 80;
}

const cardinal =
  'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|dozens';
const words = `(?:${cardinal})(?:[ -]+(?:(?:and|point)[ -]+)?(?:${cardinal}))*`;
const structural =
  /^\s+(?:steps?|items?|members?|categories|costs?|expenses?|checks?|questions?|fields?|columns?|rows?|options?|outcomes?|people|participants?|days?|weeks?|months?|years?|minutes?|hours?|batches?|visits?|receipts?|labels?|terms?|examples?|habits?|things?|moving parts|percent|per cent|basis points?|bps)\b/i;

/** Spelled-out monetary values, including a value in a quoted contribution.
 * Ordinals/counts and nonfinancial percentages do not become money merely
 * because the surrounding article is about a budget. */
export function wordFinancialQuantityTokens(copy: string): string[] {
  const tokens: string[] = [];
  for (const clause of financialClauses(copy)) {
    for (const m of clause.matchAll(
      new RegExp(`\\b(?:${words}|a|an)[ -]+(?:dollars?|cents?|euros?|pounds?)\\b`, 'gi'),
    )) {
      const before = clause.slice(0, m.index).trim();
      const after = clause.slice((m.index ?? 0) + m[0].length);
      // "a dollar amount" names a unit/type, not a one-dollar amount.
      const unitDescription =
        /^(?:a|an)\b/i.test(m[0]) &&
        /^\s*(?:[- ]based|[- ]denominated|amount|figure|value|number|target|goal)\b/i.test(after);
      const negatedUnit =
        /^(?:a|an)\b/i.test(m[0]) &&
        /\b(?:not|no|never|without|rather than|instead of)\s*$/i.test(before);
      if (!unitDescription && !negatedUnit) tokens.push(m[0]);
    }
    for (const m of clause.matchAll(
      new RegExp(
        `\\b(?:${words}|(?:one|a)(?: and a)? half)[ -]+(?:percent(?:age)?(?:[ -]+points?)?|per[ -]+cent|basis[ -]+points?|bps)\\b`,
        'gi',
      ),
    ))
      if (financialPercentageContext(clause, m.index ?? 0, m[0].length)) tokens.push(m[0]);
    for (const m of clause.matchAll(new RegExp(`\\b${words}\\b`, 'gi'))) {
      const at = m.index ?? 0,
        after = clause.slice(at + m[0].length);
      if (/^[- ](?:time|off)\b/i.test(after)) continue;
      if (structural.test(after) || /^\s+(?:dollars?|cents?|euros?|pounds?)\b/i.test(after))
        continue;
      if (/^\s+(?:you|that|which|of (?:the|those|these|your)|for each)\b/i.test(after)) continue;
      // A bare cardinal modifying a noun counts objects, not money. Monetary
      // units/percentages were scanned above; implicit values stand alone or
      // lead into a basis/recipient, e.g. "pay twenty per session".
      const next = after.match(/^\s+([a-z]+)/i)?.[1];
      if (next && !/^(?:to|from|per|for|in|on|until|as|is|was|and|or|plus|minus|of)$/i.test(next))
        continue;
      if (/^zero$/i.test(m[0])) continue; // A record state, independently checked.
      const nearby = clause.slice(Math.max(0, at - 75), at + m[0].length + 200);
      const measuredMoney =
        /\b(?:costs?|prices?|payments?|contribut(?:e|ions?)|paid|spent|owe[ds]?|received\s+column|money|cash|income|salary|budget|savings?|fee|pay)\b/i.test(
          nearby,
        );
      const quantityPredicate =
        /\b(?:around|about|approximately|roughly|at least|at most|exactly|of|is|was|costs?|pay|paid|spend|spent|owe[ds]?|contribute|give|save|earn|receive|received|budget)\s*$/i.test(
          clause.slice(0, at),
        );
      if (measuredMoney && quantityPredicate) tokens.push(m[0]);
    }
    for (const m of clause.matchAll(
      /\b(?:half|twice|double|triple|(?:one|a)[- ](?:third|quarter)|two[- ]thirds|three[- ]quarters)\s+(?:(?:of|as|much|your|the|a|an|total|monthly|annual|replacement|repair|essential)\s+){0,5}(?:price|cost|income|salary|pay|savings|debt|balance|expenses?|amount|spending|budget)\b/gi,
    ))
      tokens.push(m[0]);
  }
  return [...new Set(tokens)];
}
