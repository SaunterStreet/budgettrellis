import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { pinterestOAuthCallback, verifyOAuthState } from '@budgettrellis/services';
import { siteUrl } from '@budgettrellis/config';

export const dynamic = 'force-dynamic';

/**
 * OAuth callback (admin session required): verify single-use signed state,
 * exchange the code, persist encrypted tokens + account identity, then land
 * the operator back on Settings with an explicit result message.
 *
 * Redirects always target the CANONICAL public site URL. Deriving them from
 * request.url behind the container/proxy chain produced 0.0.0.0:3000 hosts
 * (production incident: browser landed on https://0.0.0.0:3000/admin/settings).
 */
function settingsUrl(query: string): URL {
  return new URL(`/admin/settings?${query}`, siteUrl());
}

export async function GET(request: Request): Promise<Response> {
  const user = await getSessionUser();
  if (user?.role !== 'ADMIN') return NextResponse.redirect(settingsUrl('pinterest=unauthorized'));

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = request.headers
    .get('cookie')
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('pinterest_oauth_state='))
    ?.slice('pinterest_oauth_state='.length);

  if (!verifyOAuthState(cookieState ? decodeURIComponent(cookieState) : undefined, state)) {
    return NextResponse.redirect(settingsUrl('pinterest=state_failed'));
  }
  if (!code) {
    return NextResponse.redirect(settingsUrl('pinterest=no_code'));
  }

  try {
    const identity = await pinterestOAuthCallback(code);
    const who = identity.username
      ? `@${identity.username}`
      : (identity.displayName ?? 'connected account');
    const response = NextResponse.redirect(
      settingsUrl(`pinterest=connected&as=${encodeURIComponent(who)}`),
    );
    response.cookies.delete('pinterest_oauth_state');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'token exchange failed';
    return NextResponse.redirect(
      settingsUrl(`pinterest=error&reason=${encodeURIComponent(message.slice(0, 180))}`),
    );
  }
}
