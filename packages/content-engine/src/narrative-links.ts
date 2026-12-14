import type { Block } from './blocks';
import type { LinkableArticle } from './internal-links';

/** Wrap an existing exact phrase, without adding prose or touching canonical
 * objects. Ambiguous phrases stay plain. Targets come only from the plan's
 * published navigation allowlist; never synthesize a path or a title. */
export function attachNarrativeLinks(
  blocks: readonly Block[],
  links: readonly LinkableArticle[],
  selfSlug: string,
) {
  const targets = links.filter(
    (l) => l.slug !== selfSlug && /^[a-z0-9%-]+$/.test(l.slug) && l.path === `/article/${l.slug}`,
  );
  // A title fragment can be a grammatical phrase with no subject relevance
  // ("are coming", "due date"). Only a complete approved title establishes
  // an unambiguous reference without inventing an anchor or its meaning.
  const phrases = targets
    .filter((target) => target.title.trim().length >= 8 && !/\d/.test(target.title))
    .map((target) => ({ label: target.title.trim(), target }))
    .filter(
      (p) =>
        new Set(
          targets
            .filter((t) => t.title.trim().toLowerCase() === p.label.toLowerCase())
            .map((t) => t.path),
        ).size === 1,
    )
    .sort((a, b) => b.label.length - a.label.length || a.target.path.localeCompare(b.target.path));
  const used = new Set<string>();
  const evidence: { blockIndex: number; label: string; path: string }[] = [];
  const result = blocks.map((block, blockIndex): Block => {
    if (
      block.type !== 'paragraph' ||
      block.sourceObjectId ||
      block.quantitativeFactId ||
      used.size >= 2 ||
      /\[[^\]]+\]\(/.test(block.text)
    )
      return structuredClone(block);
    for (const p of phrases) {
      if (used.has(p.target.path)) continue;
      const re = new RegExp(`\\b${p.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const found = block.text.match(re);
      if (!found) continue;
      used.add(p.target.path);
      evidence.push({ blockIndex, label: found[0], path: p.target.path });
      return { ...block, text: block.text.replace(re, `[${found[0]}](${p.target.path})`) };
    }
    return structuredClone(block);
  });
  return { blocks: result, evidence };
}
