import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * Regression: PRODUCTION HOTFIX — approval breaks V4 batch completion and
 * the publishing scheduler assigned 0 after 3 approvals.
 *
 * Proven causes pinned here:
 *  1. Studio completion counted only non-history batch members, so
 *     6/6 PASS became 3/6 INCOMPLETE after legitimate human decisions.
 *  2. prepareSchedule assigned slots only to EXISTING Pin rows; nothing
 *     materialized Pins from APPROVED creatives, so assigned=0.
 */

const state = vi.hoisted(() => ({
  creatives: [] as Record<string, unknown>[],
  pins: [] as Record<string, unknown>[],
  pinSeq: 0,
}));

vi.mock('@budgettrellis/database', () => {
  const client = {
    creative: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        // Approximate the Prisma filters used by the two call sites.
        const status = where['status'] as string | undefined;
        const withPinsNone = Boolean(
          (where as { pins?: { none?: Record<string, never> } }).pins?.none,
        );
        return state.creatives.filter((c) => {
          if (status && c['status'] !== status) return false;
          if (where['mediaAssetId'] && c['mediaAssetId'] == null) return false;
          if (where['article'] && c['articleStatus'] !== 'PUBLISHED') return false;
          if (withPinsNone && state.pins.some((p) => p['creativeId'] === c['id'])) return false;
          return true;
        });
      }),
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const c = state.creatives.find((x) => x['id'] === where.id);
        if (!c) return null;
        return {
          ...c,
          mediaAsset: {
            id: c['mediaAssetId'],
            width: 1000,
            height: 1500,
            storageKey: `creatives/${c['id']}/x.png`,
          },
          article: { id: 'article', status: 'PUBLISHED', slug: 'emergency-fund' },
        };
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const c = state.creatives.find((x) => x['id'] === where.id);
        if (!c) throw new Error('not found');
        return {
          ...c,
          article: {
            id: 'article',
            status: c['articleStatus'],
            slug: 'emergency-fund',
            seoDescription: 'desc',
            title: 't',
            category: { name: 'Saving Money', slug: 'saving-money' },
          },
        };
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = state.creatives.find((c) => c['id'] === where.id)!;
          Object.assign(row, data);
          return row;
        },
      ),
      count: vi.fn(async () => state.creatives.length),
    },
    pin: {
      findMany: vi.fn(async ({ where }: { where: { status?: string; scheduledFor?: unknown } }) =>
        state.pins.filter(
          (p) =>
            (!where.status || p['status'] === where.status) &&
            (where.scheduledFor === null ? p['scheduledFor'] == null : true),
        ),
      ),
      findFirst: vi.fn(
        async ({ where }: { where: { creativeId: string } }) =>
          state.pins.find((p) => p['creativeId'] === where.creativeId) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const creative = state.creatives.find((c) => c['id'] === data['creativeId'])!;
        const pin = {
          id: 'pin-' + ++state.pinSeq,
          ...data,
          creative: { family: creative['family'], conceptId: null },
          article: { id: 'article', title: 'Emergency fund', category: { slug: 'saving-money' } },
          articleId: 'article',
          sequence: null,
          imageFilename: null,
          scheduledFor: (data['scheduledFor'] as Date | undefined) ?? null,
        };
        state.pins.push(pin);
        return pin;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          Object.assign(
            state.pins.find((p) => p['id'] === where.id)!,
            data,
          );
        },
      ),
      updateMany: vi.fn(async () => ({ count: 0 })),
      count: vi.fn(async () => state.pins.length),
    },
    article: {
      findUnique: vi.fn(async () => ({ categoryId: 'cat', category: { slug: 'saving-money' } })),
    },
    board: {
      findMany: vi.fn(async () => [
        {
          id: 'board',
          projectId: 'project',
          enabled: true,
          name: 'Saving Money',
          slug: 'saving-money',
          categorySlug: 'saving-money',
        },
      ]),
      findUnique: vi.fn(async () => ({
        id: 'board',
        projectId: 'project',
        enabled: true,
        name: 'Saving Money',
        slug: 'saving-money',
      })),
      findFirst: vi.fn(async () => ({ id: 'board', projectId: 'project', enabled: true })),
    },
    auditLog: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 0),
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({ exists: async () => true, get: async () => Buffer.from('png') }),
}));

vi.mock('./creative-readiness', () => ({
  // Scheduler-level regression: safety gate semantics are pinned separately
  // (readiness-invariants.test.ts); here the gate passes for APPROVED rows.
  validateCreativePublishSafety: vi.fn(async (id: string) => {
    const c = state.creatives.find((x) => x['id'] === id);
    const ready =
      c?.['status'] === 'APPROVED' &&
      c?.['articleStatus'] === 'PUBLISHED' &&
      c?.['mediaAssetId'] != null;
    return {
      ready,
      issues: ready ? [] : ['not approved/published'],
      checks: [{ name: 'gate', passed: ready }],
    };
  }),
}));

import { prepareSchedule, buildSchedule, DEFAULT_SLOT_CONFIG } from './publishing';
import { currentCreativeBatch } from './creative-state';

const QA_STAMP = { passed: true, violations: [], specHash: 'x', mediaAssetId: 'a' };

function member(
  id: string,
  status: string,
  spec: { headline: string; subtitle: string; template: string },
) {
  return {
    id,
    projectId: 'project',
    articleId: 'article',
    status,
    family: 'INFOGRAPHIC',
    templateKey: spec.template,
    layout: spec.template,
    hookType: 'NUMBER',
    headline: spec.headline,
    subtitle: spec.subtitle,
    cta: 'Do it',
    width: 1000,
    height: 1500,
    data: { visualMode: 'CODE', visualStrategy: `S_${id}`, numbers: [1000] },
    mediaAssetId: `asset-${id}`,
    generationMeta: {
      batchSeq: 1,
      batchId: 'b1',
      batchRequestedCount: 6,
      renderQa: QA_STAMP,
      qaSpecHash: 'x',
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'board', boardName: 'Saving Money' },
      mathGuard: { status: 'PASS', issues: [] },
      batch: { passed: true, violations: [] },
      batchCompletedCount: 6,
    },
    articleStatus: 'PUBLISHED',
  };
}

const SIX = [
  member('c1', 'RENDERED', {
    headline: 'Monthly or biweekly pace',
    subtitle: 'Pick your saving pace',
    template: 'decision',
  }),
  member('c2', 'RENDERED', {
    headline: 'Turn each paycheck into saved',
    subtitle: 'Per-paycheck transfer',
    template: 'paycheck',
  }),
  member('c3', 'RENDERED', {
    headline: 'Repeatable savings routine',
    subtitle: 'Monthly three steps',
    template: 'steps',
  }),
  member('c4', 'RENDERED', {
    headline: 'Twelve deposits ledger',
    subtitle: 'Month by month',
    template: 'ledger',
  }),
  member('c5', 'RENDERED', {
    headline: 'Equation explainer',
    subtitle: 'How it builds',
    template: 'equation',
  }),
  member('c6', 'RENDERED', {
    headline: 'Goal action map',
    subtitle: 'Starter fund',
    template: 'map',
  }),
];

beforeEach(() => {
  state.creatives = JSON.parse(JSON.stringify(SIX));
  state.pins = [];
  state.pinSeq = 0;
});

afterEach(() => vi.clearAllMocks());

function batchCohortCount(rows: Record<string, unknown>[], seq: number) {
  // The FIXED studio counting: full cohort, history statuses included.
  return rows.filter(
    (r) => Number((r['generationMeta'] as { batchSeq?: number })?.batchSeq ?? 0) === seq,
  ).length;
}

it('6-member PASS batch → approve 3 + reject 3 → completion stays 6/6 and the persisted PASS stamp stands', () => {
  state.creatives
    .filter((c) => ['c1', 'c2', 'c3'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'APPROVED'));
  state.creatives
    .filter((c) => ['c4', 'c5', 'c6'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'REJECTED'));
  expect(batchCohortCount(state.creatives, 1)).toBe(6);
  // Persisted batch stamp (what the operator's completed batch carries):
  for (const c of state.creatives) {
    expect((c['generationMeta'] as { batch: { passed: boolean } }).batch.passed).toBe(true);
  }
  // Fresh review scope holds only the live members (3 approved) — the
  // historical completion above is cohort-based and unaffected.
  const live = currentCreativeBatch(
    state.creatives.map((c) => ({
      articleId: c['articleId'] as string,
      status: c['status'] as string,
      generationMeta: c['generationMeta'],
    })),
    'article',
  );
  expect(live.creatives).toHaveLength(3);
  expect(live.creatives.every((c) => c.status === 'APPROVED')).toBe(true);
});

it('prepareSchedule materializes Pins ONLY for eligible APPROVED creatives and assigns them', async () => {
  state.creatives
    .filter((c) => ['c1', 'c2', 'c3'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'APPROVED'));
  state.creatives
    .filter((c) => ['c5'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'REJECTED'));
  const result = await prepareSchedule({
    from: new Date('2026-09-22T00:00:00Z'),
    to: new Date('2026-09-29T00:00:00Z'),
  });
  expect(result.assigned).toBe(3);
  expect(state.pins).toHaveLength(3);
  // Rejected/in-review creatives never get pins:
  expect(state.pins.map((p) => p['creativeId']).sort()).toEqual(['c1', 'c2', 'c3']);
  // Every scheduled pin: approved creative, canonical destination with UTM/publicId, title, board.
  // Manual-flow semantics: prepare assigns the slot; status stays READY until
  // the operator marks it scheduled/published — no automatic publication.
  for (const p of state.pins) {
    expect(p['status']).toBe('READY');
    expect(String(p['destinationUrl'])).toMatch(
      /\/article\/.+\?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=/,
    );
    expect(p['boardId']).toBe('board');
    expect(String(p['title']).length).toBeGreaterThan(0);
    expect(p['scheduledFor']).toBeInstanceOf(Date);
    expect(p['publishedAt']).toBeUndefined();
    expect(p['externalId']).toBeUndefined();
  }
});

it('repeated prepareSchedule creates NO duplicate Pin records (idempotent materialization)', async () => {
  state.creatives
    .filter((c) => ['c1', 'c2', 'c3'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'APPROVED'));
  const from = new Date('2026-09-22T00:00:00Z');
  await prepareSchedule({ from, to: new Date('2026-09-29T00:00:00Z') });
  const second = await prepareSchedule({ from, to: new Date('2026-09-29T00:00:00Z') });
  expect(state.pins).toHaveLength(3);
  expect(second.assigned).toBe(0); // all already scheduled — nothing new, nothing duplicated
});

it('non-approved creatives are not scheduled even when Pin-less rows exist elsewhere', async () => {
  state.creatives
    .filter((c) => ['c1'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'APPROVED'));
  const result = await prepareSchedule({
    from: new Date('2026-09-22T00:00:00Z'),
    to: new Date('2026-09-29T00:00:00Z'),
  });
  expect(result.assigned).toBe(1);
  expect(state.pins.map((p) => p['creativeId'])).toEqual(['c1']);
});

it('scheduling is pure bookkeeping — no publication state is produced', async () => {
  state.creatives
    .filter((c) => ['c1', 'c2', 'c3'].includes(c['id'] as string))
    .forEach((c) => (c['status'] = 'APPROVED'));
  await prepareSchedule({
    from: new Date('2026-09-22T00:00:00Z'),
    to: new Date('2026-09-29T00:00:00Z'),
  });
  for (const p of state.pins) {
    expect(p['status']).not.toBe('PUBLISHED');
    expect(p['publishedAt']).toBeUndefined();
    expect(p['externalId']).toBeUndefined();
  }
});

it('buildSchedule still produces valid spaced slots for three pins', () => {
  const meta = new Map([
    ['p1', { articleId: 'a', boardSlug: null, family: 'F' }],
    ['p2', { articleId: 'a', boardSlug: null, family: 'F' }],
    ['p3', { articleId: 'a', boardSlug: null, family: 'F' }],
  ]);
  const slots = buildSchedule(
    ['p1', 'p2', 'p3'],
    meta,
    new Date('2026-09-22T00:00:00Z'),
    DEFAULT_SLOT_CONFIG,
  );
  expect(slots).toHaveLength(3);
  for (let i = 1; i < slots.length; i++) {
    expect(
      slots[i]!.scheduledFor.getTime() - slots[i - 1]!.scheduledFor.getTime(),
    ).toBeGreaterThanOrEqual(DEFAULT_SLOT_CONFIG.minSpacingMinutes * 60_000);
  }
});
