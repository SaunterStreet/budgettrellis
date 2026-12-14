import { beforeEach, describe, expect, it, vi } from 'vitest';
import { promisedSource } from '../../../content-engine/src/fixtures/reader-promise/helpers';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { compilePlanSelection } from '../../../content-engine/src/content-plan';
const f = promisedSource(
  { title: '3 Household Checks', primaryKeyword: 'household checklist' },
  ['Check household billing dates.', 'List household payments due.', 'Schedule household bills.'],
  [
    {
      heading: 'Household food checklist',
      points: [
        'Open household pantry containers.',
        'Remove expired household ingredients.',
        'Write a household grocery inventory.',
      ],
      blockTypes: ['list'],
    },
    {
      heading: 'Household document checklist',
      points: [
        'Group household insurance records.',
        'Review household document expiry.',
        'Save household paperwork securely.',
      ],
      blockTypes: ['list'],
    },
  ],
);
f.context.brief.utilityPlan!.sourceSections = [0, 1, 2];
const sealed = compilePlanSelection(
  { objectIds: buildPlanningCatalog(f.context, 5).entries.map((e) => e.id) },
  f.context,
  { catalogSemantics: 5 },
);
const fixture = {
  id: sealed.owner.articleId,
  title: sealed.topicTitle,
  content: {
    contentPlan: sealed,
    blocks: sealed.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
  },
};
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import { buildArtifactSpec } from '../../../creative-engine/src/artifact/spec';
import { creativeHash } from '@budgettrellis/creative-engine';
const mocks = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  put: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@budgettrellis/database', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDb: () => mocks.db,
}));
vi.mock('@budgettrellis/shared', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getStorage: () => ({
    put: mocks.put,
    delete: mocks.remove,
    publicUrl: (key: string) => '/media/' + key,
  }),
}));
import { generateArtifactBatch } from './artifact-batch';

function setup(
  options: {
    stale?: boolean;
    empty?: boolean;
    prior?: boolean;
    liveRace?: boolean;
    /** A REJECTED tombstone carrying this content hash (operator history). */
    tombstoneHash?: string;
    /** A LIVE creative carrying this content hash (concurrent duplicate). */
    liveDuplicateHash?: string;
  } = {},
) {
  const article = {
    ...fixture,
    projectId: 'project',
    ...(options.empty ? { content: { blocks: [] } } : {}),
  };
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => []),
    article: {
      findUniqueOrThrow: vi.fn(async () =>
        options.stale ? { ...article, title: 'Changed article revision' } : article,
      ),
    },
    creative: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            projectId?: string;
            articleId?: string;
            contentHash?: { in: string[] };
            status?: { notIn: string[] };
          };
        }) => {
          if (where.articleId) return [];
          if (where.contentHash) {
            // Faithful Postgres emulation: hash match + status filter.
            const rows = [
              ...(options.tombstoneHash && where.contentHash.in.includes(options.tombstoneHash)
                ? [{ id: 'rejected-pin', status: 'REJECTED', contentHash: options.tombstoneHash }]
                : []),
              ...(options.liveDuplicateHash &&
              where.contentHash.in.includes(options.liveDuplicateHash)
                ? [
                    {
                      id: 'live-duplicate',
                      status: 'RENDERED',
                      contentHash: options.liveDuplicateHash,
                    },
                  ]
                : []),
            ];
            return where.status?.notIn
              ? rows.filter((row) => !where.status!.notIn.includes(row.status))
              : rows;
          }
          if (options.liveRace && where.projectId)
            return [
              {
                id: 'concurrent-artifact',
                status: 'RENDERED',
                ...buildArtifactSpec(
                  extractVisualArtifacts(fixture).find((a) => a.kind === 'ACTION_CHECKLIST')!,
                  fixture,
                ),
              },
            ];
          return [];
        },
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
    board: { findMany: vi.fn(async () => [{ id: 'board' }]) },
    mediaAsset: { create: vi.fn(async () => ({ id: 'asset' })) },
  };
  const findMany = vi.fn(async () =>
    options.prior
      ? [
          {
            id: 'already-created',
            templateKey: 'artifact@1',
            family: 'CALCULATOR',
            headline: 'Existing',
            generationMeta: {
              artifactSelection: {
                version: 'artifact-selection@1',
                outcome: 'SELECTED_FOR_REVIEW',
                considered: 1,
                rendered: 1,
                selected: 1,
                maxFinals: 3,
                rejected: [],
              },
            },
          },
        ]
      : [],
  );
  mocks.db = {
    article: {
      findUniqueOrThrow: vi.fn(async () => article),
      findUnique: vi.fn(async () => ({ category: null })),
    },
    board: {
      findMany: vi.fn(async () => [
        { id: 'board', name: 'Savings', slug: 'savings', keywords: [] },
      ]),
    },
    creative: { findMany },
    mediaAsset: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { tx, findMany };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.put.mockReset();
  mocks.put.mockImplementation(async (key: string, bytes: Buffer) => ({
    key,
    bytes: bytes.length,
  }));
  mocks.remove.mockResolvedValue(undefined);
});
describe('artifact short final commit', () => {
  it('commits a material portfolio of the same complete central utility with durable distinct public/hash identities', async () => {
    const { tx } = setup();
    const result = await generateArtifactBatch(
      fixture.id,
      'portfolio-request',
      undefined,
      'ARTIFACT_PORTFOLIO',
    );
    const created = result.created as unknown as {
      publicId: string;
      contentHash: string;
      generationMeta: unknown;
    }[];
    expect(result.created.length).toBeGreaterThanOrEqual(2);
    expect(result.artifactSelection.version).toBe('artifact-portfolio@1');
    expect(new Set(created.map((c) => c.publicId)).size).toBe(result.created.length);
    expect(new Set(created.map((c) => c.contentHash)).size).toBe(result.created.length);
    const metas = created.map(
      (c) =>
        c.generationMeta as {
          portfolio: { utilityId: string; sourceSeal: string; materialKey: string };
          batchId: string;
          batchCompletedCount: number;
        },
    );
    expect(new Set(metas.map((m) => m.portfolio.utilityId)).size).toBe(1);
    expect(new Set(metas.map((m) => m.portfolio.sourceSeal)).size).toBe(1);
    expect(new Set(metas.map((m) => m.batchId)).size).toBe(1);
    expect(new Set(metas.map((m) => m.portfolio.materialKey)).size).toBe(result.created.length);
    expect(metas.every((m) => m.batchCompletedCount === result.created.length)).toBe(true);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
  });
  it('portfolio source staleness aborts the entire cohort and cleans only owned render files', async () => {
    const { tx } = setup({ stale: true });
    await expect(
      generateArtifactBatch(fixture.id, 'stale-portfolio-request', undefined, 'ARTIFACT_PORTFOLIO'),
    ).rejects.toThrow('STALE_STATE: article source');
    expect(tx.creative.create).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledTimes(mocks.put.mock.calls.length);
  });
  it('creates the pending-review members through tx only, without superseding previous rows or enqueuing paid work', async () => {
    const { tx } = setup();
    const result = await generateArtifactBatch(fixture.id, 'artifact-request');
    expect(result.created).toHaveLength(1);
    expect(tx.creative.create).toHaveBeenCalledTimes(1);
    expect(tx.mediaAsset.create).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    for (const [arg] of tx.creative.create.mock.calls) {
      expect(arg.data.status).toBe('RENDERED');
      const meta = arg.data.generationMeta as Record<string, unknown>;
      expect(meta.batchCompletedCount).toBe(1);
      expect(meta.batchRequestedCount).toBe(1);
      expect(meta.artifactRequestId).toBe('artifact-request');
      expect((meta.board as { boardId: string }).boardId).toBe('board');
    }
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it('stale article wins after rendering: creates no rows and removes only owned candidate files', async () => {
    const { tx } = setup({ stale: true });
    await expect(generateArtifactBatch(fixture.id, 'stale-artifact-request')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.creative.create).not.toHaveBeenCalled();
    expect(tx.mediaAsset.create).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
  it('fresh live occupancy changed during rendering fails stale without creating a duplicate', async () => {
    const { tx } = setup({ liveRace: true });
    await expect(generateArtifactBatch(fixture.id, 'live-race-artifact-request')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.creative.create).not.toHaveBeenCalled();
    expect(tx.mediaAsset.create).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
  it('cleans the owned candidate key when storage fails and preserves the error', async () => {
    setup();
    const failure = new Error('storage put failed');
    mocks.put.mockRejectedValueOnce(failure);
    await expect(generateArtifactBatch(fixture.id, 'put-failure')).rejects.toBe(failure);
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
    expect(mocks.remove.mock.calls.map((c) => c[0])).toEqual(mocks.put.mock.calls.map((c) => c[0]));
  });
  it('cleans unreferenced staged files after transaction rollback without masking its error', async () => {
    const { tx } = setup();
    const failure = new Error('transaction rejected');
    tx.creative.create.mockRejectedValueOnce(failure);
    mocks.remove.mockRejectedValueOnce(new Error('cleanup unavailable'));
    await expect(generateArtifactBatch(fixture.id, 'tx-failure')).rejects.toBe(failure);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
  it('ambiguous commit preserves referenced assets and removes only proven unreferenced keys', async () => {
    setup();
    const failure = new Error('commit acknowledgement lost');
    mocks.db.$transaction = vi.fn(async () => {
      throw failure;
    });
    mocks.db.mediaAsset = {
      findMany: vi.fn(async ({ where }: { where: { storageKey: { in: string[] } } }) => [
        { storageKey: where.storageKey.in[0] },
      ]),
    };
    await expect(generateArtifactBatch(fixture.id, 'ack-failure')).rejects.toBe(failure);
    expect(mocks.put).toHaveBeenCalledTimes(1);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it('unverifiable commit retains staged files for recovery', async () => {
    setup();
    const failure = new Error('database unavailable');
    mocks.db.$transaction = vi.fn(async () => {
      throw failure;
    });
    mocks.db.mediaAsset = {
      findMany: vi.fn(async () => {
        throw failure;
      }),
    };
    await expect(generateArtifactBatch(fixture.id, 'unverifiable-failure')).rejects.toBe(failure);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it('a board disabled after recommendation cannot be attached at commit', async () => {
    const { tx } = setup();
    tx.board.findMany.mockResolvedValueOnce([]);
    await expect(generateArtifactBatch(fixture.id, 'board-disabled')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.creative.create).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
  it('empty success touches neither storage nor transaction', async () => {
    setup({ empty: true });
    const result = await generateArtifactBatch(fixture.id, 'empty-artifact-request');
    expect(result.created).toEqual([]);
    expect(result.summary).toContain('No qualified artifact output');
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
  });
  it('concurrent idempotent commit returns its original counts and cleanup failures do not undo success', async () => {
    setup();
    const report = {
      version: 'artifact-selection@1',
      outcome: 'SELECTED_FOR_REVIEW',
      considered: 1,
      rendered: 1,
      selected: 1,
      maxFinals: 3,
      rejected: [],
    };
    mocks.db.$transaction = vi.fn(async () => ({
      created: [{ id: 'concurrently-created', generationMeta: { artifactSelection: report } }],
      stale: false,
    }));
    mocks.remove.mockRejectedValue(new Error('cleanup unavailable'));
    const result = await generateArtifactBatch(fixture.id, 'concurrent-request');
    expect(result.created).toHaveLength(1);
    expect(result.artifactSelection).toEqual(report);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });

  it('the exact production incident: an operator-rejected tombstone with an identical hash does not invalidate a fresh run', async () => {
    // Production job cmun48wi2: the operator rejected the previous pending
    // pin, re-ran Find useful pins, and the commit's duplicate-content guard
    // matched the REJECTED row's byte-identical contentHash. A tombstone is
    // operator history, not concurrent state — the rerun must commit.
    const rejectedHash = creativeHash(
      buildArtifactSpec(
        extractVisualArtifacts(fixture).find((a) => a.kind === 'ACTION_CHECKLIST')!,
        fixture,
      ),
    );
    setup({ tombstoneHash: rejectedHash });
    const result = await generateArtifactBatch(fixture.id, 'after-rejection-rerun');
    expect(result.created.length).toBeGreaterThanOrEqual(1);
    expect(mocks.remove).not.toHaveBeenCalledWith(expect.stringContaining('rollback'));
  });

  it('a LIVE creative with an identical content hash appearing during the run still fails stale with the named component', async () => {
    const liveHash = creativeHash(
      buildArtifactSpec(
        extractVisualArtifacts(fixture).find((a) => a.kind === 'ACTION_CHECKLIST')!,
        fixture,
      ),
    );
    setup({ liveDuplicateHash: liveHash });
    await expect(generateArtifactBatch(fixture.id, 'live-duplicate-run')).rejects.toThrow(
      'STALE_STATE: duplicate live content changed before commit',
    );
    expect(mocks.db.$transaction).toHaveBeenCalled();
  });

  it('article source drift reports the source component, not the generic combined message', async () => {
    setup({ stale: true });
    await expect(generateArtifactBatch(fixture.id, 'source-drift-run')).rejects.toThrow(
      'STALE_STATE: article source changed before commit',
    );
  });

  it("the job's own commit writes (media assets, creatives) never invalidate it", async () => {
    const { tx } = setup();
    const result = await generateArtifactBatch(fixture.id, 'own-writes-run');
    expect(result.created.length).toBeGreaterThanOrEqual(1);
    // Own writes happened inside the same transaction after all checks.
    expect(tx.mediaAsset.create).toHaveBeenCalled();
    expect(tx.creative.create).toHaveBeenCalled();
    expect(result.summary).toContain('human review required');
  });

  it('retry returns committed request without rendering/storage/transaction', async () => {
    setup({ prior: true });
    const result = await generateArtifactBatch(fixture.id, 'existing-artifact-request');
    expect(result.created).toHaveLength(1);
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
    expect(mocks.put).not.toHaveBeenCalled();
  });
});
