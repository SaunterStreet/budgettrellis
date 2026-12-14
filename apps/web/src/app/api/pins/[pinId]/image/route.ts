import { getDb } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Download the rendered PNG behind a pin (admin only). */
export async function GET(_request: Request, { params }: { params: Promise<{ pinId: string }> }) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 });

  const { pinId } = await params;
  const pin = await getDb().pin.findUnique({
    where: { id: pinId },
    include: { creative: { include: { mediaAsset: true } } },
  });
  if (!pin) return Response.json({ error: 'not found' }, { status: 404 });
  const asset = pin.creative.mediaAsset;
  if (!asset) {
    return Response.json({ error: 'creative not rendered yet' }, { status: 409 });
  }
  try {
    const bytes = await getStorage().get(asset.storageKey);
    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': 'image/png',
        'content-disposition': `attachment; filename="pin-${pin.id}.png"`,
        'cache-control': 'private, max-age=60',
      },
    });
  } catch {
    return Response.json({ error: 'rendered file missing from storage' }, { status: 410 });
  }
}
