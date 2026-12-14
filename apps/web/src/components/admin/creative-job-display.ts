import { progressPayload, readArtifactSelectionSummary } from '@budgettrellis/services';

/** Display persisted state without inventing successful QA from an absent result. */
export function creativeJobDisplay(payload: unknown, status: string) {
  const data = payload as { operation?: unknown; selectionMode?: unknown } | null;
  const operation = typeof data?.operation === 'string' ? data.operation : '';
  const artifact = operation === 'ARTIFACT_BATCH' || data?.selectionMode === 'ARTIFACT_SELECTION';
  const selection = readArtifactSelectionSummary(payload);
  const progress = progressPayload(payload);
  const stage =
    status === 'FAILED' || status === 'CANCELLED'
      ? status
      : status === 'COMPLETED'
        ? artifact
          ? selection
            ? selection.selected > 0
              ? 'Selected for human review'
              : 'Selection complete — no qualifying outputs'
            : 'Selection complete — result details unavailable'
          : 'Rendered · QA passed'
        : (progress?.stage ??
          (operation === 'V4_CRITIC' ? 'Reviewing visuals' : 'Planning directions'));
  return { operation, artifact, selection, progress, stage };
}
