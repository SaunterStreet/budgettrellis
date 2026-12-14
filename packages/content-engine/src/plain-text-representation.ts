/** Remove only a duplicate of the exact code-owned heading. Never join prose,
 * remove an arbitrary heading, truncate a sentence, or parse model structure. */
export function normalizeExactHeading(raw: string, heading: string | null): string {
  if (!heading) return raw;
  const match = /^(.*?)\r?\n[ \t]*\r?\n([^\r\n]+)$/.exec(raw);
  return match && match[1] === heading ? match[2]! : raw;
}
