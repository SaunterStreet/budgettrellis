import { readArtifactSelectionSummary } from '@budgettrellis/services';

const reasonLabels: Record<string, string> = {
  PRESENTATION_NOT_CERTIFIED: 'This presentation has not passed editorial certification.',
  SAME_UNDERLYING_ARTIFACT:
    'Another selected candidate already communicates this useful operation.',
  LIVE_ARTIFACT_OCCUPIED: 'This useful artifact already exists among live creatives.',
  NO_CHECKED_FACT_CONTEXT:
    'The article does not contain the checked fact context this presentation requires.',
  BOUNDED_SELECTION_FULL: 'The selection already contains its maximum of three outputs.',
  RENDER_BLOCKED: 'The presentation did not pass rendering checks.',
  FEED_UNREADABLE: 'The presentation did not pass feed-size checks.',
  INSUFFICIENT_STANDALONE_VALUE: 'The candidate does not offer enough useful information to save.',
  PRESENTATION_DOES_NOT_HELP: 'The presentation does not make the information more useful.',
  LIVE_DUPLICATE: 'Equivalent useful information already exists among live creatives.',
  LIVE_SEMANTIC_DUPLICATE: 'Equivalent useful information already exists among live creatives.',
  MATH_BLOCKED: 'The candidate did not pass checks against the article’s numbers.',
};
function explainReasons(reason: string) {
  return reason
    .split('; ')
    .map(
      (code) =>
        reasonLabels[code.split(':')[0]!] ??
        'A deterministic safety or quality check rejected this candidate.',
    )
    .filter((x, i, all) => all.indexOf(x) === i)
    .join(' ');
}

/** Keep operational failure separate from a successful, intentionally small selection. */
export function CreativeJobFeedback({
  payload,
  error,
}: {
  payload: unknown;
  error?: string | null;
}) {
  const summary = readArtifactSelectionSummary(payload);
  const capacity = Boolean(
    error && /PLANNER_POOL_EXHAUSTED|PLANNER_SEARCH_BOUNDED|DIVERSITY_CAPACITY/.test(error),
  );
  return (
    <>
      {summary ? (
        <div className="mt-1 text-sm">
          <p className="font-medium">
            {summary.selected > 0
              ? `${summary.selected} recommended for human review.`
              : 'No qualifying creatives found. Your existing review batch is unchanged.'}
          </p>
          {'escalation' in summary && summary.escalation ? (
            <p className="mt-1 rounded border border-warning/40 bg-warning/10 p-2 text-xs text-warn">
              {summary.escalation}
            </p>
          ) : null}
          <p className="text-xs text-fg-muted">
            Candidates considered: {summary.considered} · Rendered: {summary.rendered} ·{' '}
            Recommended: {summary.selected}
            {'funnel' in summary && summary.funnel
              ? ` · Utilities: ${summary.funnel.canonicalUtilities} · Interpretations: ${summary.funnel.interpretations} · History-rejected: ${summary.funnel.historyRejected} · Visual-rejected: ${summary.funnel.visualRejected}`
              : ''}
            .
          </p>
          {summary.rejected.length ? (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer">Why candidates were not selected</summary>
              <ul className="mt-1 list-inside list-disc">
                {summary.rejected.map((r) => (
                  <li key={r.candidateId}>
                    {explainReasons(r.reason)}
                    <details className="text-fg-muted">
                      <summary>Technical details</summary>
                      {r.reason} ({r.candidateId})
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <div className="mt-1 text-xs text-danger-warm">
          <p>
            {capacity
              ? 'Generation stopped: not enough unused directions could satisfy the requested batch size and diversity rules. No duplicates were accepted to fill the batch.'
              : 'This job failed. Review the technical details before trying again.'}
          </p>
          {capacity ? (
            <p className="mt-1">
              This describes the available candidate pool, not necessarily exhaustion of every
              layout. The previous review batch remains available.
            </p>
          ) : null}
          <details className="mt-1">
            <summary className="cursor-pointer">Technical details</summary>
            <pre className="mt-1 max-w-2xl whitespace-pre-wrap break-words rounded bg-surface-alt p-2 font-mono text-[11px]">
              {error}
            </pre>
          </details>
        </div>
      ) : null}
    </>
  );
}
