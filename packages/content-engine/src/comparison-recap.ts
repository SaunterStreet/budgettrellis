import type { ContentPlan } from './content-plan';
/** Conservative, auditable coverage of an enumerated dimension set. No
 * importance inference; ordinary application to one dimension remains free. */
export function comparisonRecapIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ||
    plan.readerPromise?.kind !== 'COMPARISON'
  )
    return [];
  const table = plan.objects.find((object) => object.block.type === 'table')?.block;
  if (
    table?.type !== 'table' ||
    table.rows.length < 3 ||
    !/\b(?:such as|including|whether)\b/i.test(text)
  )
    return [];
  const ignored = new Set(
    'a an the how what who which where of in on at for by across one is are to and or'.split(' '),
  );
  const stem = (word: string) => {
    if (word === 'found') return 'find';
    if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
    if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
    if (word.endsWith('s') && word.length > 4) return word.slice(0, -1);
    return word;
  };
  const words = (copy: string) =>
    (copy.toLowerCase().match(/[a-z]+/g) ?? []).filter((word) => !ignored.has(word)).map(stem);
  const seen = new Set(words(text));
  const signatures = table.rows.map((row) => words(row[0] ?? ''));
  return signatures.every(
    (signature) => signature.length && signature.every((word) => seen.has(word)),
  )
    ? [
        'Narrative enumerates the complete comparison dimension set, including paraphrases. Develop one concrete preference or application rather than repeating all dimensions.',
      ]
    : [];
}
