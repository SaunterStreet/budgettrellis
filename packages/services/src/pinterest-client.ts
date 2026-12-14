/**
 * Official Pinterest API v5 client (business loop: PINTEREST OFFICIAL
 * INTEGRATION). Official REST contracts only — no scraping, no browser
 * automation, no unofficial mechanisms.
 *
 * Responsibilities:
 *  - OAuth 2.0 authorization-code flow with state verification, minimum
 *    scopes, encrypted token storage (AES-256-GCM via AiProviderConfig),
 *    refresh-token rotation, reconnect state.
 *  - Explicit account identity (who is connected).
 *  - Retry-After handling on 429 and bounded retries on transient 5xx.
 *  - Pin creation, pin fetch, and "list recent pins" used ONLY for
 *    uncertain-submission reconciliation (match by link URL).
 *  - Board listing for board-id sync.
 */
import { createHash, randomBytes } from 'node:crypto';
import { getDb } from '@budgettrellis/database';

const API = 'https://api.pinterest.com';
const AUTH_BASE = 'https://www.pinterest.com';

/** Minimum scopes for the business loop: read pins/analytics, create pins, read boards + account. */
export const PINTEREST_SCOPES = [
  'pins:read',
  'pins:write',
  'boards:read',
  'user_accounts:read',
] as const;

export class PinterestApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
    readonly retryAfterSeconds: number | null,
  ) {
    super(message);
    this.name = 'PinterestApiError';
  }
  get transient(): boolean {
    return this.status === 429 || this.status >= 500;
  }
  get authExpired(): boolean {
    return this.status === 401;
  }
}

export interface PinterestTokens {
  /** Granted scopes reported by the token endpoint (display only). */
  scopes?: string[];
  accessToken: string;
  refreshToken: string | null;
  /** Epoch ms when the access token expires (null = no stated expiry). */
  expiresAt: number | null;
}

export interface PinterestAccountIdentity {
  username: string | null;
  accountType: string | null;
  displayName: string | null;
}

interface StoredConfig {
  tokens: PinterestTokens;
  identity: PinterestAccountIdentity | null;
  connectedAt: string;
  lastSync?: PinterestLastSync | null;
  lastSuccessfulSync?: PinterestLastSync | null;
}

// ---------------------------------------------------------------------------
// Encrypted storage (AiProviderConfig provider='pinterest', settings JSON)
// ---------------------------------------------------------------------------

async function readStored(): Promise<StoredConfig | null> {
  const db = getDb();
  const row = await db.aiProviderConfig
    .findUnique({ where: { provider: 'pinterest' } })
    .catch(() => null);
  const { decryptSecret } = await import('@budgettrellis/ai');
  if (row?.apiKeyEnc) {
    try {
      const settings = (row.settings ?? {}) as { oauth?: StoredConfig };
      const accessToken = decryptSecret(row.apiKeyEnc);
      if (settings.oauth?.tokens) {
        return { ...settings.oauth, tokens: { ...settings.oauth.tokens, accessToken } };
      }
      return {
        tokens: { accessToken, refreshToken: null, expiresAt: null },
        identity: null,
        connectedAt: new Date(0).toISOString(),
      };
    } catch {
      return null;
    }
  }
  const env = process.env['PINTEREST_ACCESS_TOKEN'];
  if (env)
    return {
      tokens: { accessToken: env, refreshToken: null, expiresAt: null },
      identity: null,
      connectedAt: new Date(0).toISOString(),
    };
  return null;
}

async function writeStored(config: StoredConfig): Promise<void> {
  const db = getDb();
  const { encryptSecret } = await import('@budgettrellis/ai');
  const apiKeyEnc = encryptSecret(config.tokens.accessToken);
  const existing = await db.aiProviderConfig.findUnique({ where: { provider: 'pinterest' } });
  const prior = (existing?.settings ?? {}) as { oauth?: Record<string, unknown> };
  const settings = {
    ...prior,
    oauth: {
      ...prior.oauth,
      tokens: {
        accessToken: '',
        refreshToken: config.tokens.refreshToken,
        expiresAt: config.tokens.expiresAt,
      },
      identity: config.identity,
      connectedAt: config.connectedAt,
      scopes: config.tokens.scopes ?? null,
    },
  } as unknown as import('@budgettrellis/database').Prisma.InputJsonValue;
  await db.aiProviderConfig.upsert({
    where: { provider: 'pinterest' },
    create: { provider: 'pinterest', apiKeyEnc, keyHint: 'oauth', model: 'v5', settings },
    update: { apiKeyEnc, keyHint: 'oauth', model: 'v5', settings },
  });
}

export interface PinterestLastSync {
  at: string;
  status: 'synced' | 'unavailable' | 'error';
  rows?: number;
  matched?: number;
  reason?: string;
  coverage?: import('./pinterest-analytics-coverage').PinterestAnalyticsCoverage;
}

export async function pinterestConnectionState(): Promise<{
  connected: boolean;
  source: 'oauth' | 'env' | 'none';
  identity: PinterestAccountIdentity | null;
  connectedAt: string | null;
  tokenExpiringSoon: boolean;
  scopes: string[] | null;
  accessTier: string | null;
  lastSync: PinterestLastSync | null;
  lastSuccessfulSync: PinterestLastSync | null;
}> {
  const stored = await readStored();
  if (!stored)
    return {
      connected: false,
      source: 'none',
      identity: null,
      connectedAt: null,
      tokenExpiringSoon: false,
      scopes: null,
      accessTier: null,
      lastSync: null,
      lastSuccessfulSync: null,
    };
  const fromEnv = process.env['PINTEREST_ACCESS_TOKEN'] === stored.tokens.accessToken;
  const expiring =
    stored.tokens.expiresAt != null && stored.tokens.expiresAt - Date.now() < 24 * 3600_000;
  return {
    connected: true,
    source: fromEnv ? 'env' : 'oauth',
    identity: stored.identity,
    connectedAt: stored.connectedAt,
    tokenExpiringSoon: expiring,
    scopes: stored.tokens.scopes ?? null,
    accessTier: stored.identity?.accountType ?? null,
    lastSync: stored.lastSync ?? null,
    lastSuccessfulSync:
      stored.lastSuccessfulSync ?? (stored.lastSync?.status === 'synced' ? stored.lastSync : null),
  };
}

// ---------------------------------------------------------------------------
// OAuth (Section 2)
// ---------------------------------------------------------------------------

export interface OAuthStart {
  redirectUrl: string;
  state: string;
}

/** Minimum-required-scope authorize URL. The state is single-use (see callback). */
export function pinterestOAuthStart(redirectUri: string): OAuthStart {
  const clientId = process.env['PINTEREST_APP_ID'];
  if (!clientId)
    throw new Error(
      'PINTEREST_APP_ID is not configured — create a Pinterest app (developer.pinterest.com) and set it.',
    );
  const state = randomBytes(16).toString('hex');
  const url = new URL(`${AUTH_BASE}/oauth/`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', PINTEREST_SCOPES.join(','));
  url.searchParams.set('state', state);
  return { redirectUrl: url.toString(), state };
}

/** Signed single-use state cookie value (state + its SHA-256 digest). */
export function signOAuthState(state: string): string {
  const secret = process.env['PINTEREST_APP_SECRET'] ?? '';
  const digest = createHash('sha256').update(`${state}:${secret}`).digest('base64url');
  return `${state}.${digest}`;
}

export function verifyOAuthState(
  cookieValue: string | null | undefined,
  state: string | null | undefined,
): boolean {
  if (!cookieValue || !state) return false;
  const dot = cookieValue.lastIndexOf('.');
  if (dot <= 0) return false;
  const cookieState = cookieValue.slice(0, dot);
  if (cookieState !== state) return false;
  const secret = process.env['PINTEREST_APP_SECRET'] ?? '';
  const expected = createHash('sha256').update(`${state}:${secret}`).digest('base64url');
  return cookieValue.slice(dot + 1) === expected;
}

async function tokenRequest(body: Record<string, string>): Promise<PinterestTokens> {
  const clientId = process.env['PINTEREST_APP_ID'];
  const clientSecret = process.env['PINTEREST_APP_SECRET'];
  if (!clientId || !clientSecret)
    throw new Error('PINTEREST_APP_ID / PINTEREST_APP_SECRET are not configured');
  const response = await fetch(`${API}/v5/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    message?: string;
  };
  if (!response.ok || !json.access_token) {
    throw new PinterestApiError(
      response.status,
      null,
      `Pinterest token exchange failed: ${json.message ?? response.status}`,
      null,
    );
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresAt: json.expires_in ? Date.now() + json.expires_in * 1000 : null,
    scopes: json.scope ? json.scope.split(/\s+/).filter(Boolean) : undefined,
  };
}

/** Complete the authorization-code flow; persists encrypted tokens + identity. */
export async function pinterestOAuthCallback(code: string): Promise<PinterestAccountIdentity> {
  const redirectUri = process.env['PINTEREST_OAUTH_REDIRECT_URI'] ?? '';
  if (!redirectUri) throw new Error('PINTEREST_OAUTH_REDIRECT_URI is not configured');
  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });
  const identity = await fetchIdentity(tokens.accessToken);
  await writeStored({ tokens, identity, connectedAt: new Date().toISOString() });
  return identity;
}

async function fetchIdentity(accessToken: string): Promise<PinterestAccountIdentity> {
  try {
    const response = await fetch(`${API}/v5/user/account`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { username: null, accountType: null, displayName: null };
    const json = (await response.json()) as {
      data?: { username?: string; account_type?: string; business_profile?: { name?: string } };
    };
    return {
      username: json.data?.username ?? null,
      accountType: json.data?.account_type ?? null,
      displayName: json.data?.business_profile?.name ?? null,
    };
  } catch {
    return { username: null, accountType: null, displayName: null };
  }
}

export async function pinterestDisconnect(): Promise<void> {
  const db = getDb();
  await db.aiProviderConfig.deleteMany({ where: { provider: 'pinterest' } }).catch(() => {});
}

/** Record the outcome of an analytics sync (observability only — never
 * touches analytics rows; a failed sync never erases valid data). */
export async function recordPinterestLastSync(entry: PinterestLastSync): Promise<void> {
  const db = getDb();
  const row = await db.aiProviderConfig.findUnique({ where: { provider: 'pinterest' } });
  if (!row) return;
  const settings = (row.settings ?? {}) as { oauth?: Record<string, unknown> };
  await db.aiProviderConfig.update({
    where: { provider: 'pinterest' },
    data: {
      settings: {
        ...settings,
        oauth: {
          ...(settings.oauth ?? {}),
          lastSync: entry,
          ...(entry.status === 'synced'
            ? { lastSuccessfulSync: entry }
            : {
                lastSuccessfulSync:
                  settings.oauth?.['lastSuccessfulSync'] ??
                  ((settings.oauth?.['lastSync'] as PinterestLastSync | undefined)?.status ===
                  'synced'
                    ? settings.oauth?.['lastSync']
                    : null),
              }),
        },
      } as never,
    },
  });
}

// ---------------------------------------------------------------------------
// Core request with Retry-After + refresh rotation + bounded transient retry
// ---------------------------------------------------------------------------

export interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Attempt counter for bounded transient retries (max 2 total). */
  attempt?: number;
  /** Auth rotation is independent of transient retries and happens at most once. */
  authRetried?: boolean;
}

async function rawRequest(token: string, path: string, opts: RequestOptions): Promise<Response> {
  return fetch(`${API}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(opts.body != null ? { 'content-type': 'application/json' } : {}),
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
}

export async function pinterestRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const stored = await readStored();
  if (!stored)
    throw new PinterestApiError(
      0,
      'not_connected',
      'Pinterest is not connected (no OAuth tokens and no PINTEREST_ACCESS_TOKEN)',
      null,
    );
  let tokens = stored.tokens;

  // Proactive refresh when expiry is known and close.
  if (
    !opts.authRetried &&
    tokens.expiresAt &&
    tokens.expiresAt - Date.now() < 60_000 &&
    tokens.refreshToken
  ) {
    tokens = await tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
    await writeStored({ ...stored, tokens });
    opts = { ...opts, authRetried: true };
  }

  const attempt = opts.attempt ?? 0;
  const response = await rawRequest(tokens.accessToken, path, opts);

  if (response.status === 401 && tokens.refreshToken && !opts.authRetried) {
    // Rotate once on auth expiry, then retry the original request.
    const rotated = await tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
    await writeStored({ ...stored, tokens: rotated });
    return pinterestRequest<T>(path, { ...opts, authRetried: true });
  }

  const retryAfterHeader = response.headers.get('retry-after');
  const retryAfter =
    retryAfterHeader && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) : null;
  if ((response.status === 429 || response.status >= 500) && attempt < 1) {
    // One bounded retry honoring Retry-After (capped so a worker never sleeps absurdly).
    const waitMs = retryAfter != null ? Math.min(retryAfter, 30) * 1000 : 2000;
    await new Promise((r) => setTimeout(r, waitMs));
    return pinterestRequest<T>(path, { ...opts, attempt: attempt + 1 });
  }
  if (!response.ok) {
    const json = (await response.json().catch(() => ({}))) as { message?: string; code?: number };
    throw new PinterestApiError(
      response.status,
      json.code != null ? String(json.code) : null,
      `Pinterest API ${response.status}${json.message ? `: ${json.message}` : ''} (${path})`,
      retryAfter,
    );
  }
  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// API operations
// ---------------------------------------------------------------------------

export interface CreatedPin {
  id: string;
}

export interface PinterestPinObject {
  id: string;
  title?: string | null;
  description?: string | null;
  link?: string | null;
  board_id?: string | null;
}

/** Create a Pin (official contract: board_id + image URL + optional link). */
export async function createPin(input: {
  boardId: string;
  title: string;
  description: string;
  imageUrl: string;
  link: string;
  altText?: string;
}): Promise<CreatedPin> {
  return pinterestRequest<CreatedPin>('/v5/pins', {
    method: 'POST',
    body: {
      board_id: input.boardId,
      title: input.title.slice(0, 100),
      description: input.description.slice(0, 500),
      alt_text: (input.altText ?? '').slice(0, 500),
      link: input.link,
      media_source: { source_type: 'image_url', url: input.imageUrl },
    },
  });
}

export async function getPin(pinId: string): Promise<PinterestPinObject | null> {
  try {
    return await pinterestRequest<PinterestPinObject>(`/v5/pins/${encodeURIComponent(pinId)}`);
  } catch (error) {
    if (error instanceof PinterestApiError && error.status === 404) return null;
    throw error;
  }
}

export interface BoardListResult {
  boards: { id: string; name: string; description?: string | null; pin_count?: number }[];
  bookmark: string | null;
}

/** List the connected account's boards (for board-id sync). */
export async function listBoards(bookmark?: string): Promise<BoardListResult> {
  const path = bookmark
    ? `/v5/boards?bookmark=${encodeURIComponent(bookmark)}&page_size=50`
    : '/v5/boards?page_size=50';
  const json = await pinterestRequest<{ items?: BoardListResult['boards']; bookmark?: string }>(
    path,
  );
  return { boards: json.items ?? [], bookmark: json.bookmark ?? null };
}

/**
 * Recent pins of the connected account — used ONLY for uncertain-submission
 * reconciliation: we match by link URL, which carries our deterministic UTM
 * identity (utm_content = creative public id).
 */
export async function listRecentPins(maxPages = 3): Promise<PinterestPinObject[]> {
  const out: PinterestPinObject[] = [];
  let bookmark: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const path = bookmark
      ? `/v5/pins?bookmark=${encodeURIComponent(bookmark)}&page_size=25`
      : '/v5/pins?page_size=25';
    const json = await pinterestRequest<{ items?: PinterestPinObject[]; bookmark?: string }>(path);
    out.push(...(json.items ?? []));
    bookmark = json.bookmark;
    if (!bookmark) break;
  }
  return out;
}
