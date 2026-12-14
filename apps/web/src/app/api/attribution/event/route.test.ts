import { afterEach, expect, it, vi } from 'vitest';

/**
 * Attribution beacon endpoint regression (production incident: analytics
 * "not working"). The root cause pair proved here:
 *  1. the anon id MUST be derivable from the httpOnly bt_anon cookie — the
 *     client can never read it (the pre-fix beacon did and never fired);
 *  2. utm campaign/medium MUST pass through to storage (pre-fix dropped
 *     them, so UTM_CAMPAIGN was always empty).
 */

const { record, projectFindFirst, articleFindUnique, creativeFindUnique } = vi.hoisted(() => ({
  record: vi.fn(async () => ({ recorded: true })) as unknown as import('vitest').Mock,
  projectFindFirst: vi.fn(async () => ({ id: 'p1' })),
  articleFindUnique: vi.fn(async () => ({ id: 'art1', status: 'PUBLISHED' })),
  creativeFindUnique: vi.fn(async () => ({ articleId: 'art1' })),
}));
vi.mock('@budgettrellis/services', () => ({ recordAttributionEvent: record }));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    project: { findFirst: projectFindFirst },
    article: { findUnique: articleFindUnique },
    creative: { findUnique: creativeFindUnique },
  }),
}));
import { POST } from './route';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost/api/attribution/event', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': UA,
        origin: 'http://localhost',
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );

afterEach(() => vi.clearAllMocks());

it('derives the anon id from the httpOnly cookie (no body anonId)', async () => {
  const res = await post(
    {
      event: 'LANDING',
      path: '/article/x',
      attribution: { source: 'pinterest', content: 'dsfp9uhk0u' },
    },
    { cookie: 'other=1; bt_anon=0c531a21-00d6-4017-8dbb-18613b74e325; more=2' },
  );
  expect(res.status).toBe(202);
  expect(record).toHaveBeenCalledOnce();
  expect(record.mock.calls[0]![0]).toMatchObject({
    anonId: '0c531a21-00d6-4017-8dbb-18613b74e325',
  });
});

it('records campaign and medium from the beacon (UTM passthrough regression)', async () => {
  await post(
    {
      event: 'LANDING',
      path: '/article/x',
      attribution: {
        source: 'pinterest',
        medium: 'organic',
        campaign: 'pinterest-organic',
        content: 'dsfp9uhk0u',
      },
    },
    { cookie: 'bt_anon=abcdefgh1234' },
  );
  expect(record.mock.calls[0]![0].attribution).toMatchObject({
    source: 'pinterest',
    medium: 'organic',
    campaign: 'pinterest-organic',
    content: 'dsfp9uhk0u',
  });
});

it('credits ARTICLE_VIEW with the creative id (per-creative views regression)', async () => {
  await post(
    {
      event: 'ARTICLE_VIEW',
      path: '/article/x',
      articleId: 'art1',
      attribution: { source: 'pinterest', content: 'dsfp9uhk0u' },
    },
    { cookie: 'bt_anon=abcdefgh1234' },
  );
  expect(record.mock.calls[0]![0]).toMatchObject({
    event: 'ARTICLE_VIEW',
    articleId: 'art1',
    attribution: { source: 'pinterest', content: 'dsfp9uhk0u' },
  });
});

it('silently drops unknown events, malformed cookies, and cookieless requests', async () => {
  expect(
    (await post({ event: 'PAGE_VIEW', path: '/' }, { cookie: 'bt_anon=abcdefgh1234' })).status,
  ).toBe(204);
  expect((await post({ event: 'LANDING', path: '/' }, { cookie: 'bt_anon=short' })).status).toBe(
    204,
  );
  expect((await post({ event: 'LANDING', path: '/' })).status).toBe(204);
  expect(
    (
      await post({
        event: 'LANDING',
        path: '/article/x',
        attribution: { source: 'pinterest' },
        anonId: 'body-anon-12345',
      })
    ).status,
  ).toBe(204);
  expect(record).not.toHaveBeenCalled();
});

it('forwards user-agent and referrer so the service bot filter and referrer attribution run', async () => {
  await post(
    { event: 'SCROLL_75', path: '/article/x', attribution: { source: 'pinterest' } },
    { cookie: 'bt_anon=abcdefgh1234', referer: 'https://www.pinterest.com/' },
  );
  expect(record.mock.calls[0]![0]).toMatchObject({
    userAgent: UA,
    referrer: 'https://www.pinterest.com/',
  });
});

it('drops cross-origin, wrong source, missing article, forged owner and unknown creative identities', async () => {
  const good = {
    event: 'LANDING',
    path: '/article/x',
    articleId: 'art1',
    attribution: { source: 'pinterest', content: 'dsfp9uhk0u' },
  };
  const cookie = { cookie: 'bt_anon=abcdefgh1234' };
  expect((await post(good, { ...cookie, origin: 'https://foreign.example' })).status).toBe(204);
  expect((await post({ ...good, attribution: { source: 'other' } }, cookie)).status).toBe(204);
  expect((await post({ ...good, path: '/admin/settings' }, cookie)).status).toBe(204);
  expect((await post({ ...good, articleId: 'different-article' }, cookie)).status).toBe(204);
  articleFindUnique.mockResolvedValueOnce(null as never);
  expect((await post(good, cookie)).status).toBe(204);
  creativeFindUnique.mockResolvedValueOnce({ articleId: 'different-article' });
  expect((await post(good, cookie)).status).toBe(204);
  creativeFindUnique.mockResolvedValueOnce(null as never);
  expect((await post(good, cookie)).status).toBe(204);
  expect(record).not.toHaveBeenCalled();
});
it('refuses malformed elapsed-time buckets and oversized beacons', async () => {
  const body = {
    event: 'ENGAGED',
    path: '/article/x',
    attribution: { source: 'pinterest' },
    secondsBucket: 1,
  };
  const cookie = { cookie: 'bt_anon=abcdefgh1234' };
  expect((await post(body, cookie)).status).toBe(204);
  expect((await post({ ...body, secondsBucket: 30 }, cookie)).status).toBe(202);
  expect((await post({ ...body, padding: 'x'.repeat(5000) }, cookie)).status).toBe(204);
  expect(record).toHaveBeenCalledOnce();
});
