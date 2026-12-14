import type { QaReport } from '@budgettrellis/content-engine';
import type { QaIssueView } from '@budgettrellis/services';

const CATEGORY_LABELS: Record<string, { label: string; className: string }> = {
  SAFE_AI_EDITORIAL_REPAIR: { label: 'AI-fixable', className: 'bg-ok/15 text-brand-strong' },
  SOURCE_REQUIRED: { label: 'source required', className: 'bg-warning/15 text-warn' },
  DETERMINISTIC_REPAIR: {
    label: 'safe repair available',
    className: 'bg-surface-alt text-fg-muted',
  },
  HUMAN_ONLY: { label: 'human only', className: 'bg-danger-warm/10 text-danger-warm' },
};

function IssueBadges({ issue }: { issue: QaIssueView }) {
  const cat = CATEGORY_LABELS[issue.category] ?? CATEGORY_LABELS['HUMAN_ONLY']!;
  return (
    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${cat.className}`}>
        {cat.label}
      </span>
      {issue.blockIndex != null ? (
        <span className="rounded bg-surface-alt px-1.5 py-0.5 text-[10px] font-semibold text-fg-muted">
          block #{issue.blockIndex}
        </span>
      ) : null}
    </span>
  );
}

export function QaReportView({
  report,
  issues = [],
}: {
  report: QaReport;
  issues?: QaIssueView[];
}) {
  const issueByCheck = new Map(issues.map((i) => [i.checkId, i]));
  return (
    <div className="rounded-xl border border-line-soft bg-surface p-5 shadow-soft">
      <div className="mb-4 flex items-center gap-3">
        <span
          className={`font-display text-3xl font-bold ${
            report.passed ? 'text-brand-strong' : 'text-danger-warm'
          }`}
        >
          {report.score}
        </span>
        <div>
          <p className="font-semibold text-fg">
            {report.passed ? 'QA passed' : `Blocked: ${report.criticalFailures} critical issue(s)`}
          </p>
          <p className="text-xs text-fg-muted">
            {report.warnings} warning(s) · ran {new Date(report.ranAt).toLocaleString()}
          </p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {report.checks
          .filter((c) => !c.passed || c.severity === 'critical')
          .map((check) => {
            const issue = issueByCheck.get(check.id);
            return (
              <li
                key={check.id}
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
                  check.passed
                    ? 'bg-ok/15/50 text-fg-muted'
                    : check.severity === 'critical'
                      ? 'bg-danger-warm/10 text-danger-warm'
                      : 'bg-warning/15 text-warn'
                }`}
              >
                <span aria-hidden="true" className="font-bold">
                  {check.passed ? '✓' : check.severity === 'critical' ? '✕' : '!'}
                </span>
                <span>
                  <strong>{issue?.repairLabel ?? check.id}</strong>
                  {issue ? <IssueBadges issue={issue} /> : null}
                  {check.message ? <> — {check.message}</> : null}
                  {issue?.notRepairableReason ? (
                    <span className="mt-0.5 block text-xs font-medium text-fg-muted">
                      {issue.notRepairableReason}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
      </ul>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-semibold text-fg-muted">
          Show all {report.checks.length} checks
        </summary>
        <ul className="mt-2 space-y-1 text-xs text-fg-muted">
          {report.checks.map((c) => (
            <li key={c.id}>
              {c.passed ? '✓' : '✕'} {c.id} ({c.severity})
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
