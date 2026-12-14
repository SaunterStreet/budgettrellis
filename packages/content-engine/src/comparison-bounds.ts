import type { ReaderPromise } from './reader-promise';

/** Bound newly authored open-ended comparisons before sealing. An explicit
 * count/member/dimension requirement retains its complete source, even when
 * it later receives an honest capacity zero. Never trim an existing object. */
export function usesBoundedComparison(p: ReaderPromise): boolean {
  return (
    p.kind === 'COMPARISON' &&
    p.cardinality == null &&
    !p.requiredNamedMembers.length &&
    !/\b(?:include|cover|all|every|required|must)\b|\b(?:dimensions?|aspects?|criteria)\s*:/i.test(
      p.topicSnapshot.notes,
    )
  );
}
