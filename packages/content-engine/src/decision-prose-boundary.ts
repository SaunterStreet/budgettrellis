import type { ContentPlan } from './content-plan';

/** Fresh authored prose only. Code inserts and verifies the complete decision
 * mapping separately; optional input inspection remains a narrative task. */
export function decisionProseBoundaryIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ||
    plan.readerPromise?.kind !== 'DECISION_RULE'
  )
    return [];
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    const route =
      /\b(?:the|this)\s+(?:rule|guide|map|table)\s+(?:then\s+)?(?:selects?|chooses?|produces?|returns?|asks?)\b|\b(?:first|earlier|next|last)\s+(?:condition|row|branch)\s+(?:does(?:n't| not)\s+match|matches?|applies|fails?)\b/i.test(
        sentence,
      );
    return route
      ? [
          'Decision branches belong to the complete code-owned object. Explain the actual criterion or its personal context without narrating which condition matches, what the rule asks next, or which outcome it selects.',
        ]
      : [];
  });
}
