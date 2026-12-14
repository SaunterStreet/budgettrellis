import { narrativeRepresentationIssues } from './narrative-representation';
import type { ContentPlan } from './content-plan';
import type { NarrativeContent } from './article-skeleton';

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .match(/[a-z]+/g) ?? [];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Future contract: executable branch mappings live only in the sealed table.
 * This rejects mapping prose, including correct paraphrases, rather than
 * pretending keyword similarity can prove a paraphrased decision true. */
export function sourceScopeIssues(paragraphs: readonly string[], plan: ContentPlan): string[] {
  if (
    plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@2' &&
    plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@3'
  )
    return [];
  const issues: string[] = [];
  const source = plan.objects
    .map((o) => JSON.stringify(o.block))
    .join(' ')
    .toLowerCase();
  const outcomes =
    plan.readerPromise?.kind === 'DECISION_RULE'
      ? plan.objects
          .flatMap((o) => (o.block.type === 'table' ? o.block.rows.map((r) => r[1] ?? '') : []))
          .filter(Boolean)
      : [];
  for (const paragraph of paragraphs) {
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      if (
        plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3' &&
        /\b(?:beats|outperforms|is better than|are better than|more effective than|more efficient than)\b/i.test(
          sentence,
        ) &&
        !/\b(?:not|never|do not|don['’]t|avoid)\b/i.test(sentence) &&
        !source.includes(sentence.toLowerCase())
      )
        issues.push(
          'A source object does not establish an unsupported comparative benefit. Explain its use without claiming it beats another approach.',
        );
      if (
        plan.readerPromise?.periodRequirement &&
        /\b(?:not (?:a |an? actual )?(?:schedule|daily schedule)|(?:day|week|month) labels (?:are|represent|mean) (?:only |just )?(?:steps|stages)|(?:ignore|disregard) (?:the )?(?:day|week|month) labels)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'Narrative changes a source-defined period plan into an unbound step sequence.',
        );
      if (
        plan.readerPromise?.kind === 'DECISION_RULE' &&
        /\b(?:practical|eligible|acceptable|feasible)\s+(?:means|when|if)|\b(?:is|are)\s+(?:practical|eligible|acceptable|feasible)\s+(?:when|if)\b/i.test(
          sentence,
        ) &&
        !source.includes(sentence.toLowerCase())
      )
        issues.push(
          'Narrative invents a definition for a decision input instead of leaving the source criterion and unresolved evidence intact.',
        );
      if (
        outcomes.some((label) =>
          new RegExp(
            `(?:\\b(?:choose|pick|select|recommend|use|take|try)\\s+(?:the |a |an |to )?${escape(label)}\\b|\\b${escape(label)}\\b\\s+(?:is|means|applies|occurs)|\\b${escape(label)}\\b[^.!?]{0,24}\\b(?:outcome|choice|option)\\s+(?:is|means))`,
            'i',
          ).test(sentence),
        ) &&
        /\b(?:if|when|unless|otherwise|because|means)\b/i.test(sentence)
      )
        issues.push(
          'Decision branch explanation belongs to the exact source table. Explain recording inputs and reading rows without authoring another mapping.',
        );
      if (
        /\b(?:(?:not(?: as)? (?:a |an )?(?:contract|legally binding))|(?:does not|doesn.t|cannot|can.t) (?:create|establish|impose|settle) (?:an? |any )?(?:legal )?(?:obligation|dut(?:y|ies)|liability|dispute)|legally required|legal protection)\b/i.test(
          sentence,
        ) &&
        !source.includes(sentence.toLowerCase())
      )
        issues.push('A blank record or missing source does not establish a legal conclusion.');
      if (
        /\b(?:easier to (?:sustain|maintain|keep up)|can be easier|works because|prevents? renegotiation|easy to [^.!?]{0,70}(?:overlook|miss|forget)|(?:drift|fail|errors? occur|gaps? (?:appear|accumulate))[^.!?]{0,50}(?:when|because|for practical reasons)|saves? time|reduces? (?:the )?(?:chance|risk)|prevents? (?:missed|missing|overlooking)|why .{0,35}(?:drift|fail)|because .{0,50}(?:forget|overlook))\b/i.test(
          sentence,
        ) &&
        !source.includes(sentence.toLowerCase())
      )
        issues.push('Source labels and fields do not establish behavioral or causal benefits.');
      if (
        /\b(?:cannot|must not|do not|don't|never)\s+(?:add|change|expand|insert)\b[^.!?]{0,50}\b(?:row|column|field|entry|record)/i.test(
          sentence,
        )
      )
        issues.push(
          'Immutable article source is not a prohibition on extending a reader-owned record.',
        );
      if (
        /\b(?:one|single)\s+(?:purchase|transaction|order|entry)\s+(?:per|each)\s+(?:day|week|month|period)\b/i.test(
          sentence,
        ) &&
        !/\b(?:one|single)\s+(?:purchase|transaction|order|entry)\s+(?:per|each)\s+(?:day|week|month|period)\b/i.test(
          source,
        )
      )
        issues.push('Blank row count does not establish transaction cardinality per period.');
      if (
        /\b(?:every|all)\b/i.test(source) &&
        /\b(?:choose|select|decide)\b[^.!?]{0,60}\b(?:which|what)\b[^.!?]{0,40}\b(?:include|record|track|list)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'Narrative narrows an all/every source instruction to a reader-selected subset.',
        );
      if (
        /\b(?:exclude|leave out|omit)\b[^.!?]{0,60}\b(?:total|sum|balance)\b/i.test(sentence) &&
        !/\b(?:exclude|leave out|omit)\b/i.test(source)
      )
        issues.push('Narrative invents an exclusion rule for a source total.');
    }
  }
  return [...new Set([...issues, ...narrativeRepresentationIssues(paragraphs, plan)])];
}

/** Token overlap is an auditable repetition heuristic, not semantic truth QA.
 * Only the new candidate is rejected; checkpointed neighbors never change. */
export function narrativeRepetitionIssues(
  accepted: NarrativeContent,
  candidate: readonly string[],
): string[] {
  const existing = Object.values(accepted)
    .flat()
    .flatMap((p) => p.split(/(?<=[.!?])\s+/));
  const seen: string[] = [...existing];
  for (const paragraph of candidate) {
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      const a = new Set(words(sentence));
      if (a.size < 12) {
        seen.push(sentence);
        continue;
      }
      for (const old of seen) {
        const b = new Set(words(old));
        if (b.size < 12) continue;
        const shared = [...a].filter((w) => b.has(w)).length;
        if (shared / Math.min(a.size, b.size) >= 0.86 && shared / Math.max(a.size, b.size) >= 0.7)
          return [
            'Narrative repeats a substantial explanatory sentence with only minor wording changes. Give this slot a distinct purpose.',
          ];
      }
      seen.push(sentence);
    }
  }
  return [];
}
