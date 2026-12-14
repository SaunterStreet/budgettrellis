import { getDb } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import { getSessionUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const storageKey = key.join('/');
  if (key.some((part) => !part || part === '..' || part === '.' || part.includes('\\')))
    return new Response(null, { status: 400 });
  const user = await getSessionUser();
  const asset = await getDb().mediaAsset.findFirst({ where: { storageKey } });
  if (!asset) return new Response(null, { status: 404 });
  if (user?.role !== 'ADMIN') {
    const published = await getDb().creative.findFirst({
      where: { mediaAssetId: asset.id, status: 'APPROVED', article: { status: 'PUBLISHED' } },
      select: { id: true },
    });
    if (!published) return new Response(null, { status: 404 });
  }
  try {
    const bytes = await getStorage().get(storageKey);
    const type = ['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType)
      ? asset.mimeType
      : 'application/octet-stream';
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': type,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-store',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
