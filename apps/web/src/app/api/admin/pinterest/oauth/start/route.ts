import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { pinterestOAuthStart, signOAuthState } from '@budgettrellis/services';

export const dynamic = 'force-dynamic';

/**
 * Start the official Pinterest OAuth flow (admin only).
 * Single-use signed state cookie; minimum scopes; redirect to Pinterest.
 */
export async function GET(request: Request): Promise<Response> {
  const user = await getSessionUser();
  if (user?.role !== 'ADMIN') return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const origin = new URL(request.url).origin;
  const redirectUri =
    process.env['PINTEREST_OAUTH_REDIRECT_URI'] ?? `${origin}/api/admin/pinterest/oauth/callback`;

  let start: ReturnType<typeof pinterestOAuthStart>;
  try {
    start = pinterestOAuthStart(redirectUri);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'OAuth not configured' },
      { status: 400 },
    );
  }

  const response = NextResponse.redirect(start.redirectUrl);
  // Single-use state: signed with the app secret, 10 minutes, httpOnly.
  response.cookies.set('pinterest_oauth_state', signOAuthState(start.state), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 600,
    path: '/',
  });
  return response;
}
