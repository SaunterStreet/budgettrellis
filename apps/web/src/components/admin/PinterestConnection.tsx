'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Pinterest connection state + board-id sync, shown above the Publishing
 * Station. Makes the official-API readiness explicit: connection source,
 * account identity, token expiry, board-id coverage, publishable counts.
 */

export interface PinterestConnectionInfo {
  connected: boolean;
  source: 'oauth' | 'env' | 'none';
  identity: {
    username: string | null;
    accountType: string | null;
    displayName: string | null;
  } | null;
  connectedAt: string | null;
  tokenExpiringSoon: boolean;
  scopes?: string[] | null;
  accessTier?: string | null;
  lastSync?: {
    at: string;
    status: 'synced' | 'unavailable' | 'error';
    rows?: number;
    matched?: number;
    reason?: string;
  } | null;
}

export function PinterestConnectionBanner({
  connection,
  publishable,
  boards,
}: {
  connection: PinterestConnectionInfo;
  publishable: { ready: number; uncertain: number; missingBoardIds: number };
  boards: { name: string; externalId: string | null }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const sync = useCallback(async () => {
    setBusy(true);
    try {
      const { syncBoardsAction } = await import('@/app/actions/pinterest');
      const result = await syncBoardsAction();
      setMessage(result.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [router]);

  const withIds = boards.filter((b) => b.externalId).length;

  return (
    <div
      className={`rounded-lg border p-4 text-sm ${connection.connected ? 'border-brand bg-ok/15/40' : 'border-warn bg-warning/15'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-fg">
            Pinterest official API:{' '}
            {connection.connected
              ? `connected${connection.identity?.username ? ` as @${connection.identity.username}` : ''} (${connection.source === 'oauth' ? 'OAuth' : 'env token'})`
              : 'not connected'}
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            {publishable.ready} pin(s) ready for API publication · {publishable.uncertain}{' '}
            uncertain/reconciling · boards with Pinterest ids: {withIds}/{boards.length}
            {publishable.missingBoardIds > 0
              ? ` · ${publishable.missingBoardIds} ready pin(s) blocked on board ids`
              : ''}
          </p>
          {connection.tokenExpiringSoon ? (
            <p className="mt-1 text-xs text-warn">
              Access token expires within 24h — reconnect from Settings.
            </p>
          ) : null}
          {!connection.connected ? (
            <p className="mt-1 text-xs text-warn">
              Connect via Settings → Pinterest (OAuth) to enable API publication and analytics sync.
            </p>
          ) : null}
        </div>
        <button
          type="button"
          disabled={busy || !connection.connected}
          onClick={sync}
          className="admin-btn-primary admin-btn-sm"
        >
          {busy ? 'syncing…' : 'Sync board ids'}
        </button>
      </div>
      {message ? <p className="mt-2 text-xs text-fg">{message}</p> : null}
    </div>
  );
}

export function PinterestSettingsCard({ connection }: { connection: PinterestConnectionInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const syncAnalytics = useCallback(async () => {
    setBusy(true);
    try {
      const { syncPinterestAnalyticsAction } = await import('@/app/actions/analytics');
      const result = await syncPinterestAnalyticsAction();
      if (result.error) setMessage(result.error);
      else if (result.message) setMessage(result.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [router]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      const { disconnectPinterestAction } = await import('@/app/actions/pinterest');
      const result = await disconnectPinterestAction();
      setMessage(result.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }, [router]);

  return (
    <div className="rounded-lg border border-line-soft bg-surface p-4">
      <p className="text-sm font-bold text-fg">Pinterest official API</p>
      <dl className="mt-2 space-y-1 text-xs text-fg-muted">
        <div className="flex justify-between gap-4">
          <dt>State</dt>
          <dd className="font-medium text-fg">
            {connection.connected
              ? `connected (${connection.source === 'oauth' ? 'OAuth' : 'PINTEREST_ACCESS_TOKEN env'})`
              : 'not connected'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Account</dt>
          <dd className="font-medium text-fg">
            {connection.identity?.username
              ? `@${connection.identity.username}`
              : (connection.identity?.displayName ?? '—')}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Account type</dt>
          <dd className="font-medium text-fg">{connection.accessTier ?? '—'}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Granted scopes</dt>
          <dd className="font-medium text-fg">
            {connection.scopes?.length ? connection.scopes.join(', ') : '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Connected</dt>
          <dd className="font-medium text-fg">
            {connection.connectedAt && connection.connectedAt !== new Date(0).toISOString()
              ? new Date(connection.connectedAt).toLocaleString()
              : '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Token</dt>
          <dd className="font-medium text-fg">
            {connection.tokenExpiringSoon
              ? 'expires <24h — reconnect'
              : connection.connected
                ? 'ok'
                : '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>Last analytics sync</dt>
          <dd
            className={`font-medium ${connection.lastSync?.status === 'error' ? 'text-warn' : 'text-fg'}`}
          >
            {connection.lastSync
              ? `${new Date(connection.lastSync.at).toLocaleString()} (${connection.lastSync.status}${connection.lastSync.rows != null ? `, ${connection.lastSync.rows} rows` : ''}${connection.lastSync.matched ? `, ${connection.lastSync.matched} matched` : ''})`
              : 'never'}
          </dd>
        </div>
      </dl>
      {connection.lastSync?.reason ? (
        <p className="mt-1 text-xs text-fg-muted">
          Last sync note: {connection.lastSync.reason.slice(0, 140)}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <a
          href="/api/admin/pinterest/oauth/start"
          className="rounded bg-danger-warm px-3 py-1.5 font-semibold text-page hover:bg-danger-warm/90"
        >
          {connection.connected ? 'Reconnect via OAuth' : 'Connect via OAuth'}
        </a>
        <button
          type="button"
          disabled={busy || !connection.connected}
          onClick={syncAnalytics}
          className="rounded bg-brand-strong px-3 py-1.5 font-semibold text-page hover:bg-brand-strong/90 disabled:opacity-40"
        >
          {busy ? 'syncing…' : 'Sync analytics now'}
        </button>
        <button
          type="button"
          disabled={busy || !connection.connected}
          onClick={disconnect}
          className="rounded border border-line-soft px-3 py-1.5 font-semibold text-fg-muted hover:border-danger-warm hover:text-danger-warm disabled:opacity-40"
        >
          Disconnect
        </button>
      </div>
      <p className="mt-2 text-xs text-fg-muted">
        OAuth requires PINTEREST_APP_ID / PINTEREST_APP_SECRET / PINTEREST_OAUTH_REDIRECT_URI
        (developer.pinterest.com app, scopes pins:read pins:write boards:read user_accounts:read).
        Tokens are AES-256-GCM encrypted at rest; refresh rotates automatically; an invalid env
        token is ignored after OAuth connects.
      </p>
      {message ? <p className="mt-2 text-xs text-fg">{message}</p> : null}
    </div>
  );
}
