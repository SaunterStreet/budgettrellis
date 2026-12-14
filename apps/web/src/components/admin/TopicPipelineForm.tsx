'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export interface PipelineTopic {
  id: string;
  title: string;
  priority: number;
  status: string;
}

/**
 * Batch article generation: select topics → enqueue GENERATE_ARTICLE jobs for
 * all of them in one action. The worker processes them sequentially through
 * the normal pipeline (brief → article → QA).
 */
export function TopicPipelineForm({ topics }: { topics: PipelineTopic[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const generate = async () => {
    if (selected.size === 0) return;
    setMessage('Queuing…');
    const { batchGenerateAction } = await import('@/app/actions/pipeline');
    const result = await batchGenerateAction([...selected]);
    const queued = result.queued;
    setSelected(new Set());
    setMessage(
      `✓ ${queued} article(s) queued for generation. The worker will process them in order.`,
    );
    startTransition(() => router.refresh());
  };

  if (topics.length === 0) return null;

  return (
    <div className="rounded-lg border border-line-soft bg-surface p-4">
      <p className="text-sm font-bold text-fg">Batch article generation</p>
      <p className="mt-1 text-xs text-fg-muted">
        Select topics to generate articles for. Each goes through the full pipeline: brief → article
        → QA. Review in Articles when done.
      </p>
      <div className="mt-3 max-h-56 space-y-1 overflow-y-auto">
        {topics.map((t) => (
          <label
            key={t.id}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-alt/50"
          >
            <input
              type="checkbox"
              checked={selected.has(t.id)}
              onChange={() => toggle(t.id)}
              className="h-4 w-4 accent-[var(--bt-brand)]"
            />
            <span className="text-xs font-bold text-fg-muted">P{t.priority}</span>
            <span className="flex-1 truncate text-fg">{t.title}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={generate}
          disabled={pending || selected.size === 0}
          className="admin-btn-primary text-sm"
        >
          Generate {selected.size > 0 ? `${selected.size} ` : ''}article
          {selected.size === 1 ? '' : 's'}
        </button>
        {selected.size > 0 ? (
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="admin-btn-quiet text-xs"
          >
            Clear
          </button>
        ) : null}
      </div>
      {message ? <p className="mt-2 text-xs font-medium text-brand-strong">{message}</p> : null}
    </div>
  );
}
