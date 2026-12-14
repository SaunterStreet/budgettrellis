'use client';

import { useActionState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { approveArticleAction, archiveArticleAction, rerunQaAction } from '@/app/actions/articles';

export function ArticleActions({
  articleId,
  status,
  editable = true,
}: {
  articleId: string;
  status: string;
  editable?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, action] = useActionState(
    async (_prev: { error?: string } | undefined, formData: FormData) =>
      approveArticleAction(formData),
    undefined,
  );

  const withId = (extra: Record<string, string> = {}): FormData => {
    const fd = new FormData();
    fd.set('articleId', articleId);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await rerunQaAction(withId());
              router.refresh();
            })
          }
          className="admin-btn-secondary admin-btn-sm"
        >
          Re-run QA
        </button>
        {status !== 'PUBLISHED' && editable ? (
          <Link
            href={`/admin/articles/${articleId}/edit`}
            className="admin-btn-secondary admin-btn-sm"
          >
            Edit article
          </Link>
        ) : null}
        {status !== 'PUBLISHED' ? (
          <form action={action}>
            <input type="hidden" name="articleId" value={articleId} />
            <button
              type="submit"
              name="publish"
              value={status === 'READY' ? '1' : '0'}
              disabled={pending}
              className="admin-btn-primary admin-btn-sm"
            >
              {status === 'READY' ? 'Approve & publish' : 'Approve (QA gate)'}
            </button>
          </form>
        ) : null}
        {status !== 'ARCHIVED' ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm('Archive this article? It will disappear from the public site.'))
                return;
              start(async () => {
                await archiveArticleAction(withId());
                router.refresh();
              });
            }}
            className="admin-btn-danger admin-btn-sm"
          >
            Archive
          </button>
        ) : null}
      </div>
      {result?.error ? (
        <p
          role="alert"
          className="max-w-sm rounded-lg bg-warning/15 px-3 py-1.5 text-xs font-medium text-warn"
        >
          {result.error}
        </p>
      ) : null}
    </div>
  );
}
