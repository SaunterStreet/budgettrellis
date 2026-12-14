/** Select only a uniquely quoted sentence from an unaccepted paragraph.
 * This supplies no factual authority and cannot certify the resulting copy. */
export interface SentenceRepair {
  candidate: string;
  before: string;
  sentence: string;
  after: string;
  quote: string;
}
const ambiguousBoundaries = /\b(?:Mr|Mrs|Ms|Dr|Prof)\.|\b(?:e\.g|i\.e)\.|\d\.\d|["“”()[\]{}]/;
function sentences(text: string) {
  if (ambiguousBoundaries.test(text) || /[\r\n]/.test(text) || !/[.!?]$/.test(text.trim())) return;
  return [...text.matchAll(/\S[^.!?]*[.!?](?=\s|$)/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}
export function quotedSentenceRepair(
  candidate: string,
  reasons: readonly string[],
): SentenceRepair | undefined {
  const parts = sentences(candidate);
  if (!parts || parts.map((p) => p.text).join(' ') !== candidate.trim().replace(/\s+/g, ' '))
    return;
  for (const reason of reasons) {
    for (const match of reason.matchAll(/"([^"\n]+)"|“([^”\n]+)”/g)) {
      const quote = match[1] ?? match[2]!;
      if (candidate.split(quote).length !== 2) continue;
      const hits = parts.filter((p) => p.text.includes(quote));
      if (hits.length !== 1) continue;
      const hit = hits[0]!;
      return {
        candidate,
        quote,
        sentence: hit.text,
        before: candidate.slice(0, hit.start),
        after: candidate.slice(hit.end),
      };
    }
  }
}
export function applySentenceRepair(repair: SentenceRepair, output: string): string | undefined {
  if (
    repair.before + repair.sentence + repair.after !== repair.candidate ||
    !repair.sentence.includes(repair.quote)
  )
    return;
  const replacement = output.trim(),
    parts = sentences(replacement);
  if (!parts || parts.length !== 1 || parts[0]!.text !== replacement) return;
  return repair.before + replacement + repair.after;
}

/** Unaccepted prose only. A deletion creates no source claims; the complete
 * remaining paragraph must still pass every ordinary gate and source review. */
export function removeRejectedSentence(candidate: string, reasons: readonly string[]) {
  const reason = reasons.find((r) => /^Source review (?:REPETITION|UNSUPPORTED_CLAIM): /.test(r));
  if (!reason) return;
  const repair = quotedSentenceRepair(candidate, [reason]);
  if (!repair) return;
  const after = (repair.before + repair.after).replace(/\s{2,}/g, ' ').trim();
  if (!after || after === candidate) return;
  return {
    before: candidate,
    after,
    quote: repair.quote,
    removedSentence: repair.sentence,
    reason: reason.startsWith('Source review REPETITION:')
      ? ('REPETITION' as const)
      : ('UNSUPPORTED_CLAIM' as const),
  };
}
