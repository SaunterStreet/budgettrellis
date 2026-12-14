import Link from 'next/link';
import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge, EmptyRow } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const db = getDb();
  const articles = await db.article.findMany({
    where: status ? { status: status as never } : undefined,
    orderBy: { updatedAt: 'desc' },
    include: {
      category: { select: { name: true } },
      sources: { select: { claimType: true, status: true } },
    },
    take: 100,
  });
  const counts = await db.article.groupBy({ by: ['status'], _count: true });

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Articles</h1>
          <p>
            Every generated guide, from first draft to published. Filter by status to find what
            needs you.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link
          href="/admin/articles"
          className={`rounded-full border px-3 py-1 font-medium transition-colors ${!status ? 'border-brand-strong bg-brand-strong text-page' : 'border-line-soft bg-surface text-fg-muted hover:border-brand hover:text-brand'}`}
        >
          All
        </Link>
        {counts.map((c) => (
          <Link
            key={c.status}
            href={`/admin/articles?status=${c.status}`}
            className={`rounded-full border px-3 py-1 font-medium transition-colors ${status === c.status ? 'border-brand-strong bg-brand-strong text-page' : 'border-line-soft bg-surface text-fg-muted hover:border-brand hover:text-brand'}`}
          >
            {c.status} ({c._count})
          </Link>
        ))}
      </div>
      <AdminCard pad={false}>
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Status</th>
                <th className="num">QA</th>
                <th>Sources</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {articles.length === 0 ? (
                <EmptyRow colSpan={5}>No articles in this view.</EmptyRow>
              ) : (
                articles.map((a) => {
                  const unverified = a.sources.filter(
                    (s) => s.claimType === 'SOURCE_REQUIRED_FACT' && s.status !== 'VERIFIED',
                  ).length;
                  return (
                    <tr key={a.id}>
                      <td className="max-w-[420px]">
                        <Link
                          href={`/admin/articles/${a.id}`}
                          className="font-medium text-fg hover:text-brand"
                        >
                          {a.title}
                        </Link>
                        <p className="truncate text-xs text-fg-muted">
                          /{a.slug} · {a.category?.name ?? 'uncategorized'}
                        </p>
                      </td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="num font-semibold">{a.qaScore ?? '—'}</td>
                      <td>
                        {unverified > 0 ? (
                          <span className="font-medium text-warn">{unverified} to verify</span>
                        ) : (
                          <span className="text-fg-muted">ok</span>
                        )}
                      </td>
                      <td className="text-xs text-fg-muted">
                        {new Date(a.updatedAt).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>
    </div>
  );
}
