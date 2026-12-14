import { project as site } from '@budgettrellis/config';
import { recordAttributionEvent } from '@budgettrellis/services';
import { getDb } from '@budgettrellis/database';

export const dynamic = 'force-dynamic';

/** The anon id is the httpOnly bt_anon cookie — set by middleware, never
 * readable from JavaScript. Body identifiers are never accepted. */
const ANON_RE = /^[a-zA-Z0-9_-]{8,64}$/;

async function smallBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0,
    text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function anonIdFromCookie(cookieHeader: string | null): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === 'bt_anon') {
      const value = part.slice(eq + 1).trim();
      return ANON_RE.test(value) ? value : '';
    }
  }
  return '';
}

/**
 * First-party attribution beacon endpoint (business loop Part 3).
 *
 * Accepts the tiny client beacon (engaged-time bucket, scroll depth) for
 * Pinterest-attributed sessions. Anonymous by design: the only identifier is
 * the first-party random cookie id (read server-side from the httpOnly
 * cookie; JavaScript never sees it). Idempotent per (anonId, event, path,
 * day); validated strictly; failures always answer 2xx so a flaky analytics
 * beacon never pollutes the visitor console.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const origin = request.headers.get('origin');
    const allowedOrigin = `https://${site.domain}`;
    if (
      origin !== allowedOrigin &&
      !(process.env['NODE_ENV'] !== 'production' && origin === new URL(request.url).origin)
    )
      return new Response(null, { status: 204 });
    if (Number(request.headers.get('content-length') ?? 0) > 4096)
      return new Response(null, { status: 204 });
    const text = await smallBody(request);
    if (text === null) return new Response(null, { status: 204 });
    const body = JSON.parse(text) as {
      anonId?: unknown;
      event?: unknown;
      path?: unknown;
      articleId?: unknown;
      secondsBucket?: unknown;
      attribution?: { source?: unknown; medium?: unknown; campaign?: unknown; content?: unknown };
    };
    const event = typeof body.event === 'string' ? body.event.toUpperCase() : '';
    const path = typeof body.path === 'string' ? body.path : '';
    if (
      event !== 'ENGAGED' &&
      event !== 'SCROLL_75' &&
      event !== 'ARTICLE_VIEW' &&
      event !== 'LANDING'
    ) {
      return new Response(null, { status: 204 });
    }
    const anonId = anonIdFromCookie(request.headers.get('cookie'));
    if (!anonId || body.attribution?.source !== 'pinterest')
      return new Response(null, { status: 204 });
    if (!/^\/article\/[a-z0-9-]+$/.test(path)) return new Response(null, { status: 204 });
    const db = getDb();
    const project = await db.project.findFirst({ where: { key: site.key }, select: { id: true } });
    if (!project) return new Response(null, { status: 204 });
    const article = await db.article.findUnique({
      where: { projectId_slug: { projectId: project.id, slug: path.slice('/article/'.length) } },
      select: { id: true, status: true },
    });
    if (
      !article ||
      article.status !== 'PUBLISHED' ||
      (body.articleId && body.articleId !== article.id)
    )
      return new Response(null, { status: 204 });
    const publicId =
      typeof body.attribution?.content === 'string' &&
      /^[a-zA-Z0-9]{6,20}$/.test(body.attribution.content)
        ? body.attribution.content
        : undefined;
    if (body.attribution?.content != null && !publicId) return new Response(null, { status: 204 });
    if (publicId) {
      const creative = await db.creative.findUnique({
        where: { publicId },
        select: { articleId: true },
      });
      if (!creative || creative.articleId !== article.id)
        return new Response(null, { status: 204 });
    }
    const clean = (v: unknown, max: number) =>
      typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined;
    if (
      event === 'ENGAGED' &&
      (typeof body.secondsBucket !== 'number' || ![10, 30, 60].includes(body.secondsBucket))
    )
      return new Response(null, { status: 204 });
    const result = await recordAttributionEvent({
      projectId: project.id,
      anonId,
      event,
      landingPath: path.startsWith('/') ? path : `/${path}`.replace(/^\/+/, '/'),
      articleId: article.id,
      attribution: {
        source: 'pinterest',
        medium: clean(body.attribution?.medium, 40) ?? 'organic',
        // utm_content carries the creative PUBLIC id — the attribution join key.
        content: publicId,
        campaign: clean(body.attribution?.campaign, 60),
      },
      userAgent: request.headers.get('user-agent'),
      referrer: request.headers.get('referer'),
      secondsBucket:
        event === 'ENGAGED' && [10, 30, 60].includes(Number(body.secondsBucket))
          ? Number(body.secondsBucket)
          : undefined,
    });
    void result;
    return Response.json({ ok: true }, { status: 202 });
  } catch {
    return new Response(null, { status: 204 });
  }
}
