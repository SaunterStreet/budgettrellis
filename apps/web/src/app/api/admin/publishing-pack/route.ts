import { buildPublishingPack } from '@budgettrellis/services';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Publishing Pack ZIP (images + CSV + offline HTML + manifest).
 * Admin-authenticated; ZIP entries are name-sanitized server-side
 * (buildZip rejects traversal by construction).
 */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role === 'VIEWER') return new Response('unauthorized', { status: 401 });
  const url = new URL(request.url);
  const range = url.searchParams.get('range') ?? 'today';
  const days = range === '7d' ? 7 : range === '3d' ? 3 : 1;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + days * 86_400_000);
  const { zip, count } = await buildPublishingPack({
    from,
    to,
    label: `${range} (${from.toISOString().slice(0, 10)})`,
  });
  if (count === 0) return new Response('No READY/SCHEDULED pins in range', { status: 404 });
  return new Response(new Uint8Array(zip), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="publishing-pack-${from.toISOString().slice(0, 10)}-${range}.zip"`,
      'cache-control': 'no-store',
    },
  });
}
