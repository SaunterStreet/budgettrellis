import type { Block } from './blocks';
import type { ContentPlan } from './content-plan';
import { centralReadingIntroduction, decisionReadingProtocol } from './narrative-guidance';

/** A literal padding heuristic; source names and code guidance are excluded.
 * It does not certify arbitrary semantic distinctness. */
export function repeatedContextIssues(blocks: readonly Block[], plan: ContentPlan): string[] {
  if (
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return [];
  const tokens = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .match(/[a-z]+/g) ?? [];
  const source = tokens(JSON.stringify(plan.objects.map((o) => o.block))).join(' ');
  const skip = new Set([centralReadingIntroduction(plan), decisionReadingProtocol(plan)]);
  const paragraphs = blocks
    .flatMap((b) =>
      b.type === 'paragraph' || b.type === 'callout'
        ? [b.text]
        : b.type === 'faq'
          ? b.items.map((i) => i.a)
          : [],
    )
    .filter((p) => !skip.has(p));
  const common = new Set(
    'a an the and or but if when to of for in on at with from as is are was were be been it its that this these those you your own can would could may so then them they their have has had'.split(
      ' ',
    ),
  );
  const occurrences = new Map<string, Set<number>>();
  paragraphs.forEach((p, index) => {
    const words = tokens(p);
    // Context examples may change their comma/or punctuation without adding
    // a new detail. Compare the first literal example, not its conjunction.
    for (const match of p.matchAll(/\b(?:such as|for example|like)\s+([^,.!?;]{3,120})/gi)) {
      const example = tokens(match[1]!.split(/\b(?:or|and)\b/i)[0]!).join(' ');
      if (tokens(example).length < 3 || source.includes(example)) continue;
      const key = `example: ${example}`;
      const hits = occurrences.get(key) ?? new Set<number>();
      hits.add(index);
      occurrences.set(key, hits);
    }
    for (let i = 0; i + 8 <= words.length; i++) {
      const phrase = words.slice(i, i + 8).join(' ');
      if (
        source.includes(phrase) ||
        new Set(words.slice(i, i + 8).filter((w) => !common.has(w))).size < 3
      )
        continue;
      const hits = occurrences.get(phrase) ?? new Set<number>();
      hits.add(index);
      occurrences.set(phrase, hits);
    }
  });
  for (const [phrase, hits] of occurrences)
    if (hits.size >= 3)
      return [
        `The same contextual phrase repeats in at least three paragraphs (${JSON.stringify(phrase)}). Give each paragraph a distinct useful detail rather than repeat that example.`,
      ];
  return [];
}
