'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { aiFixAction } from '@/app/actions/articles';
import { RepairResultView, type RepairResultData } from './RepairResultView';

/**
 * Operator-initiated AI repair pass. Explicit click only — the system never
 * repairs silently. The confirm step states exactly what will happen and that
 * approval/publishing is not part of it.
 */
export function RepairPanel({
  articleId,
  revisionVersion,
  eligibleCount,
  passesUsed,
  maxPasses,
  maxPassesReached,
}: {
  articleId: string;
  revisionVersion: number;
  eligibleCount: number;
  passesUsed: number;
  maxPasses: number;
  maxPassesReached: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<RepairResultData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    if (
      !window.confirm(
        `One bounded pass will repair ${eligibleCount} eligible issue(s). It will not approve or publish.` +
          (passesUsed > 0 ? `\n\nNote: repair pass ${passesUsed + 1} of ${maxPasses}.` : ''),
      )
    ) {
      return;
    }
    setError(null);
    setResult(null);
    const fd = new FormData();
    fd.set('articleId', articleId);
    fd.set('expectedRevisionVersion', String(revisionVersion));
    start(async () => {
      const outcome = await aiFixAction(fd);
      if (!outcome.ok) {
        setError(outcome.reason ?? 'Repair failed.');
      } else {
        setResult(outcome);
      }
      router.refresh();
    });
  };

  return (
    <div className="rounded-xl border border-line-soft bg-surface p-5 shadow-soft">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-fg">Repair blockers</p>
          <p className="text-xs text-fg-muted">
            Pass {passesUsed}/{maxPasses} used · {eligibleCount} repairable issue(s) · creates a new
            revision and re-runs QA
          </p>
        </div>
      </div>
      <p className="mb-3 text-xs text-fg-muted">
        Safe fixes run first. Other eligible edits may use AI. Review the new revision before
        approving.
      </p>
      <button
        type="button"
        disabled={pending || eligibleCount === 0 || maxPassesReached}
        onClick={run}
        className="admin-btn-primary admin-btn-sm"
      >
        {pending
          ? 'Repairing…'
          : maxPassesReached
            ? 'Repair limit reached — edit manually'
            : `Repair eligible issues (${eligibleCount})`}
      </button>
      {error ? (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-warning/15 px-3 py-2 text-xs font-medium text-warn"
        >
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-brand-strong">
            Repair applied — review, then approve manually
          </p>
          <RepairResultView result={result} />
        </div>
      ) : null}
    </div>
  );
}
