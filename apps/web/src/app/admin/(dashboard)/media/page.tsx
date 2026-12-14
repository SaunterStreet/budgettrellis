import { getDb } from '@budgettrellis/database';
import { AdminCard, EmptyRow } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

export default async function MediaPage() {
  const db = getDb();
  const [assets, count] = await Promise.all([
    db.mediaAsset.findMany({ orderBy: { createdAt: 'desc' }, take: 60 }),
    db.mediaAsset.count(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <div className="admin-pagehead">
          <div>
            <h1>Media library</h1>
            <p>Rendered images and creative assets, ready to publish.</p>
          </div>
        </div>
        <p className="text-sm text-fg-muted">
          {count} asset(s) in storage. Rendered pins and AI-generated media are stored with full
          provider/model/prompt provenance.
        </p>
      </div>
      <AdminCard>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Preview</th>
              <th>Kind</th>
              <th>Provider / model</th>
              <th>Dimensions</th>
              <th className="text-right">Size</th>
              <th className="py-2 text-right">Created</th>
            </tr>
          </thead>
          <tbody>
            {assets.length === 0 ? (
              <EmptyRow colSpan={6}>
                No media yet — render a creative to populate the library.
              </EmptyRow>
            ) : (
              assets.map((a) => (
                <tr key={a.id} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3">
                    {a.mimeType === 'image/png' ? (
                      <img
                        src={a.url}
                        alt={a.altText || 'media asset'}
                        className="h-16 w-auto rounded border border-line-soft"
                        loading="lazy"
                      />
                    ) : (
                      <span className="text-xs text-fg-muted">{a.mimeType}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 font-medium text-fg">{a.kind}</td>
                  <td className="py-2 pr-3 text-fg-muted">
                    {a.provider} / {a.model}
                  </td>
                  <td className="py-2 pr-3 text-fg-muted">
                    {a.width ?? '?'}×{a.height ?? '?'}
                  </td>
                  <td className="py-2 pr-3 text-right text-fg-muted">
                    {(a.bytes / 1024).toFixed(0)} KB
                  </td>
                  <td className="py-2 text-right text-xs text-fg-muted">
                    {new Date(a.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </AdminCard>
    </div>
  );
}
