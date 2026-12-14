/** A real observed lower-bound bucket; short visits must not become ten
 * seconds and hidden tabs must not accrue engagement time. */
export function engagementBucket(activeMilliseconds: number): 10 | 30 | 60 | null {
  return activeMilliseconds >= 60_000
    ? 60
    : activeMilliseconds >= 30_000
      ? 30
      : activeMilliseconds >= 10_000
        ? 10
        : null;
}
