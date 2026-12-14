import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'bt_admin_session';

/**
 * Cheap edge gate: unauthenticated /admin requests redirect to login.
 * The real session check happens in the admin layout (DB-backed).
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
    const hasSession = request.cookies.has(SESSION_COOKIE);
    if (!hasSession) {
      const url = request.nextUrl.clone();
      url.pathname = '/admin/login';
      url.searchParams.set('next', pathname);
      return NextResponse.redirect(url);
    }
  }
  // Internal endpoints require a bearer token (n8n, cron).
  if (pathname.startsWith('/api/internal')) {
    const expected = process.env['INTERNAL_API_TOKEN'];
    if (!expected || request.headers.get('authorization') !== `Bearer ${expected}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }
  // First-party attribution cookie (business loop Part 3): Pinterest-tagged
  // landings get a random anonymous uuid so landing/engagement events join
  // without any PII. Only attributed visitors; 180d retention.
  if (pathname.startsWith('/article') && !request.cookies.has('bt_anon')) {
    const attributed =
      request.nextUrl.searchParams.get('utm_source')?.toLowerCase() === 'pinterest';
    if (attributed) {
      const anonId = crypto.randomUUID();
      request.cookies.set('bt_anon', anonId);
      const response = NextResponse.next({ request });
      response.cookies.set('bt_anon', anonId, {
        httpOnly: false, // read by the first-party engagement beacon
        sameSite: 'lax',
        secure: true,
        path: '/',
        maxAge: 180 * 86_400,
      });
      return response;
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/api/internal/:path*', '/article/:path*'],
};
