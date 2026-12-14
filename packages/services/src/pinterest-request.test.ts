import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({
  row: {
    apiKeyEnc: 'offline-access',
    settings: {
      oauth: {
        tokens: { refreshToken: 'offline-refresh', expiresAt: Date.now() + 3600000 },
        connectedAt: '2026-09-01',
        identity: null,
        lastSync: { status: 'synced' },
        accessTier: 'trial',
      },
    },
  } as Record<string, unknown>,
  writes: 0,
}));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    aiProviderConfig: {
      update: async ({ data }: { data: Record<string, unknown> }) => {
        s.row = { ...s.row, ...data };
        s.writes++;
        return s.row;
      },
      findUnique: async () => s.row,
      upsert: async ({ update }: { update: Record<string, unknown> }) => {
        s.writes++;
        s.row = { ...s.row, ...update };
      },
    },
  }),
}));
vi.mock('@budgettrellis/ai', () => ({
  decryptSecret: (v: string) => v,
  encryptSecret: (v: string) => v,
}));
import {
  pinterestRequest,
  recordPinterestLastSync,
  pinterestConnectionState,
} from './pinterest-client';
import { OfficialPinterestAnalytics } from './pinterest-analytics';
beforeEach(() => {
  s.writes = 0;
  vi.stubEnv('PINTEREST_APP_ID', 'offline-app');
  vi.stubEnv('PINTEREST_APP_SECRET', 'offline-test');
  s.row = {
    apiKeyEnc: 'offline-access',
    settings: {
      oauth: {
        tokens: { refreshToken: 'offline-refresh', expiresAt: Date.now() + 3600000 },
        connectedAt: '2026-09-01',
        identity: null,
        lastSync: { status: 'synced' },
        accessTier: 'trial',
      },
    },
  };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('bounds repeated 401s to one refresh, preserving sync metadata and failing closed', async () => {
  const fetch = vi.fn(async (url: string) =>
    url.endsWith('/oauth/token')
      ? Response.json({
          access_token: 'offline-rotated',
          refresh_token: 'offline-next',
          expires_in: 3600,
        })
      : Response.json({ message: 'unauthorized' }, { status: 401 }),
  );
  vi.stubGlobal('fetch', fetch);
  await expect(pinterestRequest('/v5/boards')).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(s.writes).toBe(1);
  expect((s.row.settings as { oauth: unknown }).oauth).toMatchObject({
    lastSync: { status: 'synced' },
    accessTier: 'trial',
  });
});
it('official stored analytics shares the refreshed request path without fabricating unavailable metrics', async () => {
  let analyticsCalls = 0;
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith('/oauth/token'))
      return Response.json({
        access_token: 'offline-rotated',
        refresh_token: 'offline-next',
        expires_in: 3600,
      });
    analyticsCalls++;
    return analyticsCalls === 1
      ? Response.json({}, { status: 401 })
      : Response.json({
          all: {
            daily_metrics: [
              {
                date: '2026-09-30',
                data_status: 'READY',
                metrics: { IMPRESSION: 4, SAVE: 0, PIN_CLICK: 1, OUTBOUND_CLICK: 0 },
              },
            ],
          },
        });
  });
  vi.stubGlobal('fetch', fetch);
  const provider = await OfficialPinterestAnalytics.fromConfig();
  expect(provider).not.toBeNull();
  expect(
    await provider!.fetchPinDaily(
      [{ id: 'local', externalId: 'remote' }],
      '2026-09-30',
      '2026-10-01',
    ),
  ).toEqual([
    {
      pinId: 'local',
      date: '2026-09-30',
      impressions: 4,
      saves: 0,
      pinClicks: 1,
      outboundClicks: 0,
    },
  ]);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('preserves the last successful sync and coverage when a later attempt fails', async () => {
  const success = { at: '2026-10-01T12:10:13.200Z', status: 'synced' as const, rows: 448 };
  await recordPinterestLastSync(success);
  await recordPinterestLastSync({
    at: '2026-10-01T13:00:00Z',
    status: 'error',
    reason: 'provider unavailable',
  });
  const state = await pinterestConnectionState();
  expect(state.lastSync?.status).toBe('error');
  expect(state.lastSuccessfulSync).toEqual(success);
});
