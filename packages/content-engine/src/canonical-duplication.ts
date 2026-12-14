import type { Block } from './blocks';

const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stripOrdinal = (text: string) => text.replace(/^\s*(?:[-*•]\s*|\d+[.)]\s*)/, '');
const blank = (text: string) => /^(?:\s|_|\.|·|…|\[(?:blank|your entry)\]|\(blank\))*$/i.test(text);
const stop = new Set(
  'a an the and or to for of in on with by as at is are be it its this that these those you your each every same all any only before after whether if no not under from using use get ask means rule defined plan planned'.split(
    ' ',
  ),
);
const anchors = (text: string) =>
  new Set(
    normalize(text)
      .split(' ')
      .filter((w) => !stop.has(w))
      .map((w) => w.replace(/(?:ing|ed|s)$/, '')),
  );

function fragments(blocks: readonly Block[]): string[] {
  return blocks.flatMap((block) =>
    block.type === 'paragraph' || block.type === 'callout'
      ? [block.text]
      : block.type === 'faq'
        ? block.items.map((item) => item.a)
        : [],
  );
}

/** Detect recreated literal objects, not mentions or interpretations of their
 * members. Explanations can name every field without becoming a second form. */
export function obviousCanonicalDuplicateIssues(
  blocks: readonly Block[],
  objects: readonly { block: Block }[],
): string[] {
  const unbound = blocks.filter((block) => !block.sourceObjectId);
  const bodyCopies = fragments(unbound);
  const copies = [
    ...bodyCopies,
    ...unbound.flatMap((block) =>
      block.type === 'heading'
        ? [block.text]
        : block.type === 'callout'
          ? [block.title ?? '']
          : block.type === 'faq'
            ? block.items.map((item) => item.q)
            : [],
    ),
  ];
  const splitLines = (copy: string) => copy.split(/\n|\s*[•;]\s*|(?=\s\d+[.)]\s)/);
  const lines = bodyCopies.flatMap(splitLines);
  for (const { block } of objects) {
    if (block.type === 'list') {
      const members = block.items.map((item) => normalize(stripOrdinal(item)));
      if (!members.length) continue;
      const bare = new Set(lines.map((line) => normalize(stripOrdinal(line))));
      if (members.every((member) => bare.has(member)))
        return ['Narrative recreates a complete canonical list.'];
      if (
        copies.some((copy) => {
          let remainder = normalize(copy);
          for (const member of [...members].sort((a, b) => b.length - a.length)) {
            const match = new RegExp(`(^| )${escape(member)}(?= |$)`);
            if (!match.test(remainder)) return false;
            remainder = remainder.replace(match, '$1').trim();
          }
          return remainder.length === 0;
        })
      )
        return ['Narrative recreates a complete canonical list.'];
      // A single short paragraph recapping every action is another complete
      // object even with small grammatical changes. Separate member discussion
      // and one/two-member examples remain ordinary useful explanation.
      if (
        members.length >= 3 &&
        bodyCopies.some((copy) => {
          const normalized = normalize(copy),
            seen = anchors(copy);
          const allLiteral = members.every((member) => normalized.includes(member));
          const inventoryCue =
            /\b(?:costs?|items?|categories|list|checklist)\s+(?:are|includes?|covers?)\b|\b(?:full|complete)\s+(?:list|checklist)\b/i.test(
              copy,
            );
          if (allLiteral && inventoryCue) return true;
          if (!members.every((member) => member.split(' ').length >= 6)) return false;
          if (normalized.split(' ').length > members.join(' ').split(' ').length + 45) return false;
          return members.every((member) => {
            const words = anchors(member),
              covered = [...words].filter((word) => seen.has(word)).length;
            return words.size >= 3 && covered >= 3 && covered / words.size >= 0.6;
          });
        })
      )
        return ['Narrative restates a complete canonical checklist.'];
      // Long action copies embedded in a paragraph/callout are literal recaps;
      // short category names may legitimately occur together in explanation.
      if (
        members.every((member) => member.length >= 15) &&
        copies.some((copy) =>
          normalize(copy.replace(/(^|\s)\d+[.)]\s+/g, '$1')).includes(members.join(' ')),
        )
      )
        return ['Narrative recreates a complete canonical list.'];
    }
    if (block.type === 'table') {
      const rows = block.rows.map((row) => row.map(normalize));
      const bareRows = new Set(lines.map((line) => normalize(stripOrdinal(line))));
      const copiedRows = copies.flatMap(splitLines).flatMap((line) => {
        if (!line.includes('|')) return [];
        const cells = line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => (blank(cell.trim()) ? '' : normalize(cell)));
        return [cells];
      });
      if (
        rows.length &&
        rows.every(
          (row) =>
            (row.slice(1).some((cell) => cell.length > 0) && bareRows.has(row.join(' ').trim())) ||
            copiedRows.some(
              (copy) =>
                copy.length === row.length && copy.every((cell, index) => cell === row[index]),
            ),
        )
      )
        return ['Narrative recreates a complete canonical table.'];
      if (
        rows.length >= 2 &&
        block.rows.every((row) => row.slice(1).every((cell) => cell === ''))
      ) {
        const recreated = block.rows.every((row) =>
          copies.some((copy) => {
            const label = escape(row[0]!.normalize('NFKC').trim());
            // A label plus an actual blank-entry marker is a copied form row.
            // “Hobby name: choose a specific plan” remains ordinary explanation.
            const rowPattern = new RegExp(
              `(?:^|\\n)\\s*(?:[-*•]\\s*|\\d+[.)]\\s*)?${label}\\s*[:|]?\\s*(?:_{2,}|[.·…]{2,}|\\[(?:blank|your entry)\\]|\\(blank\\))(?=\\s|$|[-—–])`,
              'i',
            );
            return rowPattern.test(copy);
          }),
        );
        if (recreated) return ['Narrative recreates a complete canonical blank form.'];
      }
    }
  }
  return [];
}
