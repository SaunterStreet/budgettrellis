/** Referencing a different named member in each developed explanation does
 * not reproduce a list. Bare/disguised distributed recaps still fail, as do
 * multiple substantial members copied into one paragraph. This recognizes
 * copy shape only; the source critic still proves each explanation's scope. */
export function developedMemberReferences(
  members: readonly string[],
  paragraphs: readonly string[],
): boolean {
  const normalize = (copy: string) =>
    copy
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!?]+$/, '');
  const matches = paragraphs.map((copy) => members.filter((member) => copy.includes(member)));
  if (matches.some((set) => set.length > 1)) return false;
  return members.every((member) =>
    paragraphs.some((copy, i) => {
      if (!matches[i]!.includes(member)) return false;
      const context = normalize(copy.replaceAll(member, '')).match(/[a-z]+/g) ?? [];
      // A label plus 'this is a suggestion' is a distributed recap. A developed
      // reader action remains subject to the independent truth/purpose critic.
      const meaningful = new Set(
        context.filter(
          (word) =>
            !/^(?:a|an|the|and|or|to|of|for|in|on|at|as|is|are|it|its|this|that|these|those|you|your|can|may|with|from|be|use|consult|suggestion|suggestions|entry|entries|list|named|name|keep|read)$/.test(
              word,
            ),
        ),
      );
      return meaningful.size >= 12;
    }),
  );
}
