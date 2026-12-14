import { CALCULATORS } from '@budgettrellis/finance';
import type { Block } from './blocks';

export interface LinkableArticle {
  title: string;
  slug: string;
  path: string;
}
/** Never derive slugs from prose. Only published canonical metadata can enter the allowlist. */
export function canonicalArticleLinks(
  rows: { title: string; slug: string; status: string }[],
  selfSlug?: string,
): LinkableArticle[] {
  return rows
    .filter(
      (row) =>
        row.status === 'PUBLISHED' && row.slug !== selfSlug && /^[a-z0-9$%-]+$/.test(row.slug),
    )
    .map((row) => ({ title: row.title, slug: row.slug, path: `/article/${row.slug}` }));
}
export function linkInstructions(links: readonly LinkableArticle[] = []): string {
  return `Internal article links may ONLY use an exact path from this authoritative list, and only when the title genuinely matches the linked topic. Never synthesize a slug. If no relevant target exists, emit plain text without a link. No self-links. Allowlist: ${JSON.stringify(links)}`;
}
export const ARTICLE_LINK_RE = /\[([^\]]*)\]\(([^)\n]*)\)/g;
export function allowedInternalPath(path: string, slugs: Set<string>, selfSlug?: string): boolean {
  if (path.startsWith('/article/')) {
    const slug = path.slice('/article/'.length);
    return /^[a-z0-9$%-]+$/.test(slug) && slug !== selfSlug && slugs.has(slug);
  }
  return [
    '/calculators',
    '/articles',
    '/about',
    '/contact',
    '/privacy',
    '/terms',
    '/disclaimer',
    ...CALCULATORS.map((c) => c.path),
  ].includes(path);
}
/** Walk editorial text only: never URLs, calculator IDs, check inputs, or metadata. */
export function mapArticleText(
  blocks: readonly Block[],
  transform: (text: string) => string,
): Block[] {
  const walk = (value: unknown, key = ''): unknown => {
    if (typeof value === 'string')
      return [
        'text',
        'title',
        'body',
        'result',
        'caption',
        'alt',
        'q',
        'a',
        'items',
        'rows',
        'columns',
      ].includes(key)
        ? transform(value)
        : value;
    if (Array.isArray(value)) return value.map((item) => walk(item, key));
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    return value;
  };
  return blocks.map((block) => walk(block) as Block);
}
export function articleTextFields(blocks: readonly Block[]): string[] {
  const fields: string[] = [];
  mapArticleText(blocks, (text) => {
    fields.push(text);
    return text;
  });
  return fields;
}
export function allArticleLinks(blocks: readonly Block[]): string[] {
  return articleTextFields(blocks).flatMap((text) =>
    [...text.matchAll(ARTICLE_LINK_RE)].map((match) => match[2]!),
  );
}
/** Conservative relevance gate for generated links: require distinctive title words in the anchor. */
export function relevantCanonicalLink(label: string, target: LinkableArticle): boolean {
  const stop = new Set([
    'how',
    'to',
    'a',
    'the',
    'in',
    'and',
    'for',
    'your',
    'with',
    'of',
    'is',
    'plan',
    'plans',
    'money',
    'save',
    'savings',
    'budget',
    'budgeting',
  ]);
  const words = (text: string) =>
    text
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter((w) => w.length > 2 && !stop.has(w)) ?? [];
  const anchor = words(label),
    title = new Set(words(target.title));
  return anchor.length > 0 && anchor.every((word) => title.has(word));
}
export function constrainGeneratedLinks(
  blocks: Block[],
  links: readonly LinkableArticle[],
): Block[] {
  return mapArticleText(blocks, (text) =>
    text.replace(ARTICLE_LINK_RE, (full, label: string, path: string) => {
      const target = links.find((link) => link.path === path);
      return target && relevantCanonicalLink(label, target) ? full : label;
    }),
  );
}

/** Exact references to a sealed navigation target are labels, not operands
 * of the current article's calculations. Use the target's own words with
 * its currency amount removed; never relax numeric ownership scanning. */
export function linkCanonicalTitleReferences(
  blocks: Block[],
  links: readonly LinkableArticle[],
): Block[] {
  const targets = links
    .filter(
      (link) =>
        /\$[\d,.]+/.test(link.title) &&
        link.path === `/article/${link.slug}` &&
        /^[a-z0-9$%-]+$/.test(link.slug) &&
        !/[[\]()]/.test(link.title) &&
        links.filter((other) => other.title === link.title).length === 1,
    )
    .sort((a, b) => b.title.length - a.title.length);
  const replacement = (target: LinkableArticle) => {
    const label = target.title
      .replace(/\$[\d,.]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\ba\s+([aeiou])/gi, 'an $1');
    return `[${label}](${target.path})`;
  };
  const plain = (text: string) => {
    for (const target of targets) text = text.replaceAll(target.title, replacement(target));
    return text;
  };
  return mapArticleText(blocks, (text) => {
    let result = '',
      end = 0;
    for (const match of text.matchAll(ARTICLE_LINK_RE)) {
      result += plain(text.slice(end, match.index));
      const target = targets.find((t) => t.title === match[1] && t.path === match[2]);
      result += target ? replacement(target) : match[0];
      end = match.index + match[0].length;
    }
    return result + plain(text.slice(end));
  });
}
