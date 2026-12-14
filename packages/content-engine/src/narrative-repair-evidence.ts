import { readContentPlan, type ContentPlan } from './content-plan';
import type { NarrativeContent } from './article-skeleton';
const words = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[a-z]+/g) ?? [];
/** Prompt evidence only. Every span is copied from returned prose; no accepted
 * paragraph, source object or threshold is changed. */
export function narrativeRepairEvidence(
  rawPlan: ContentPlan,
  accepted: NarrativeContent,
  rejected: readonly string[],
  failures: readonly string[] = [],
) {
  const plan = readContentPlan(rawPlan);
  if (
    ![
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return;
  const earlier = Object.values(accepted).flat();
  const sentences = earlier.flatMap((p) => p.split(/(?<=[.!?])\s+/));
  const repeatedSentences = rejected
    .flatMap((p) => p.split(/(?<=[.!?])\s+/))
    .flatMap((candidate) => {
      const a = new Set(words(candidate));
      if (a.size < 12) return [];
      const prior = sentences.find((sentence) => {
        const b = new Set(words(sentence));
        const shared = [...a].filter((w) => b.has(w)).length;
        return (
          b.size >= 12 &&
          shared / Math.min(a.size, b.size) >= 0.86 &&
          shared / Math.max(a.size, b.size) >= 0.7
        );
      });
      return prior ? [{ candidate, alreadyExplained: prior }] : [];
    });
  const repeatedOpenings = rejected.flatMap((candidate) => {
    const prefix = words(candidate).slice(0, 5).join(' ');
    const prior = earlier.find((p) => words(p).slice(0, 5).join(' ') === prefix);
    return prior
      ? [
          {
            candidate: candidate.split(/(?<=[.!?])\s+/)[0]!,
            alreadyUsed: prior.split(/(?<=[.!?])\s+/)[0]!,
          },
        ]
      : [];
  });
  const quotedDefects = failures.flatMap((reason) => {
    const quote = /"([^"]+)"/.exec(reason)?.[1];
    return quote && rejected.some((p) => p.includes(quote)) ? [{ span: quote, reason }] : [];
  });
  return { repeatedSentences, repeatedOpenings, quotedDefects };
}
