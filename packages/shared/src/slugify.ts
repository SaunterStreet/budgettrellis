/** URL slug generation with SEO-friendly transliteration. */

const TRANSLITERATIONS: Record<string, string> = {
  à: 'a',
  á: 'a',
  â: 'a',
  ä: 'a',
  ã: 'a',
  å: 'a',
  è: 'e',
  é: 'e',
  ê: 'e',
  ë: 'e',
  ì: 'i',
  í: 'i',
  î: 'i',
  ï: 'i',
  ò: 'o',
  ó: 'o',
  ô: 'o',
  ö: 'o',
  õ: 'o',
  ù: 'u',
  ú: 'u',
  û: 'u',
  ü: 'u',
  ñ: 'n',
  ç: 'c',
  $: '',
  '%': ' percent',
  '’': '',
  '‘': '',
  '“': '',
  '”': '',
  '–': '-',
  '—': '-',
};

/**
 * Convert arbitrary text to a lowercase URL slug.
 *
 * Symbols like `$` and `%` are dropped/spelled out: they read fine in titles
 * but break path routing and linking in practice. Whitespace/underscores
 * collapse into single hyphens; length is capped at 80 chars.
 */
export function slugify(input: string): string {
  const transliterated = Array.from(input.toLowerCase())
    .map((ch) => TRANSLITERATIONS[ch] ?? ch)
    .join('');

  return transliterated
    .replace(/[^a-z0-9\-\s_]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** A slug is valid if it is 1..80 chars of [a-z0-9-]. */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9-]{1,80}$/.test(slug) && !slug.includes('--');
}
