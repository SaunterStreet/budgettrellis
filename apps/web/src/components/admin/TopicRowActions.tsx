'use client';

import { useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  enqueueArticleAction,
  generateBriefAction,
  rejectTopicAction,
  updateTopicPriorityAction,
} from '@/app/actions/topics';

export function TopicRowActions({
  topicId,
  priority,
  status,
  hasBrief,
  hasArticle,
  activeJobStatus,
  hasFailedJob,
}: {
  topicId: string;
  priority: number;
  status: string;
  hasBrief: boolean;
  hasArticle: boolean;
  activeJobStatus: string | null;
  hasFailedJob: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    if (!activeJobStatus) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [activeJobStatus, router]);
  const run = (fn: (fd: FormData) => Promise<unknown>) => {
    const fd = new FormData();
    fd.set('topicId', topicId);
    start(async () => {
      await fn(fd);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        aria-label="Priority"
        defaultValue={String(priority)}
        disabled={pending}
        onChange={(e) => {
          const fd = new FormData();
          fd.set('id', topicId);
          fd.set('priority', e.target.value);
          start(async () => {
            await updateTopicPriorityAction(fd);
            router.refresh();
          });
        }}
        className="rounded border border-line-soft bg-surface px-1.5 py-0.5 text-xs"
      >
        {[1, 2, 3, 4, 5].map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
      {!hasBrief ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(generateBriefAction)}
          className="rounded border border-line-soft px-2 py-0.5 text-xs font-semibold text-fg-muted hover:border-brand hover:text-brand disabled:opacity-50"
        >
          Brief
        </button>
      ) : null}
      {!hasArticle && status !== 'REJECTED' ? (
        activeJobStatus ? (
          <span className="inline-flex items-center gap-1 rounded bg-brand/15 px-2 py-0.5 text-xs font-semibold text-brand-strong">
            <span
              className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-brand-strong"
              aria-hidden="true"
            />
            {activeJobStatus === 'RUNNING' ? 'Generating…' : 'Queued…'}
          </span>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(enqueueArticleAction)}
            title={
              hasFailedJob
                ? 'A previous attempt failed — this starts a single new attempt'
                : 'Generate draft article via the job queue'
            }
            className="admin-btn-primary admin-btn-sm"
          >
            {hasFailedJob ? 'Retry generate' : 'Generate'}
          </button>
        )
      ) : null}
      {status !== 'REJECTED' && !hasArticle ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const fd = new FormData();
            fd.set('id', topicId);
            start(async () => {
              await rejectTopicAction(fd);
              router.refresh();
            });
          }}
          className="rounded px-2 py-0.5 text-xs text-fg-muted hover:text-danger-warm disabled:opacity-50"
        >
          Reject
        </button>
      ) : null}
    </div>
  );
}
