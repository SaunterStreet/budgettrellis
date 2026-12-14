'use client';

import { useActionState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  approveCreativeAction,
  archiveCreativeAction,
  enqueueRenderBatchAction,
  enqueueRenderAction,
  generateConceptsAction,
  selectArtifactCandidatesAction,
  validateBatchAction,
  previewBatchRepairAction,
} from '@/app/actions/creatives';
import { createPinFromCreativeAction } from '@/app/actions/creatives';

export function StudioControls({
  articles,
  selectedId,
  hasActiveBatch,
  mediaMode,
  v4,
  activeJobs = false,
}: {
  articles: { id: string; title: string; status: string }[];
  selectedId?: string;
  hasActiveBatch?: boolean;
  /** Truthful media policy: 'CODE only' or the mixed-media spend summary. */
  mediaMode?: string;
  v4?: { enabled: boolean; director: boolean; critic: boolean; certifiedRecipes: number };
  activeJobs?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!activeJobs) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [activeJobs, router]);
  const [conceptState, conceptAction, conceptPending] = useActionState(
    async (_prev: { message?: string; error?: string } | undefined, formData: FormData) => {
      const result = await generateConceptsAction(formData);
      router.refresh();
      return result;
    },
    undefined,
  );
  const [artifactState, artifactAction, artifactPending] = useActionState(
    async (_previous: { message?: string; error?: string } | undefined, formData: FormData) => {
      const result = await selectArtifactCandidatesAction(formData);
      router.refresh();
      return result;
    },
    undefined,
  );
  const [renderState, renderAction, renderPending] = useActionState(
    async (_prev: { message?: string } | undefined, formData: FormData) =>
      enqueueRenderBatchAction(formData),
    undefined,
  );
  const [batchState, batchAction, batchPending] = useActionState(
    async (
      _prev: Awaited<ReturnType<typeof validateBatchAction>> | undefined,
      formData: FormData,
    ) => validateBatchAction(formData),
    undefined,
  );
  const [repairPlan, repairAction, repairPending] = useActionState(
    async (
      _previous: Awaited<ReturnType<typeof previewBatchRepairAction>> | undefined,
      fd: FormData,
    ) => previewBatchRepairAction(fd),
    undefined,
  );
  const [pending] = useTransition();

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Article"
          value={selectedId ?? ''}
          onChange={(e) => router.push(`/admin/studio?articleId=${e.target.value}`)}
          className="max-w-xs rounded-lg border border-line-soft bg-surface px-3 py-2 text-sm"
        >
          {articles.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title} ({a.status})
            </option>
          ))}
        </select>
        {selectedId ? (
          <>
            {v4?.enabled ? (
              <form action={artifactAction}>
                <input type="hidden" name="articleId" value={selectedId} />
                <button
                  type="submit"
                  disabled={artifactPending || activeJobs}
                  className="admin-btn-primary admin-btn-sm"
                >
                  {artifactPending ? 'Queuing…' : 'Find useful pins'}
                </button>
              </form>
            ) : null}
            <details className="text-xs text-fg-muted">
              <summary className="cursor-pointer">Historical batch tools</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                <form action={conceptAction}>
                  <input type="hidden" name="articleId" value={selectedId} />
                  <input type="hidden" name="count" value="6" />
                  <button
                    type="submit"
                    disabled={conceptPending || (v4?.enabled && activeJobs)}
                    className="admin-btn-secondary admin-btn-sm"
                  >
                    {conceptPending
                      ? 'Queuing…'
                      : v4?.enabled
                        ? 'Generate 6 (legacy batch)'
                        : hasActiveBatch
                          ? 'Generate alternatives'
                          : 'Generate new batch'}
                  </button>
                </form>
                <form action={renderAction}>
                  <input type="hidden" name="articleId" value={selectedId} />
                  <button type="submit" disabled={renderPending} className="admin-btn-secondary">
                    {renderPending ? 'Queuing…' : 'Render all (queue)'}
                  </button>
                </form>
                <form action={repairAction}>
                  <input type="hidden" name="articleId" value={selectedId} />
                  <button type="submit" disabled={repairPending} className="admin-input">
                    {repairPending ? 'Planning…' : 'Preview batch repair'}
                  </button>
                </form>
                <form action={batchAction}>
                  <input type="hidden" name="articleId" value={selectedId} />
                  <button type="submit" disabled={batchPending} className="admin-btn-secondary">
                    {batchPending ? 'Validating…' : 'Validate batch QA'}
                  </button>
                </form>
              </div>
            </details>
          </>
        ) : null}
      </div>
      {v4?.enabled ? (
        <details className="max-w-xl text-right text-xs text-fg-muted">
          <summary className="cursor-pointer">
            Technical details — legacy generation and photo budget
          </summary>
          <p>
            {v4.director
              ? 'Creative Director with automatic fallback'
              : 'Built-in direction planning (no AI)'}{' '}
            · {v4.certifiedRecipes} reviewed layouts ·{' '}
            {mediaMode === 'CODE only' ? 'CODE only · no Runway purchases' : mediaMode} ·{' '}
            {v4.critic ? 'Visual Critic enabled' : 'Human visual review'}. Nothing is published
            automatically.
          </p>
        </details>
      ) : null}
      {v4?.enabled ? (
        <p className="max-w-xl text-right text-xs text-fg-muted">
          New Pinterest articles prepare creative options automatically. Find useful pins evaluates
          another portfolio of primary and useful secondary options. Quality comes before count. No
          photo purchases or paid provider calls.
        </p>
      ) : null}
      {artifactState?.message ? (
        <p className="text-xs font-medium text-brand-strong">{artifactState.message}</p>
      ) : null}
      {artifactState?.error ? (
        <p className="text-xs font-medium text-danger-warm">{artifactState.error}</p>
      ) : null}
      {repairPlan ? (
        <section
          aria-label="Batch repair preview"
          className="max-w-xl rounded-lg border border-line-soft bg-surface p-3 text-sm"
        >
          <h3 className="font-semibold">Read-only repair preview — Batch {repairPlan.batchSeq}</h3>
          <p>
            {repairPlan.satisfied
              ? `${repairPlan.repairs.length} proposed replacements`
              : 'No satisfactory repair plan found — review the deficits below.'}
          </p>
          <ul>
            {Object.entries(repairPlan.deficits).map(([reason, excess]) => (
              <li key={reason}>
                {reason}: +{excess}
              </li>
            ))}
          </ul>
          <ul>
            {repairPlan.repairs.map((r) => (
              <li key={r.creativeId}>
                REPLACE {r.creativeId}: {r.selectedHook} / {r.selectedArchetype}.{' '}
                {r.reasons.join('; ')}
              </li>
            ))}
          </ul>
          <p>KEEP: {repairPlan.keep.join(', ')}</p>
          <p>{repairPlan.limitations.join(' ')}</p>
          <p>No repair executed. Human review and approval remain required.</p>
        </section>
      ) : null}
      {conceptState?.message ? (
        <p className="text-xs font-medium text-brand-strong">{conceptState.message}</p>
      ) : null}
      {conceptState?.error ? (
        <p className="text-xs font-medium text-danger-warm">{conceptState.error}</p>
      ) : null}
      {renderState?.message ? (
        <p className="text-xs font-medium text-brand-strong">{renderState.message}</p>
      ) : null}
      {batchState?.batch ? (
        <section
          aria-label="Batch QA result"
          className="max-w-xl rounded-lg border border-line-soft bg-surface p-3 text-sm"
        >
          <h3 className="font-semibold">
            Current batch QA: {batchState.batch.passed ? 'PASS' : 'FAIL'}
          </h3>
          <p>
            Batch {batchState.batch.batchSeq}: {batchState.batch.checked} creatives /{' '}
            {batchState.batch.archetypes} composition types
          </p>
          <ul className="list-inside list-disc">
            {batchState.batch.violations.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
          <h3 className="mt-2 font-semibold">Historical novelty — advisory</h3>
          <p>
            {batchState.batch.historicalPairs.length} historical similarity warnings; these do not
            affect current batch QA.
          </p>
          <ul>
            {batchState.batch.novelty.map((n) => (
              <li key={n.archetype}>
                {n.archetype}: {n.historicalUses} recent historical uses — {n.note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {batchState?.message ? (
        <p className="text-xs font-medium text-brand-strong">{batchState.message}</p>
      ) : null}
      {batchState?.error ? (
        <p className="text-xs font-medium text-danger-warm">{batchState.error}</p>
      ) : null}
      {pending ? <p className="text-xs text-fg-muted">working…</p> : null}
    </div>
  );
}

export function CreativeRowActions({ creativeId, status }: { creativeId: string; status: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: (fd: FormData) => Promise<unknown>) => {
    const fd = new FormData();
    fd.set('creativeId', creativeId);
    start(async () => {
      await fn(fd);
      router.refresh();
    });
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {status === 'CONCEPT' ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(approveCreativeAction)}
          className="admin-btn-quiet admin-btn-sm"
        >
          Approve
        </button>
      ) : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(enqueueRenderAction)}
        className="admin-btn-primary admin-btn-sm"
      >
        Render
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(createPinFromCreativeAction)}
        className="rounded border border-line-soft px-2 py-0.5 text-xs font-semibold text-fg-muted hover:border-brand hover:text-brand disabled:opacity-50"
      >
        To pin
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(archiveCreativeAction)}
        className="rounded px-2 py-0.5 text-xs text-fg-muted hover:text-danger-warm disabled:opacity-50"
      >
        Archive
      </button>
    </div>
  );
}
