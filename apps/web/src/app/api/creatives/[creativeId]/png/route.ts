import { getDb } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Download the rendered PNG for a creative (admin only).
 * PNGs are produced by the worker's Playwright renderer; if a creative has
 * not been rendered yet, the response says exactly that.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ creativeId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });

  const { creativeId } = await params;
  const creative = await getDb().creative.findUnique({
    where: { id: creativeId },
    include: { mediaAsset: true },
  });
  if (!creative) return Response.json({ error: 'not found' }, { status: 404 });
  if (!creative.mediaAsset) {
    return Response.json(
      { error: 'creative not rendered yet — queue a render from Creative Studio' },
      { status: 409 },
    );
  }
  try {
    const bytes = await getStorage().get(creative.mediaAsset.storageKey);
    // `?download=1` forces the file download; default is inline so the
    // Studio review cards can use the PNG directly as an <img> source
    // (Phase 21: no multi-MB base64 previews embedded in page HTML).
    const download = new URL(request.url).searchParams.get('download') === '1';
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': 'image/png',
        'content-disposition': download
          ? `attachment; filename="pin-${creative.id}.png"`
          : `inline; filename="pin-${creative.id}.png"`,
        'cache-control': 'private, max-age=60',
      },
    });
  } catch {
    return Response.json({ error: 'rendered file missing from storage' }, { status: 410 });
  }
}
