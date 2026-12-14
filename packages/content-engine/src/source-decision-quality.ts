import type { PlanBrief } from './content-plan';
import type { ReaderPromise } from './reader-promise';
/** Fresh planning only: old sealed sources remain readable. Prove literal
 * complementary whole predicates; do not guess arbitrary logical equivalence. */
export function sourceDecisionQualityIssues(brief: PlanBrief, promise: ReaderPromise): string[] {
  if (
    !['reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(promise.version) ||
    promise.kind !== 'DECISION_RULE'
  )
    return [];
  const block = brief.contentPackage?.centralSource?.block;
  if (block?.type !== 'table' || block.rows.length < 3) return [];
  const conditions = block.rows.slice(0, -1).map(([condition]) =>
    (condition ?? '')
      .toLowerCase()
      .replace(/^if\s+/, '')
      .replace(/[.!?]+$/, '')
      .trim(),
  );
  if (
    !['reader-promise@6', 'reader-promise@7'].includes(promise.version) &&
    !/^otherwise$/i.test(block.rows.at(-1)?.[0] ?? '')
  )
    return [];
  const predicates = conditions.map((s) => {
    const m = s.match(/^(.+?)\s+(is|are|can|does|do|has|have)\s+(not\s+)?(.+)$/);
    if (!m || /\b(?:and|or|unless|when|if)\b/.test(m[1]!)) return null;
    // A noun phrase may contain a relative clause ("one you can identify
    // and address"). Conjoined independent conditions are not proved here.
    if (/\b(?:and|or|unless|when|if)\b/.test(m[4]!) && !/^(?:one|a|an|the)\b/.test(m[4]!))
      return null;
    return m ? { subject: m[1], verb: m[2], negative: Boolean(m[3]), object: m[4] } : null;
  });
  return predicates.some(
    (a, i) =>
      a &&
      predicates
        .slice(i + 1)
        .some(
          (b) =>
            b &&
            a.subject === b.subject &&
            a.verb === b.verb &&
            a.object === b.object &&
            a.negative !== b.negative,
        ),
  )
    ? [
        'Earlier decision conditions are exhaustive literal opposites, making the final outcome unreachable. Give each outcome a distinct meaningful reader-controlled scenario; unknown inputs remain unresolved.',
      ]
    : [];
}
