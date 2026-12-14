/**
 * Pure display for an AI QA-repair result: summary line (revision, provider,
 * tokens, cost, QA outcome) plus per-change before/after diffs. Used both
 * immediately after an AI Fix click and for the persisted last-repair card,
 * so the operator always sees exactly what the AI changed. Never renders
 * provider reasoning — only the short structured `reason` field.
 */

export interface RepairChangeView {
  issueId: string;
  kind: string;
  blockIndex: number | null;
  before: string;
  after: string;
  reason: string;
}

export interface RepairResultData {
  newRevisionVersion?: number;
  repairPass?: number;
  provider?: string;
  model?: string;
  promptVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number | null;
  changes?: RepairChangeView[];
  skipped?: { issueId: string; error: string }[];
  qa?: { score: number; criticalFailures: number; warnings: number; passed: boolean };
}

const clip = (s: string, n = 420) => (s.length > n ? `${s.slice(0, n)}…` : s);

export function RepairResultView({ result }: { result: RepairResultData }) {
  const { changes = [], skipped = [], qa } = result;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
        {result.newRevisionVersion != null ? (
          <span className="font-semibold text-fg">revision v{result.newRevisionVersion}</span>
        ) : null}
        {result.provider ? (
          <span>
            {result.provider}/{result.model}
          </span>
        ) : null}
        {result.promptVersion ? <span>{result.promptVersion}</span> : null}
        <span>
          tokens {result.inputTokens ?? 0} in / {result.outputTokens ?? 0} out
        </span>
        {result.estimatedCostUsd != null ? (
          <span>≈ ${result.estimatedCostUsd.toFixed(4)}</span>
        ) : null}
        {qa ? (
          <span
            className={
              qa.criticalFailures === 0
                ? 'font-semibold text-brand-strong'
                : 'font-semibold text-danger-warm'
            }
          >
            QA {qa.score} · {qa.criticalFailures} critical · {qa.warnings} warning(s)
          </span>
        ) : null}
      </div>

      {changes.map((c, i) => (
        <div key={i} className="rounded-lg border border-line-soft bg-surface p-3">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-fg-muted">
            {c.issueId}
            {c.blockIndex != null
              ? ` · block #${c.blockIndex}`
              : c.kind === 'excerpt'
                ? ' · excerpt'
                : c.kind === 'seo_description'
                  ? ' · SEO description'
                  : ''}
          </p>
          <div className="space-y-1 text-sm">
            <p className="rounded bg-danger-warm/5 px-2 py-1 text-fg-muted line-through decoration-terracotta/50">
              {clip(c.before)}
            </p>
            <p className="rounded bg-ok/15/40 px-2 py-1 text-fg">{clip(c.after)}</p>
          </div>
          <p className="mt-1.5 text-xs italic text-fg-muted">{c.reason}</p>
        </div>
      ))}

      {skipped.length > 0 ? (
        <details className="text-xs text-fg-muted">
          <summary className="cursor-pointer font-semibold">
            {skipped.length} target(s) not repaired
          </summary>
          <ul className="mt-1 space-y-0.5">
            {skipped.map((s, i) => (
              <li key={i}>
                <strong>{s.issueId}</strong>: {s.error}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
