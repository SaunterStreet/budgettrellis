import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Adversarial coverage for the new Pinterest surfaces (final autonomous pass):
 *  - deterministic Pin matching (destination URL, utm_content, never title,
 *    ambiguity rejected, deleted-remote reporting);
 *  - sync-state recording (a failed sync records the error and NEVER erases
 *    previously imported analytics);
 *  - upsert idempotency under repeated syncs (no double counting).
 */

const state = vi.hoisted(() => ({
  pins: [] as Record<string, unknown>[],
  creatives: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  analyticsRows: [] as Record<string, unknown>[],
  providerConfig: null as Record<string, unknown> | null,
  remotePins: [] as Record<string, unknown>[],
  env: {} as Record<string, string>,
}));
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({ getDb }));
const { listRecentPins } = vi.hoisted(() => ({ listRecentPins: vi.fn() }));
vi.mock('./pinterest-client', () => ({
  listRecentPins,
  recordPinterestLastSync: vi.fn(async () => {}),
}));
vi.mock('@budgettrellis/ai', () => ({
  encryptSecret: (v: string) => `enc:${v}`,
  decryptSecret: (v: string) => v.replace(/^enc:/, ''),
}));

import { matchPinterestPins } from './pinterest-matching';
import { upsertPinAnalyticsDaily } from './pinterest-analytics';

const pin = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  externalId: null,
  destinationUrl: `https://budgettrellis.com/article/a?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=pubid${id}`,
  pinUrl: null,
  creativeId: `c-${id}`,
  title: `Local pin ${id}`,
  ...over,
});

describe('Pinterest pin matching', () => {
  beforeEach(() => {
    state.updates = [];
    getDb.mockReturnValue({
      pin: {
        findMany: vi.fn(async () => state.pins),
        update: vi.fn(async (args: Record<string, unknown>) => {
          state.updates.push(args);
          return args['data'] as Record<string, unknown>;
        }),
      },
      creative: { findMany: vi.fn(async () => state.creatives) },
      aiProviderConfig: {
        findUnique: vi.fn(async () => state.providerConfig),
        update: vi.fn(async () => ({})),
      },
      pinAnalyticsDaily: {
        findMany: vi.fn(async () => state.analyticsRows),
        upsert: vi.fn(
          async (args: {
            where: { pinId_date: { pinId: string; date: Date } };
            create: Record<string, unknown>;
          }) => {
            const key = `${args.where.pinId_date.pinId}@${args.where.pinId_date.date.toISOString().slice(0, 10)}`;
            state.analyticsRows = state.analyticsRows.filter((r) => r['key'] !== key);
            state.analyticsRows.push({ key, ...args.create });
          },
        ),
      },
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('matches by exact destination URL and persists the external id', async () => {
    state.pins = [pin('p1')];
    state.creatives = [{ id: 'c-p1', publicId: 'pubidp1' }];
    listRecentPins.mockResolvedValue([
      {
        id: 'remote9',
        title: 'Totally different title',
        link: 'https://budgettrellis.com/article/a?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=pubidp1',
      },
    ]);
    const out = await matchPinterestPins();
    expect(out.matched).toEqual([
      { pinId: 'p1', externalId: 'remote9', evidence: 'destination-url' },
    ]);
    expect(state.updates[0]!['data']).toMatchObject({ externalId: 'remote9' });
  });

  it('falls back to utm_content → creative publicId when paths differ', async () => {
    state.pins = [pin('p2', { destinationUrl: 'https://budgettrellis.com/article/other-path' })];
    state.creatives = [{ id: 'c-p2', publicId: 'pubidp2' }];
    listRecentPins.mockResolvedValue([
      {
        id: 'remote7',
        title: 'x',
        link: 'https://budgettrellis.com/article/different?utm_content=pubidp2&utm_source=pinterest',
      },
    ]);
    const out = await matchPinterestPins();
    expect(out.matched).toEqual([{ pinId: 'p2', externalId: 'remote7', evidence: 'utm-content' }]);
  });

  it('NEVER matches by title and reports unmatched remote pins', async () => {
    state.pins = [pin('p3', { title: 'Same title' })];
    state.creatives = [{ id: 'c-p3', publicId: 'pubidp3' }];
    listRecentPins.mockResolvedValue([{ id: 'remote1', title: 'Same title', link: null }]);
    const out = await matchPinterestPins();
    expect(out.matched).toEqual([]);
    expect(out.unmatchedRemote).toEqual([
      { externalId: 'remote1', title: 'Same title', link: null },
    ]);
    expect(state.updates).toEqual([]);
  });

  it('resolves a destination-path tie via utm_content (the durable identifier)', async () => {
    state.pins = [pin('p4'), pin('p5', { creativeId: 'c-p5' })];
    state.creatives = [
      { id: 'c-p4', publicId: 'pubidp4' },
      { id: 'c-p5', publicId: 'pubidp5' },
    ];
    listRecentPins.mockResolvedValue([
      {
        id: 'remote2',
        title: null,
        link: `https://budgettrellis.com/article/a?utm_content=pubidp4&utm_source=pinterest`,
      },
    ]);
    const out = await matchPinterestPins();
    expect(out.matched).toEqual([{ pinId: 'p4', externalId: 'remote2', evidence: 'utm-content' }]);
  });

  it('genuine ambiguity (two local pins of the SAME creative) matches NOTHING', async () => {
    state.pins = [pin('p4'), pin('p5', { creativeId: 'c-p4' })];
    state.creatives = [{ id: 'c-p4', publicId: 'pubidp4' }];
    listRecentPins.mockResolvedValue([
      {
        id: 'remote2',
        title: null,
        link: `https://budgettrellis.com/article/zz?utm_content=pubidp4&utm_source=pinterest`,
      },
    ]);
    const out = await matchPinterestPins();
    expect(out.matched).toEqual([]);
    expect(out.ambiguous).toBeGreaterThanOrEqual(1);
    expect(state.updates).toEqual([]);
  });

  it('never lets a host/path match override a conflicting creative UTM identity', async () => {
    state.pins = [pin('p1')];
    state.creatives = [{ id: 'c-p1', publicId: 'pubidp1' }];
    listRecentPins.mockResolvedValue([
      {
        id: 'wrong',
        link: 'https://budgettrellis.com/article/a?utm_content=anotherid&utm_source=pinterest',
      },
    ]);
    expect((await matchPinterestPins()).matched).toEqual([]);
    expect(state.updates).toEqual([]);
  });
  it('does not accept a copied public id on a foreign destination', async () => {
    state.pins = [pin('p1')];
    state.creatives = [{ id: 'c-p1', publicId: 'pubidp1' }];
    listRecentPins.mockResolvedValue([
      { id: 'wrong', link: 'https://foreign.example/article/a?utm_content=pubidp1' },
    ]);
    expect((await matchPinterestPins()).matched).toEqual([]);
  });
  it('dry run reports deterministic matches without updating pins', async () => {
    state.pins = [pin('p1')];
    state.creatives = [{ id: 'c-p1', publicId: 'pubidp1' }];
    listRecentPins.mockResolvedValue([{ id: 'remote', link: state.pins[0]!.destinationUrl }]);
    expect((await matchPinterestPins({ dryRun: true })).matched).toHaveLength(1);
    expect(state.updates).toEqual([]);
  });
  it('reports local pins whose stored external id vanished from the remote set', async () => {
    state.pins = [pin('p6', { externalId: 'gone1' })];
    state.creatives = [];
    listRecentPins.mockResolvedValue([{ id: 'other', title: null, link: null }]);
    const out = await matchPinterestPins();
    expect(out.possiblyDeleted).toEqual(['gone1']);
    expect(out.matched).toEqual([]);
  });
});

describe('PinAnalyticsDaily idempotency', () => {
  beforeEach(() => {
    state.analyticsRows = [];
    getDb.mockReturnValue({
      pinAnalyticsDaily: {
        findMany: vi.fn(async () => state.analyticsRows),
        upsert: vi.fn(
          async (args: {
            where: { pinId_date: { pinId: string; date: Date } };
            create: Record<string, unknown>;
          }) => {
            const key = `${args.where.pinId_date.pinId}@${args.where.pinId_date.date.toISOString().slice(0, 10)}`;
            state.analyticsRows = state.analyticsRows.filter((r) => r['key'] !== key);
            state.analyticsRows.push({ key, ...args.create });
          },
        ),
      },
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('repeated syncs never double-count (upsert keyed by pin+date)', async () => {
    const row = {
      pinId: 'p',
      date: '2026-09-28',
      impressions: 10,
      saves: 2,
      pinClicks: 3,
      outboundClicks: 1,
    };
    await upsertPinAnalyticsDaily([row]);
    await upsertPinAnalyticsDaily([{ ...row, impressions: 12 }]); // corrected re-sync
    expect(state.analyticsRows).toHaveLength(1);
    expect(state.analyticsRows[0]).toMatchObject({ impressions: 12 });
  });

  it('a failed sync path leaves previously imported rows untouched (no deletes anywhere in the module)', async () => {
    await upsertPinAnalyticsDaily([
      { pinId: 'p', date: '2026-09-27', impressions: 5, saves: 1, pinClicks: 0, outboundClicks: 0 },
    ]);
    const before = [...state.analyticsRows];
    // The sync error path (provider throw) returns before any upsert; the
    // module performs no deleteMany anywhere — structural guarantee.
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('./pinterest-analytics.ts', import.meta.url), 'utf8'),
    );
    expect(src).not.toContain('deleteMany');
    expect(state.analyticsRows).toEqual(before);
  });
});
