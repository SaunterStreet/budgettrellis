import { beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@budgettrellis/database';
import { creativeHash } from '@budgettrellis/creative-engine';
import { specFromRow } from '../creative-state';
import { validateCreativePublishSafety } from '../creative-readiness';
import {
  restampPhotoSuccessorQa,
  stampSuccessorQaCurrent,
  verifySuccessorRenderCurrency,
} from './photo-successor';

/**
 * Regression: the V4.2 PHOTO successor repair committed successors whose QA
 * stamps certified neither the successor spec nor the final asset (it spread
 * the PARENT's qaSpecHash and stamped renderQa before the asset existed).
 * Approval correctly blocked with current-spec-qa / current-render-qa. These
 * tests pin the corrected ordering — stamps derived from the PERSISTED final
 * row inside the transaction — and prove the approval dry-run turns ELIGIBLE
 * while genuinely stale specs / mismatched assets still hard-FAIL.
 */

const PNG_BYTES = Buffer.from('fake-but-deterministic-successor-png-bytes');
const PNG_SHA = createHash('sha256').update(PNG_BYTES).digest('hex');

interface Row {
  [k: string]: unknown;
  id: string;
  generationMeta: Record<string, unknown>;
  pins?: unknown[];
}

const state = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  files: new Map<string, Buffer>(),
  audit: [] as { action: string; entityId: string }[],
}));

function dbClient() {
  return {
    creative: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => state.rows.get(where.id) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if ('articleId' in where)
          return [...state.rows.values()].filter((r) => r['articleId'] === where['articleId']);
        return [...state.rows.values()].filter((r) => r['id'] !== where['id']);
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, pins: [] } as unknown as Row;
        state.rows.set(String(data['id']), row);
        return row;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = state.rows.get(where.id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return row;
        },
      ),
    },
    pin: { findFirst: vi.fn(async () => null) },
    board: { findMany: vi.fn(async () => [{ id: 'board', projectId: 'project', enabled: true }]) },
    auditLog: {
      create: vi.fn(async ({ data }: { data: { action: string; entityId: string } }) => {
        state.audit.push(data);
        return data;
      }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(dbClient())),
    $executeRaw: vi.fn(async () => []),
    $queryRaw: vi.fn(async () => []),
  };
}

const storage = {
  exists: async (key: string) => state.files.has(key),
  get: async (key: string) => {
    const b = state.files.get(key);
    if (!b) throw new Error('missing');
    return b;
  },
};

/** A committed V4.2 successor exactly as the DEFECTIVE repair left it. */
function makeSuccessorRow(): Row {
  const meta: Record<string, unknown> = {
    batchSeq: 2,
    palette: 'espresso',
    mathGuard: { status: 'PASS', issues: [] },
    // The defect: render QA verdict WITHOUT spec/asset binding...
    renderQa: { passed: true, photo: true, metrics: { minFontPx: 20, bodyFontPx: 44 } },
    // ...and the PARENT's spec hash inherited via the meta spread.
    qaSpecHash: 'ed301b9d979e3e247c154ae1a1402d450815ed6d3bdef6f3adcfa75de2dc707b',
    similarity: { state: 'UNIQUE', score: 0.3, layers: {}, closestId: null },
    board: { boardId: 'board', boardName: 'Sinking Funds' },
    direction: { promise: null },
    successorOf: 'parent-1',
    photo: {
      layout: 'PHOTO_FLOW',
      layoutVersion: 'photo-info@1',
      finalSha: PNG_SHA,
      identity: 'photo:photo@1:x',
      sourceReused: true,
    },
    photoInfo: { layout: 'PHOTO_FLOW', module: 'flow', moduleCount: 4, version: 'photo-info@1' },
    batch: { passed: true, violations: [] },
  };
  const row: Row = {
    id: 'successor-1',
    projectId: 'project',
    articleId: 'article-1',
    conceptId: 'concept-1',
    mediaAssetId: 'asset-1',
    status: 'RENDERED',
    family: 'INFOGRAPHIC',
    hookType: 'NUMBER',
    templateKey: 'number-hook.giant-number',
    layout: 'PHOTO_FLOW',
    headline: 'Route each paycheck to the yearly goal',
    subtitle: 'One small transfer every payday keeps the fund growing',
    cta: 'See the paycheck plan',
    data: {
      visualMode: 'PHOTO',
      visualStrategy: 'PHOTO_FLOW',
      density: 'HIGH',
      bigValue: 1000,
      numbers: [1000],
    },
    generationMeta: meta,
    pins: [],
    article: {
      id: 'article-1',
      status: 'PUBLISHED',
      slug: 'sinking-fund',
      title: 'How to Build a $1,000 Emergency Fund Without Feeling Broke',
      content: {
        blocks: [
          {
            type: 'example',
            check: { kind: 'savings-goal', inputs: { goalDollars: 1000, months: 12 } },
          },
        ],
      },
    },
    mediaAsset: {
      id: 'asset-1',
      width: 1000,
      height: 1500,
      storageKey: 'creatives/successor-1/final.png',
    },
  };
  row['contentHash'] = creativeHash(specFromRow(row as never));
  return row;
}

function seed() {
  state.rows.clear();
  state.files.clear();
  state.audit.length = 0;
  state.rows.set('successor-1', makeSuccessorRow());
  state.rows.set('parent-1', {
    id: 'parent-1',
    articleId: 'article-1',
    status: 'SUPERSEDED',
    headline: 'old',
    subtitle: 'old',
    cta: 'old',
    family: 'INFOGRAPHIC',
    hookType: 'NUMBER',
    templateKey: 'number-hook.giant-number',
    layout: 'PHOTO_HERO',
    data: {},
    generationMeta: { batchSeq: 2 },
    pins: [],
  } as Row);
  state.files.set('creatives/successor-1/final.png', PNG_BYTES);
}

const ctx = () => ({ db: dbClient() as never as PrismaClient, storage });

beforeEach(seed);

it('reproduces the defect: unstamped successor fails current-spec-qa and current-render-qa', async () => {
  const result = await validateCreativePublishSafety('successor-1', true, {
    db: ctx().db,
    renderFileExists: (key) => state.files.has(key),
  });
  const byName = Object.fromEntries(result.checks.map((c) => [c.name, c]));
  expect(byName['current-spec-qa']?.passed).toBe(false);
  expect(byName['current-render-qa']?.passed).toBe(false);
  expect(result.ready).toBe(false);
});

it('full chain: repair → persisted → verified identity → restamp → approval dry-run ELIGIBLE', async () => {
  const currency = await verifySuccessorRenderCurrency('successor-1', ctx());
  expect(currency).toMatchObject({ ok: true, alreadyCurrent: false });

  const restamp = await restampPhotoSuccessorQa('successor-1', ctx());
  expect(restamp).toMatchObject({ ok: true, action: 'RESTAMPED' });

  const row = state.rows.get('successor-1')!;
  const authoritative = creativeHash(specFromRow(row as never));
  const meta = row.generationMeta;
  // QA stamp certifies the exact persisted final spec...
  expect(meta['qaSpecHash']).toBe(authoritative);
  // ...render stamp certifies that spec AND the exact final asset...
  expect(meta['renderQa']).toMatchObject({
    specHash: authoritative,
    mediaAssetId: 'asset-1',
    passed: true,
    photo: true,
  });
  // ...nothing else about the row changed (spec identity + PNG preserved).
  expect(row['contentHash']).toBe(authoritative);
  expect(state.audit).toContainEqual(
    expect.objectContaining({
      action: 'creative.photo.successor_qa_restamp',
      entityId: 'successor-1',
    }),
  );
  expect(
    createHash('sha256').update(state.files.get('creatives/successor-1/final.png')!).digest('hex'),
  ).toBe(PNG_SHA);

  const dryRun = await validateCreativePublishSafety('successor-1', true, {
    db: ctx().db,
    renderFileExists: (key) => state.files.has(key),
  });
  const byName = Object.fromEntries(dryRun.checks.map((c) => [c.name, c]));
  expect(byName['current-spec-qa']?.passed).toBe(true);
  expect(byName['current-render-qa']?.passed).toBe(true);
  expect(dryRun.ready).toBe(true);
  expect(dryRun.issues).toEqual([]);
});

it('restamp is idempotent: an already-current successor is not touched again', async () => {
  await restampPhotoSuccessorQa('successor-1', ctx());
  const auditsBefore = state.audit.length;
  const second = await restampPhotoSuccessorQa('successor-1', ctx());
  expect(second).toMatchObject({ ok: true, action: 'ALREADY_CURRENT' });
  expect(state.audit.length).toBe(auditsBefore);
});

it('a genuinely stale spec still FAILS the gates and restamp refuses to whitewash it', async () => {
  await restampPhotoSuccessorQa('successor-1', ctx());
  // Spec edited AFTER QA (no re-QA) — contentHash no longer matches the row.
  const row = state.rows.get('successor-1')!;
  row['headline'] = 'Edited after QA without re-running it';
  const dryRun = await validateCreativePublishSafety('successor-1', true, {
    db: ctx().db,
    renderFileExists: (key) => state.files.has(key),
  });
  const byName = Object.fromEntries(dryRun.checks.map((c) => [c.name, c]));
  expect(byName['current-spec-qa']?.passed).toBe(false);
  expect(byName['current-render-qa']?.passed).toBe(false);
  expect(dryRun.ready).toBe(false);

  const refusal = await restampPhotoSuccessorQa('successor-1', ctx());
  expect(refusal).toMatchObject({ ok: false, reason: 'SPEC_IDENTITY_MISMATCH' });
});

it('a genuinely mismatched asset still FAILS the gates', async () => {
  await restampPhotoSuccessorQa('successor-1', ctx());
  // The stamp certifies a foreign asset (e.g. asset swapped after QA).
  const row = state.rows.get('successor-1')!;
  (row.generationMeta['renderQa'] as Record<string, unknown>)['mediaAssetId'] = 'asset-other';
  const dryRun = await validateCreativePublishSafety('successor-1', true, {
    db: ctx().db,
    renderFileExists: (key) => state.files.has(key),
  });
  const byName = Object.fromEntries(dryRun.checks.map((c) => [c.name, c]));
  expect(byName['current-render-qa']?.passed).toBe(false);
  expect(dryRun.ready).toBe(false);
});

it('restamp refuses when the row points at bytes that are not the certified PNG', async () => {
  const row = state.rows.get('successor-1')!;
  row['mediaAssetId'] = 'asset-2';
  (row['mediaAsset'] as Record<string, unknown>)['id'] = 'asset-2';
  (row['mediaAsset'] as Record<string, unknown>)['storageKey'] = 'creatives/successor-1/other.png';
  state.files.set('creatives/successor-1/other.png', Buffer.from('different bytes entirely'));
  const refusal = await restampPhotoSuccessorQa('successor-1', ctx());
  expect(refusal).toMatchObject({ ok: false, reason: 'PNG_BYTES_MISMATCH' });
});

it('restamp refuses pinned creatives and failed original renders', async () => {
  (state.rows.get('successor-1')!['pins'] as unknown[]).push({ id: 'pin-1' });
  await expect(restampPhotoSuccessorQa('successor-1', ctx())).resolves.toMatchObject({
    ok: false,
    reason: 'PINS_PRESENT',
  });

  seed();
  (state.rows.get('successor-1')!.generationMeta['renderQa'] as Record<string, unknown>)['passed'] =
    false;
  await expect(restampPhotoSuccessorQa('successor-1', ctx())).resolves.toMatchObject({
    ok: false,
    reason: 'RENDER_QA_NOT_PASSED',
  });
});

it('fresh-commit stamping is derived from the persisted row inside the transaction (ordering regression)', async () => {
  // Simulate the corrected repair commit: the row is persisted first (with
  // inherited stale stamps), then stamped from the read-back row.
  const tx = dbClient() as never as Prisma.TransactionClient;
  await tx.creative.create({
    data: {
      id: 'successor-2',
      projectId: 'project',
      articleId: 'article-1',
      mediaAssetId: 'asset-9',
      status: 'RENDERED',
      family: 'INFOGRAPHIC',
      hookType: 'NUMBER',
      templateKey: 'number-hook.giant-number',
      layout: 'PHOTO_LEDGER',
      headline: 'A tiny monthly ledger',
      subtitle: 'Twelve rows to a fully funded year',
      cta: 'See the ledger',
      data: { visualMode: 'PHOTO', density: 'HIGH' },
      contentHash: '',
      generationMeta: {
        palette: 'sage',
        renderQa: { passed: true, photo: true },
        qaSpecHash: 'parent-stale-hash',
      },
    },
  });
  const persisted = state.rows.get('successor-2')!;
  persisted['contentHash'] = creativeHash(specFromRow(persisted as never));
  const stamp = await stampSuccessorQaCurrent(tx, 'successor-2');
  const authoritative = creativeHash(specFromRow(persisted as never));
  expect(stamp).toMatchObject({
    specHash: authoritative,
    qaSpecHash: authoritative,
    mediaAssetId: 'asset-9',
  });
  const meta = state.rows.get('successor-2')!.generationMeta;
  expect(meta['qaSpecHash']).toBe(authoritative);
  expect(meta['renderQa']).toMatchObject({
    specHash: authoritative,
    mediaAssetId: 'asset-9',
    passed: true,
    photo: true,
  });

  // An internally inconsistent row (contentHash ≠ persisted spec) is refused.
  const tampered = state.rows.get('successor-2')!;
  tampered['contentHash'] = 'deadbeef';
  await expect(stampSuccessorQaCurrent(tx, 'successor-2')).rejects.toThrow(
    'SPEC_IDENTITY_MISMATCH',
  );
});
