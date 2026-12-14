import type { ContentPlan } from './content-plan';
/** Material reader-copy failures characterized on complete real-provider text.
 * Only new prose is inspected; exact sealed source is never rewritten. */
export function readerFrameIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return [];
  const source = JSON.stringify(plan.objects.map((o) => o.block));
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    if (source.includes(sentence)) return [];
    const issues: string[] = [];
    const benefit =
      /\b(?:helps?|lets?|enables?|allows?)\s+(?:you|the reader)\s+(?:to\s+)?(?:remember|recall)\b|\b(?:makes?|make)\s+it\s+easier\s+(?:for you\s+)?to\s+(?:remember|recall)\b/i.exec(
        sentence,
      );
    const openQuestion = /^\s*(?:Would|Could|Might)\b/i.test(sentence) && /\?\s*$/.test(sentence);
    const benefitPrefix = benefit
      ? sentence.slice(Math.max(0, benefit.index - 45), benefit.index)
      : '';
    const directlyNegated =
      /\b(?:(?:does|do|did|will|would|could|can|may|might)\s+not|doesn't|don't|didn't|cannot|can't|never|won't)\s+(?:(?:necessarily|always|actually)\s+)?$/i.test(
        benefitPrefix,
      );
    if (benefit && !openQuestion && !directlyNegated)
      issues.push(
        `A modal or definite memory benefit requires retained evidence; describe an actual lookup or personal context instead: “${sentence}”`,
      );
    if (
      /\b(?:the|this)\s+(?:displayed\s+)?(?:suggestion|entry|source|utility)\s+(?:keeps?\s+(?:its\s+)?(?:own\s+)?qualifications|retains?\s+(?:its\s+)?scope|does\s+not\s+(?:say|specify))\b/i.test(
        sentence,
      )
    )
      issues.push(
        `Reader prose must explain the actual source element, not narrate its validation or absent specifications: “${sentence}”`,
      );
    return issues;
  });
}
