import { buildBatchContext, type BatchContext, type RepairRow } from './creative-repair';

/** A read-only display boundary, never a substitute for approval or generation QA.
 * Persisted older/partial specs remain visible even when geometry cannot be rebuilt. */
export function readStudioBatchContext(
  rows: readonly RepairRow[],
  articleId: string,
): { context: BatchContext | null; error: string | null } {
  try {
    return { context: buildBatchContext(rows, articleId), error: null };
  } catch (error) {
    return {
      context: null,
      error: error instanceof Error ? error.message : 'Stored batch details are unavailable.',
    };
  }
}
