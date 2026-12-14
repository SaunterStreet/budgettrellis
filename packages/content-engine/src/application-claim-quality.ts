import type { ContentPlan } from './content-plan';
/** Explicit unsupported relation classes from real machine-clean development
 * articles. These supplement source review; they never certify other claims. */
export function applicationClaimIssues(text: string, plan: ContentPlan): string[] {
  const issues: string[] = [],
    source = JSON.stringify(plan.objects.map((o) => o.block));
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (source.includes(sentence)) continue;
    const paid =
      /\b(?:paid|pay|covered|bought)\b[^.!?;]{0,90}\b(?:for|on behalf of)\b[^.!?;]{0,130}\b(?:owes?|owed|repay|reimburse)\b/i.exec(
        sentence,
      );
    const agreement = [
      ...sentence.matchAll(
        /\b(?:agreed\b[^,;.!?]{0,60}\b(?:repay|reimburse|split|share)|(?:agreed|confirmed) (?:repayment|debt|reimbursement)|repayment (?:agreement|arrangement))\b/gi,
      ),
    ].some(
      (m) =>
        !/\b(?:not|never|no|unless)\b/i.test(sentence.slice(Math.max(0, m.index! - 35), m.index)),
    );
    if (
      paid &&
      !agreement &&
      !/\b(?:does not (?:mean|establish)|doesn't (?:mean|establish)|cannot (?:mean|establish)|do not assume|don't assume)\b/i.test(
        paid[0],
      )
    )
      issues.push(
        `Paying for another person does not establish a debt or repayment agreement. Ask about the actual arrangement instead of inferring an amount owed: “${sentence}”`,
      );
    if (
      plan.readerPromise?.kind === 'REFERENCE' &&
      /\b(?:categor(?:y|ies)|labels?|assign(?:ed|ing)?|unassigned)\b[^.!?]{0,100}\bbefore\b[^.!?]{0,35}\b(?:total|sum|add up)\b/i.test(
        sentence,
      )
    )
      issues.push(
        `A reference label does not make categorization a prerequisite for totaling recorded expenses: “${sentence}”`,
      );
    if (
      plan.readerPromise?.kind === 'COMPARISON' &&
      /\b(?:in|takes?|requires?|happens? in)\s+(?:a single|one|a|two|three)\s+steps?\b/i.test(
        sentence,
      ) &&
      !/\b(?:if you choose|would you prefer|do you prefer)\b/i.test(sentence)
    )
      issues.push(
        `A comparison record difference does not establish a workflow step count: “${sentence}”`,
      );
    const familiarity =
      /\b(?:their|recipient['’]s|reviewer['’]s)\s+(?:familiarity|experience|knowledge)\b[^.!?;]{0,45}\b(?:determines?|dictates?|means)\b[^.!?;]{0,65}\b(?:detail|labeling|explanation|needs?)\b/i.exec(
        sentence,
      );
    if (
      familiarity &&
      !/\b(?:does not|doesn't|cannot|can't)\s*$/i.test(
        familiarity[0].slice(0, familiarity[0].search(/\b(?:determines?|dictates?|means)\b/i)),
      )
    )
      issues.push(
        `Another person’s familiarity does not establish their explanation needs. Ask that person what context they want: “${sentence}”`,
      );
  }
  return issues;
}
