import type { ReactNode } from 'react';

export function MetricCard({
  label,
  value,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'good' | 'warn' | 'bad';
  icon?: ReactNode;
}) {
  const toneText =
    tone === 'good'
      ? 'text-ok'
      : tone === 'warn'
        ? 'text-warn'
        : tone === 'bad'
          ? 'text-danger-warm'
          : 'text-fg';
  const toneBar =
    tone === 'good'
      ? 'bg-ok'
      : tone === 'warn'
        ? 'bg-warn'
        : tone === 'bad'
          ? 'bg-danger-warm'
          : 'bg-line-strong';
  return (
    <div className="group relative overflow-hidden rounded-xl border border-line-soft bg-elevated p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      {/* Accent bar */}
      <div
        aria-hidden="true"
        className={`absolute top-0 left-0 h-full w-[3px] opacity-30 transition-opacity duration-200 group-hover:opacity-100 ${toneBar}`}
      />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold tracking-wider text-fg-muted uppercase">
            {label}
          </p>
          <p
            className={`font-display mt-2 text-2xl font-bold tracking-tight tabular-nums ${toneText}`}
          >
            {value}
          </p>
          {hint ? <p className="mt-1.5 text-xs leading-snug text-fg-subtle">{hint}</p> : null}
        </div>
        {icon ? <div className="text-fg-subtle">{icon}</div> : null}
      </div>
    </div>
  );
}

const STATUS_TONES: Record<string, string> = {
  // articles
  IDEA: 'bg-surface-alt text-fg-muted',
  BRIEF: 'bg-surface-alt text-fg-muted',
  GENERATING: 'bg-warn-soft text-warn',
  DRAFT: 'bg-surface-alt text-fg-muted',
  QA: 'bg-warn-soft text-warn',
  READY: 'bg-ok-soft text-ok',
  PUBLISHED: 'bg-brand-strong text-page',
  ARCHIVED: 'bg-surface-alt text-fg-subtle',
  // pins
  SCHEDULED: 'bg-warn-soft text-warn',
  FAILED: 'bg-danger-soft text-danger-warm',
  // jobs
  PENDING: 'bg-surface-alt text-fg-muted',
  RUNNING: 'bg-warn-soft text-warn',
  COMPLETED: 'bg-ok-soft text-ok',
  CANCELLED: 'bg-surface-alt text-fg-subtle',
  // creatives
  CONCEPT: 'bg-surface-alt text-fg-muted',
  APPROVED: 'bg-ok-soft text-ok',
  RENDERED: 'bg-brand-strong text-page',
  SUPERSEDED: 'bg-surface-alt text-fg-subtle',
  REJECTED: 'bg-danger-soft text-danger-warm',
  UNCERTAIN: 'bg-warn-soft text-warn',
  SUBMITTING: 'bg-info-soft text-info',
  RECONCILING: 'bg-info-soft text-info',
  SKIPPED: 'bg-surface-alt text-fg-subtle',
  NEEDS_ATTENTION: 'bg-warn-soft text-warn',
  PASS: 'bg-ok-soft text-ok',
  MATH_BLOCKED: 'bg-danger-soft text-danger-warm',
  // generic
  VERIFIED: 'bg-ok-soft text-ok',
  UNVERIFIED: 'bg-warn-soft text-warn',
  RUNNING_EXP: 'bg-warn-soft text-warn',
};

const formatStatus = (s: string) =>
  s === 'PUBLISHED'
    ? 'PUBLISHED'
    : s === 'RENDERED'
      ? 'RENDERED'
      : s.replaceAll('_', ' ').toLowerCase();

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONES[status] ?? 'bg-surface-alt text-fg-muted';
  const isSolid = status === 'PUBLISHED' || status === 'RENDERED';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide whitespace-nowrap ${tone} ${isSolid ? 'uppercase' : 'capitalize'}`}
    >
      {status === 'PUBLISHED' && (
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
      {formatStatus(status)}
    </span>
  );
}

export function AdminCard({
  title,
  description,
  action,
  children,
  className,
  pad = true,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section
      className={`min-w-0 overflow-hidden rounded-xl border border-line-soft bg-surface shadow-card ${className ?? ''}`}
    >
      {title ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-5 py-3">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-brand-strong">{title}</h2>
            {description ? <p className="mt-0.5 text-xs text-fg-subtle">{description}</p> : null}
          </div>
          {action}
        </header>
      ) : null}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center">
        <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-fg-subtle">
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.85.99 6.57 2.57L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          <p className="text-sm text-fg-muted">{children}</p>
        </div>
      </td>
    </tr>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      {icon ?? (
        <svg
          width="40"
          height="40"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          className="text-fg-subtle"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.85.99 6.57 2.57L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
      )}
      <h3 className="font-display text-lg font-bold text-brand-strong">{title}</h3>
      {description ? (
        <p className="max-w-sm text-sm leading-relaxed text-fg-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="admin-pagehead">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="text-[11px] font-bold tracking-wider text-fg-muted uppercase">{label}</p>
      <p className="font-display mt-0.5 text-xl font-bold tabular-nums text-fg">{value}</p>
      {sub ? <p className="text-xs text-fg-subtle">{sub}</p> : null}
    </div>
  );
}
