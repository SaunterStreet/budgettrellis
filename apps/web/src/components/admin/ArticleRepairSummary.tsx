/** Read-only article provenance; no creative or generation actions. */
export function ArticleRepairSummary({
  id,
  title,
  repair,
}: {
  id: string;
  title: string;
  repair: unknown;
}) {
  const record =
    repair && typeof repair === 'object' && !Array.isArray(repair)
      ? (repair as Record<string, unknown>)
      : null;
  const changes = Array.isArray(record?.changes) ? record.changes : [];
  const reasons = changes.flatMap((change) =>
    change && typeof change === 'object' && typeof change.reason === 'string'
      ? [change.reason]
      : [],
  );
  return (
    <div className="rounded-xl border border-line-soft bg-surface p-3 text-sm">
      <a className="font-semibold underline" href={`/admin/articles/${id}`}>
        {title} — article QA and repair history
      </a>
      {record ? (
        <>
          <p className="mt-1 text-xs text-fg-muted">
            Repair history retained. See Article Detail for current QA and approval status.
          </p>
          <details className="mt-1 text-xs">
            <summary>What changed and why</summary>
            <ul>
              {[...new Set(reasons)].map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </div>
  );
}
