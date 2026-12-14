/** A source-owned purpose can be laid out as a subject and its qualification.
 * Keep every word; neither DOM order nor punctuation is part of its meaning. */
export function packagePurposeParts(
  label: string,
  alternatives: readonly string[] = [],
): { primary: string; qualification: string } {
  const colon = label.match(/^(.+?)(\s*\([^)]+\)|:\s*.+)$/);
  if (colon && !/\b(?:and|or|to|for|with|of|the|a|an)\s*$/i.test(colon[1]!))
    return { primary: colon[1]!, qualification: colon[2]!.replace(/^:\s*/, '').trim() };
  if (alternatives.length === 2) {
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = label.match(
      new RegExp(
        `^(${escape(alternatives[0]!)}\\s+(?:vs\\.?|versus)\\s+${escape(alternatives[1]!)})\\s+(.+)$`,
        'i',
      ),
    );
    if (match) return { primary: match[1]!, qualification: match[2]! };
  }
  return { primary: label, qualification: '' };
}

const words = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/);
/** Full subject, intent and qualification must all be visible. A multiset
 * preserves counts/amounts/repeated terms while allowing typographic layout
 * and source-owned qualifications to appear in a separate region. */
export function packagePurposeVisible(label: string, visible: readonly string[]): boolean {
  const available = new Map<string, number>();
  for (const word of words(visible.join(' '))) available.set(word, (available.get(word) ?? 0) + 1);
  for (const word of words(label)) {
    const n = available.get(word) ?? 0;
    if (!n) return false;
    available.set(word, n - 1);
  }
  return true;
}
