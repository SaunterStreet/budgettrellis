'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rejectSourceAction, verifySourceAction } from '@/app/actions/articles';
import type { ArticleSource } from '@budgettrellis/database';

const TYPE_LABELS: Record<string, string> = {
  CALCULATED_FACT: 'calculated',
  SOURCE_REQUIRED_FACT: 'source required',
  EDITORIAL_ADVICE: 'editorial',
  EXAMPLE: 'example',
};

export function SourceVerifyRow({ source }: { source: ArticleSource }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const needsSource = source.claimType === 'SOURCE_REQUIRED_FACT' && source.status !== 'VERIFIED';

  return (
    <>
      <tr className="border-b border-line/60 align-top">
        <td className="py-2 pr-2">
          <span
            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
              source.claimType === 'SOURCE_REQUIRED_FACT'
                ? 'bg-warning/15 text-warn'
                : 'bg-surface-alt text-fg-muted'
            }`}
          >
            {TYPE_LABELS[source.claimType] ?? source.claimType}
          </span>
        </td>
        <td className="py-2 pr-2 text-sm text-fg">{source.claim}</td>
        <td className="py-2 text-right text-xs">
          {source.status === 'VERIFIED' ? (
            <span className="font-semibold text-brand-strong">verified</span>
          ) : source.status === 'REJECTED' ? (
            <span className="text-danger-warm">rejected</span>
          ) : (
            <span className="text-warn">unverified</span>
          )}
        </td>
      </tr>
      {needsSource ? (
        <tr className="border-b border-line/60 bg-surface-alt/70">
          <td colSpan={3} className="px-2 pb-3">
            <form
              className="flex flex-wrap items-center gap-2"
              action={(formData) =>
                start(async () => {
                  await verifySourceAction(formData);
                  router.refresh();
                })
              }
            >
              <input type="hidden" name="sourceId" value={source.id} />
              <input
                type="url"
                name="url"
                required
                placeholder="https://source.example/fact-check"
                className="min-w-[240px] flex-1 rounded border border-line-soft px-2 py-1 text-xs focus:border-brand focus:outline-none"
              />
              <button type="submit" disabled={pending} className="admin-btn-primary admin-btn-sm">
                Verify with URL
              </button>
              <button
                type="button"
                disabled={pending}
                title="Marks the claim rejected. It STAYS a QA blocker until its wording is edited out of the article (or verified with a real source) — this is not a QA bypass."
                onClick={() => {
                  const fd = new FormData();
                  fd.set('sourceId', source.id);
                  start(async () => {
                    await rejectSourceAction(fd);
                    router.refresh();
                  });
                }}
                className="rounded px-2 py-1 text-xs text-fg-muted hover:text-danger-warm"
              >
                Drop claim
              </button>
            </form>
          </td>
        </tr>
      ) : null}
    </>
  );
}
