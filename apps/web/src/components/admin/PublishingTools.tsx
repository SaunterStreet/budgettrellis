'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  prepareScheduleAction,
  generateConceptsAction,
  renderConceptCreativesAction,
} from '@/app/actions/publishing';

export function PrepareScheduleButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="relative">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await prepareScheduleAction();
            setMsg(`assigned ${res.assigned} pin(s)`);
            router.refresh();
          })
        }
        className="admin-btn-primary admin-btn-sm"
      >
        {pending ? 'preparing…' : 'Prepare 7-day schedule'}
      </button>
      {msg ? <span className="ml-2 text-xs text-fg-muted">{msg}</span> : null}
    </span>
  );
}

export function PackButton({ range, label }: { range: 'today' | '3d' | '7d'; label: string }) {
  return (
    <a
      href={`/api/admin/publishing-pack?range=${range}`}
      className="rounded border border-brand px-3 py-1.5 text-xs font-semibold text-brand-strong hover:bg-brand/10"
      download
    >
      {label} (ZIP)
    </a>
  );
}

export function ConceptTools({
  articleId,
  articleTitle,
}: {
  articleId: string;
  articleTitle: string;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line/60 p-2">
      <span className="text-sm font-medium">{articleTitle}</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const fd = new FormData();
            fd.set('articleId', articleId);
            fd.set('count', '6');
            const res = await generateConceptsAction(fd);
            setMsg(res.error ? res.error : `${res.created} distinct concept(s) generated`);
            router.refresh();
          })
        }
        className="admin-btn-primary admin-btn-sm"
      >
        Generate marketing concepts
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const fd = new FormData();
            fd.set('articleId', articleId);
            const res = await renderConceptCreativesAction(fd);
            setMsg(res.error ? res.error : `${res.queued} render job(s) queued`);
            router.refresh();
          })
        }
        className="rounded border border-brand px-2.5 py-1 text-xs font-semibold text-brand-strong hover:bg-brand/10 disabled:opacity-50"
        title="Renders finals for APPROVED concepts (code-rendered by default; AI-assisted per budget policy)"
      >
        Render approved concepts
      </button>
      {msg ? <span className="text-xs text-fg-muted">{msg}</span> : null}
    </div>
  );
}
