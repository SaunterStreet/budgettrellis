import type { ContentPlan } from './content-plan';

const tokens = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const equivalentWords: Record<string, string> = { provided: 'supplied', provides: 'supplies' };
const common = new Set(
  'a an the and or but to of for in on at with from as is are was were be been it its that this these those you your own can would could may so then them they their have has had before after'.split(
    ' ',
  ),
);
/** Matching-only repetition guard for fresh adjacent prose units. It does not
 * infer factual equivalence or rewrite the accepted unit. */
export function proseUnitRepetitionIssues(
  main: string,
  context: string,
  plan: ContentPlan,
): string[] {
  if (
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return [];
  const normalizedMain = tokens(main).join(' '),
    normalizedContext = tokens(context).join(' ');
  const definitions =
    plan.readerPromise?.kind === 'REFERENCE'
      ? plan.objects.flatMap((o) =>
          o.block.type === 'table' ? o.block.rows.map((r) => r[1] ?? '') : [],
        )
      : [];
  for (const definition of definitions) {
    const words = tokens(definition);
    if (
      words.length >= 6 &&
      normalizedMain.includes(words.join(' ')) &&
      normalizedContext.includes(words.join(' '))
    )
      return [
        'The context repeats the same complete source definition already used in the accepted main explanation. Add its distinct context or recipient question without recopying the definition.',
      ];
  }
  const content = (sentence: string) =>
    new Set(
      tokens(sentence)
        .filter((w) => !common.has(w))
        .map((w) => equivalentWords[w] ?? w),
    );
  const oldSentences = main.split(/(?<=[.!?])\s+/).map(content);
  let repeated = 0,
    substantialRepeated = false;
  for (const sentence of context.split(/(?<=[.!?])\s+/)) {
    const a = content(sentence);
    if (a.size < 6) continue;
    if (
      oldSentences.some((b) => {
        const shared = [...a].filter((w) => b.has(w)).length;
        const matched =
          b.size >= 6 &&
          shared / Math.min(a.size, b.size) >= 0.82 &&
          shared / Math.max(a.size, b.size) >= 0.7;
        if (matched && shared >= 8) substantialRepeated = true;
        return matched;
      })
    )
      repeated++;
  }
  return substantialRepeated || repeated >= 2
    ? [
        'The context repeats a substantial clarification or multiple parts of the accepted main explanation. Keep the main fixed and develop only the distinct clarification or recipient task.',
      ]
    : [];
}
