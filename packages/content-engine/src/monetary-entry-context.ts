import type { ContentPlan } from './content-plan';

/** Literal qualifications only. A bare cost/contribution label cannot tell us
 * whether the reader has paid it. This view supplies no value or default. */
export function monetaryEntryContext(plan: ContentPlan) {
  return plan.objects.flatMap((object) => {
    const b = object.block;
    const entries =
      b.type === 'list'
        ? b.items
        : b.type === 'table'
          ? b.columns[0]?.toLowerCase() === 'field'
            ? b.rows.map((row) => row[0]!)
            : ['TRACKER', 'WORKSHEET'].includes(plan.readerPromise?.kind ?? '')
              ? b.columns.slice(1)
              : []
          : [];
    return entries
      .filter(
        (entry) =>
          /\b(?:costs?|prices?|amounts?|contributions?|payments?|expenses?|spending)\b/i.test(
            entry,
          ) && !/\b(?:owner|payer|contact|recipient)\b/i.test(entry),
      )
      .map((entry) => ({
        objectId: object.id,
        entry,
        temporalRole: /\b(?:expected|planned|estimated|intended|forecast)\b/i.test(entry)
          ? ('PLANNED' as const)
          : /\b(?:actual|paid|spent|received|past|historical)\b/i.test(entry)
            ? ('ACTUAL' as const)
            : ('UNSPECIFIED' as const),
      }));
  });
}

/** A narrow regression guard, supplementary to the complete source critic.
 * Conditional past-payment scenarios remain legitimate personal advice. */
export function monetaryEntryIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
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
  const entries = monetaryEntryContext(plan);
  if (!entries.length || entries.some((entry) => entry.temporalRole === 'ACTUAL')) return [];
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    if (/\bwhether\b|\?\s*$/i.test(sentence)) return [];
    const condition = /\bif\b([^,;.!?]*)[,;]/i.exec(sentence)?.[1];
    if (
      condition &&
      /\b(?:paid|spent|bought|purchased|put|payment|receipt|transaction)\b/i.test(condition)
    )
      return [];
    const definitePaid =
      [
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
      /\b(?:the|an?)\s+(?:amount|cost|price|contribution|payment)\s+(?:that\s+)?(?:you|each (?:side|person|member))\s+(?:(?:have|has)\s+)?(?:(?:actually|already)\s+)?(?:paid|spent|put)\b/i.test(
        sentence,
      );
    if (
      !definitePaid &&
      !/\b(?:what (?:you|each (?:side|person|member)) (?:have |has )?(?:already )?(?:paid|spent|put)|(?:you|each (?:side|person|member)) (?:have |has )?already (?:paid|spent|put)|the (?:ticket|item|purchase) you (?:actually )?bought)\b/i.test(
        sentence,
      )
    )
      return [];
    return [
      `An unqualified cost/contribution entry does not establish completed payment. Keep its actual timing open, or explicitly make a paid scenario conditional: “${sentence}”`,
    ];
  });
}
