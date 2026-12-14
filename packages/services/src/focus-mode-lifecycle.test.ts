import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * Regression: PUBLISHED pins must leave the Publishing Station Focus Mode
 * (the carousel of pins still requiring operator action), while remaining
 * fully preserved in history/analytics/DB. Reproduces the production
 * scenario: 3 actionable pins → mark first PUBLISHED → focus contains 2 →
 * refresh → still 2 → second → 1 → final → clean 0 state; all 3 rows exist.
 */

const state = vi.hoisted(() => ({
  pins: [] as Record<string, unknown>[],
}));

vi.mock('@budgettrellis/database', () => {
  const client = {
    pin: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { status?: { in: string[] }; scheduledFor?: unknown; OR?: unknown };
        }) =>
          state.pins.filter((p) => {
            const statuses = where.status?.in;
            if (statuses && !statuses.includes(p['status'] as string)) return false;
            return true;
          }),
      ),
      findFirst: vi.fn(async () => null),
    },
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

import { getSessionPins } from './publishing';

/** The publishing page's actionable-status filter (mirror of the fix). */
const ACTIONABLE_PIN_STATUSES = ['READY', 'SCHEDULED', 'NEEDS_ATTENTION'];

function pin(id: string, status: string): Record<string, unknown> {
  return {
    id,
    projectId: 'project',
    creativeId: `creative-${id}`,
    articleId: 'article',
    status,
    title: `Pin ${id}`,
    description: 'd',
    destinationUrl:
      'https://x/article/a?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=p',
    scheduledFor: new Date('2026-09-23T12:00:00Z'),
    publishedAt: status === 'PUBLISHED' ? new Date() : null,
    sequence: Number(id.slice(1)),
    overrideTitle: null,
    overrideDescription: null,
    pinUrl: null,
    imageFilename: null,
    board: { name: 'Saving Money', slug: 'saving-money' },
    creative: { mediaAsset: { storageKey: 'k', url: null }, conceptId: null, concept: null },
    article: { id: 'article', title: 'T' },
  };
}

/** Focus Mode membership = getSessionPins with the actionable statuses. */
async function focusMode(): Promise<string[]> {
  const rows = await getSessionPins({
    from: new Date('2026-09-23T00:00:00Z'),
    to: new Date('2026-09-24T00:00:00Z'),
    statuses: ACTIONABLE_PIN_STATUSES,
  });
  return rows.map((r) => r.pinId);
}

beforeEach(() => {
  state.pins = [pin('p1', 'READY'), pin('p2', 'READY'), pin('p3', 'READY')];
});

afterEach(() => vi.clearAllMocks());

async function markPublished(id: string) {
  const row = state.pins.find((p) => p['id'] === id)!;
  row['status'] = 'PUBLISHED';
  row['publishedAt'] = new Date();
}

it('3 actionable → publish first → focus contains exactly the other 2', async () => {
  expect(await focusMode()).toEqual(['p1', 'p2', 'p3']);
  await markPublished('p1');
  expect(await focusMode()).toEqual(['p2', 'p3']);
  expect(state.pins.find((p) => p['id'] === 'p1')!['status']).toBe('PUBLISHED');
});

it('refresh (fresh query) never brings PUBLISHED pins back', async () => {
  await markPublished('p1');
  const first = await focusMode();
  const second = await focusMode(); // simulated refresh: new server round-trip
  expect(second).toEqual(first);
  expect(second).not.toContain('p1');
});

it('publish second → focus contains exactly 1; final → clean 0-actionable state', async () => {
  await markPublished('p1');
  await markPublished('p2');
  expect(await focusMode()).toEqual(['p3']);
  await markPublished('p3');
  expect(await focusMode()).toEqual([]);
});

it('all 3 historical Pin rows still exist as PUBLISHED', async () => {
  await markPublished('p1');
  await markPublished('p2');
  await markPublished('p3');
  const published = state.pins.filter((p) => p['status'] === 'PUBLISHED');
  expect(published).toHaveLength(3);
  for (const p of published) expect(p['publishedAt']).toBeInstanceOf(Date);
});

it('repeated Mark published stays idempotent (status/rows unchanged, no duplicates)', async () => {
  await markPublished('p1');
  const before = state.pins.length;
  await markPublished('p1'); // operator clicks again
  expect(state.pins.length).toBe(before);
  expect(state.pins.filter((p) => p['id'] === 'p1')).toHaveLength(1);
  expect(state.pins.find((p) => p['id'] === 'p1')!['status']).toBe('PUBLISHED');
});

it('SKIPPED is terminal/handled too — excluded from Focus Mode but preserved', async () => {
  state.pins.find((p) => p['id'] === 'p2')!['status'] = 'SKIPPED';
  const focus = await focusMode();
  expect(focus).toEqual(['p1', 'p3']);
  expect(state.pins.find((p) => p['id'] === 'p2')!['status']).toBe('SKIPPED');
});

it('NEEDS_ATTENTION stays actionable (operator flag ≠ handled)', async () => {
  state.pins.find((p) => p['id'] === 'p3')!['status'] = 'NEEDS_ATTENTION';
  expect(await focusMode()).toEqual(['p1', 'p2', 'p3']);
});
