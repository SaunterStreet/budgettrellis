import { NextResponse, type NextRequest } from 'next/server';

/**
 * Anonymous first-party attribution cookie (business loop Part 3).
 *
 * Sets `bt_anon` (random uuid, 180 days, httpOnly, SameSite=Lax, Secure) for
 * PUBLIC page requests only — never for /admin, /api, or static assets. The
 * cookie is also injected into the REQUEST cookies so the very first article
 * view (the Pinterest landing) is already attributable in the same response.
 * The id is random and carries no identity data; see docs/BUSINESS_LOOP.md.
 */

const ATTRIBUTION_COOKIE = 'bt_anon';
const RETENTION_SECONDS = 180 * 24 * 3600;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function middleware(request: NextRequest): NextResponse {
  const existing = request.cookies.get(ATTRIBUTION_COOKIE)?.value;
  if (existing && UUID_RE.test(existing)) return NextResponse.next();

  const path = request.nextUrl.pathname;
  const isPublicPage =
    !path.startsWith('/admin') &&
    !path.startsWith('/api') &&
    !path.startsWith('/media') &&
    !path.startsWith('/_next') &&
    path !== '/robots.txt' &&
    path !== '/sitemap.xml' &&
    path !== '/rss.xml' &&
    path !== '/favicon.ico';
  if (!isPublicPage) return NextResponse.next();

  const anonId =
    existing && existing.length >= 8 && existing.length <= 64 ? existing : crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  const cookieHeader = request.headers.get('cookie');
  requestHeaders.set(
    'cookie',
    cookieHeader
      ? `${cookieHeader}; ${ATTRIBUTION_COOKIE}=${anonId}`
      : `${ATTRIBUTION_COOKIE}=${anonId}`,
  );
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.cookies.set(ATTRIBUTION_COOKIE, anonId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: RETENTION_SECONDS,
    path: '/',
  });
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
