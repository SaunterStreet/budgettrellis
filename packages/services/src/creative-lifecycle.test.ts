import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Creative lifecycle V3 regression coverage (task list items 1, 2, 5, 6, 7,
 * 8, 9, 10, 19): the total-rejection deadlock, rejection memory, rework
 * successors + lineage, the approval state machine, and the preview plan.
 */

interface CreativeRow {
  id: string;
  projectId: string;
  articleId: string | null;
  templateKey: string;
  family: string;
  hookType: string;
  layout: string;
  headline: string;
  subtitle: string;
  cta: string;
  data: Record<string, unknown>;
  contentHash: string;
  status: string;
  mediaAssetId: string | null;
  generationMeta: Record<string, unknown> | null;
  pins?: unknown[];
  article?: ArticleRow | null;
}

interface ArticleRow {
  id: string;
  projectId: string;
  title: string;
  slug: string;
  status: string;
  excerpt: string;
  content: { blocks: unknown[] };
}

const state = vi.hoisted(() => ({
  creatives: new Map<string, CreativeRow>(),
  articles: new Map<string, ArticleRow>(),
  boards: [] as {
    id: string;
    name: string;
    slug: string;
    enabled: boolean;
    categorySlug: string | null;
    keywords: string[];
  }[],
  enqueueCalls: [] as unknown[],
}));

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb,
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code = 'P2002';
    },
    JsonNull: Symbol('JsonNull'),
  },
}));

vi.mock('@budgettrellis/queue', () => ({
  enqueue: vi.fn(async (job: unknown) => {
    state.enqueueCalls.push(job);
  }),
}));

vi.mock('@budgettrellis/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@budgettrellis/shared')>();
  return {
    ...actual,
    getStorage: vi.fn(() => ({
      exists: vi.fn(async () => true),
      get: vi.fn(async () => Buffer.from('x')),
      delete: vi.fn(async () => {}),
      put: vi.fn(async () => ({ key: 'k', bytes: 1 })),
      publicUrl: vi.fn(() => '/media/k'),
    })),
  };
});

vi.mock('./ai-settings', () => ({
  createRoutedProvider: vi.fn(async () => {
    throw new Error('no provider in test');
  }),
  getAiSettings: vi.fn(async () => ({ aiAssistedPercent: 30 })),
}));

function makeDb() {
  const db = {
    creative: {
      findUnique: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { id: string };
          include?: Record<string, boolean>;
        }) => {
          const row = state.creatives.get(where.id);
          if (!row) return null;
          if (include?.article || include?.mediaAsset || include?.pins) {
            return {
              ...row,
              article: row.articleId ? (state.articles.get(row.articleId) ?? null) : null,
              mediaAsset: row.mediaAssetId
                ? {
                    id: row.mediaAssetId,
                    storageKey: 'creatives/x/render.png',
                    width: 1000,
                    height: 1500,
                  }
                : null,
              pins: row.pins ?? [],
            };
          }
          return { ...row };
        },
      ),
      findUniqueOrThrow: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { id: string };
          include?: Record<string, boolean>;
        }) => {
          const row = state.creatives.get(where.id);
          if (!row) throw new Error('not found');
          if (include?.article || include?.mediaAsset || include?.pins) {
            return {
              ...row,
              article: row.articleId ? (state.articles.get(row.articleId) ?? null) : null,
              mediaAsset: row.mediaAssetId
                ? {
                    id: row.mediaAssetId,
                    storageKey: 'creatives/x/render.png',
                    width: 1000,
                    height: 1500,
                  }
                : null,
              pins: row.pins ?? [],
            };
          }
          if (include?.article) {
            return {
              ...row,
              article: row.articleId ? (state.articles.get(row.articleId) ?? null) : null,
            };
          }
          return { ...row };
        },
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            projectId?: string;
            articleId?: string;
            status?: { in?: string[]; notIn?: string[] };
          };
        }) =>
          [...state.creatives.values()].filter(
            (c) =>
              (!where.projectId || c.projectId === where.projectId) &&
              (!where.articleId || c.articleId === where.articleId) &&
              (!where.status?.in || where.status.in.includes(c.status)) &&
              (!where.status?.notIn || !where.status.notIn.includes(c.status)),
          ),
      ),
      findFirst: vi.fn(async ({ where }: { where?: { contentHash?: string } }) =>
        where?.contentHash
          ? ([...state.creatives.values()].find((c) => c.contentHash === where.contentHash) ?? null)
          : null,
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status: string };
          data: Partial<CreativeRow>;
        }) => {
          const row = state.creatives.get(where.id);
          if (!row || row.status !== where.status) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<CreativeRow> }) => {
          const row = state.creatives.get(where.id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return { ...row };
        },
      ),
      create: vi.fn(async ({ data }: { data: Partial<CreativeRow> }) => {
        const row = {
          status: 'CONCEPT',
          id: `cr-${state.creatives.size + 1}`,
          ...data,
        } as CreativeRow;
        state.creatives.set(row.id, row);
        return row;
      }),
    },
    article: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => state.articles.get(where.id) ?? null,
      ),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = state.articles.get(where.id);
        if (!row) throw new Error('not found');
        return row;
      }),
    },
    board: { findMany: vi.fn(async () => [...state.boards]) },
    aiSettings: { upsert: vi.fn(async () => ({ aiAssistedPercent: 30 })) },
    aiProviderConfig: { findUnique: vi.fn(async () => null) },
    auditLog: { create: vi.fn(async () => ({})) },
    pin: { findFirst: vi.fn(async () => null) },
    mediaAsset: { create: vi.fn(async () => ({ id: 'new-asset' })) },
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  return db;
}

import {
  approveCreativeGated,
  previewPlanFor,
  rejectCreative,
  reworkCreative,
} from './creative-lifecycle';
import { creativeHash, PlaywrightRenderer } from '@budgettrellis/creative-engine';

const ARTICLE: ArticleRow = {
  id: 'art-1',
  projectId: 'proj-1',
  title: 'How to Save $5,000 in a Year',
  slug: 'how-to-save-5000-in-a-year',
  status: 'READY',
  excerpt: 'A realistic plan with monthly, biweekly, and weekly amounts.',
  content: {
    blocks: [
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } },
      },
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 26 } },
      },
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 52 } },
      },
      { type: 'heading', level: 2, text: 'Track 1: Start With the Monthly Number' },
    ],
  },
};

function seedCreative(over: Partial<CreativeRow> = {}): CreativeRow {
  const row: CreativeRow = {
    id: over.id ?? `cr-${state.creatives.size + 1}`,
    projectId: 'proj-1',
    articleId: 'art-1',
    templateKey: 'curiosity.question-card',
    family: 'CURIOSITY',
    hookType: 'QUESTION',
    layout: 'question-card',
    headline: 'Can you save $13.70 a day?',
    subtitle: "That's all $5,000 takes",
    cta: 'Find out how',
    data: {},
    contentHash: `hash-${state.creatives.size + 1}`,
    status: 'CONCEPT',
    mediaAssetId: null,
    generationMeta: over.generationMeta ?? {
      visualStrategy: 'CODE_BIG_NUMBER',
      composedVariant: 'hero-timeline',
    },
    ...over,
  };
  state.creatives.set(row.id, row);
  return row;
}

beforeEach(() => {
  state.creatives.clear();
  state.articles.clear();
  state.boards.length = 0;
  state.enqueueCalls.length = 0;
  state.articles.set(ARTICLE.id, ARTICLE);
  const db = makeDb();
  getDb.mockReturnValue(db);
  vi.spyOn(PlaywrightRenderer.prototype, 'renderWithQA').mockResolvedValue({
    png: Buffer.from('mock png'),
    width: 1000,
    height: 1500,
    qa: {
      passed: true,
      issues: [],
      metrics: {} as never,
      perceptual: {
        dHash: '0123456789abcdef',
        layoutFingerprint: {
          grid: '0',
          textAreaRatio: 0.3,
          imageAreaRatio: 0,
          occupancyRatio: 0.3,
        },
      },
    },
  });
  vi.spyOn(PlaywrightRenderer.prototype, 'close').mockResolvedValue();
});
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('rejection memory (items 2, 5)', () => {
  it('persists reason + note + timestamp, and the row stays queryable forever', async () => {
    const row = seedCreative();
    await rejectCreative(row.id, { reason: 'WEAK_HOOK', note: 'no reason to stop scrolling' });
    const stored = state.creatives.get(row.id)!;
    expect(stored.status).toBe('REJECTED');
    const rejection = stored.generationMeta?.['rejection'] as {
      reason: string;
      note?: string;
      at: string;
    };
    expect(rejection.reason).toBe('WEAK_HOOK');
    expect(rejection.note).toBe('no reason to stop scrolling');
    expect(rejection.at).toBeTruthy();
  });

  it('keeps rejected rows after further lifecycle actions (never deleted)', async () => {
    const row = seedCreative();
    await rejectCreative(row.id, { reason: 'TOO_GENERIC' });
    const other = seedCreative({ id: 'cr-other' });
    await rejectCreative(other.id, { reason: 'BAD_IMAGE', note: 'x' });
    expect(state.creatives.get(row.id)?.status).toBe('REJECTED');
    expect(state.creatives.size).toBe(2);
  });
});

describe('rework (items 6, 7): successor + lineage', () => {
  it('LAYOUT rework creates a SUCCESSOR and supersedes the old creative with lineage both ways', async () => {
    const old = seedCreative({ status: 'RENDERED', mediaAssetId: 'asset-1' });
    const result = await reworkCreative(old.id, 'LAYOUT');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const successor = state.creatives.get(result.creativeId!)!;
    expect(successor.id).not.toBe(old.id);
    expect(successor.status).toBe('RENDERED');
    expect(successor.templateKey).not.toBe(old.templateKey);
    expect(successor.generationMeta?.['parentCreativeId']).toBe(old.id);
    const oldNow = state.creatives.get(old.id)!;
    expect(oldNow.status).toBe('SUPERSEDED');
    expect(oldNow.generationMeta?.['supersededByCreativeId']).toBe(successor.id);
    // V3.1: successor already passed render before commit; no deferred unsafe activation.
    expect(state.enqueueCalls).toHaveLength(0);
  });

  it('a REJECTED verdict is terminal: constrained replacement refuses a non-active parent', async () => {
    const old = seedCreative({
      status: 'REJECTED',
      generationMeta: { rejection: { reason: 'BAD_HEADLINE' } },
    });
    const before = JSON.stringify(old);
    const result = await reworkCreative(old.id, 'LAYOUT');
    expect(result.ok).toBe(false);
    expect(JSON.stringify(state.creatives.get(old.id))).toBe(before);
    expect(state.creatives.size).toBe(1);
  });

  it('rework preserves the operator copy in LAYOUT mode', async () => {
    const old = seedCreative({ headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck' });
    const result = await reworkCreative(old.id, 'LAYOUT');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(state.creatives.get(result.creativeId!)?.headline).toBe(
      'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
    );
  });

  it('VISUAL rework of a RUNWAY creative falls back to a free CODE composition', async () => {
    const old = seedCreative({
      generationMeta: {
        visualMode: 'RUNWAY',
        visualStrategy: 'RUNWAY_LIFESTYLE',
        composedVariant: 'hero-timeline',
      },
    });
    const result = await reworkCreative(old.id, 'VISUAL');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const successor = state.creatives.get(result.creativeId!)!;
    expect(successor.generationMeta?.['visualMode']).toBe('CODE');
  });
});

describe('approval state machine (items 9, 10, 8)', () => {
  function greenRow(over: Partial<CreativeRow> = {}): CreativeRow {
    state.boards.push({
      id: 'b1',
      name: 'Saving Money',
      slug: 'saving-money',
      enabled: true,
      categorySlug: null,
      keywords: [],
      projectId: 'proj-1',
    } as never);
    const base = seedCreative({ status: 'RENDERED', mediaAssetId: 'asset-1', ...over });
    const spec = {
      family: base.family as never,
      templateKey: base.templateKey,
      layout: base.layout,
      hookType: base.hookType as never,
      headline: base.headline,
      subtitle: base.subtitle,
      cta: base.cta,
      data: base.data,
      palette: 'sage',
    } as never;
    base.generationMeta = {
      ...base.generationMeta,
      mathGuard: { status: 'PASS', issues: [], assertions: [] },
      renderQa: { passed: true, specHash: creativeHash(spec), mediaAssetId: base.mediaAssetId },
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'b1', boardName: 'Saving Money', confidence: 0.8 },
      batch: { passed: true, violations: [], checkedAt: new Date().toISOString() },
      qaSpecHash: creativeHash(spec),
    };
    return base;
  }

  it('item 9: an unvalidated CONCEPT cannot approve', async () => {
    const row = seedCreative(); // CONCEPT, no render, no QA stamps
    await expect(approveCreativeGated(row.id)).rejects.toThrow(/Cannot approve: .*status CONCEPT/);
    expect(state.creatives.get(row.id)?.status).toBe('CONCEPT');
  });

  it('item 10: stale QA cannot approve (spec changed after guards ran)', async () => {
    const row = greenRow();
    row.headline = 'A Materially Different Headline'; // spec changed post-QA
    await expect(approveCreativeGated(row.id)).rejects.toThrow(/QA is stale/);
    expect(state.creatives.get(row.id)?.status).toBe('RENDERED');
  });

  it.each(['asset', 'math-only', 'board', 'article', 'batch'])(
    'blocks stale %s at both approval and publication',
    async (change) => {
      const row = greenRow();
      if (change === 'asset') row.mediaAssetId = 'replacement';
      if (change === 'math-only') {
        row.cta = 'Read the updated guide';
        const { guardCreativeMath } = await import('./creative-guard');
        await guardCreativeMath(row.id);
      }
      if (change === 'board') state.boards[0]!.enabled = false;
      if (change === 'article') row.articleId = null;
      if (change === 'batch') seedCreative({ generationMeta: { batchSeq: 2 } });
      await expect(approveCreativeGated(row.id)).rejects.toThrow('Cannot approve');
      row.status = 'APPROVED';
      const { validateCreativePublishSafety } = await import('./creative-guard');
      expect((await validateCreativePublishSafety(row.id)).ready).toBe(false);
    },
  );

  it('publishing station applies the gate without requiring legacy concept attribution', async () => {
    const row = greenRow();
    row.status = 'APPROVED';
    state.articles.set(ARTICLE.id, { ...ARTICLE, status: 'PUBLISHED' });
    const pin = {
      id: 'pin',
      projectId: row.projectId,
      creativeId: row.id,
      title: row.headline,
      description: 'A complete useful description',
      destinationUrl: 'https://budgettrellis.com/article/plan',
      boardId: 'b1',
      board: { enabled: true, projectId: row.projectId },
      article: { status: 'PUBLISHED' },
      creative: { ...row, mediaAsset: { width: 1000, height: 1500 }, concept: null },
    };
    getDb.mockReturnValue({ ...getDb(), pin: { findUnique: vi.fn(async () => pin) } });
    const { validatePinReady } = await import('./publishing');
    expect((await validatePinReady(pin.id)).ready).toBe(true);
    await rejectCreative(row.id);
    expect((await validatePinReady(pin.id)).ready).toBe(false);
  });

  it('a cached green batch stamp cannot bypass fresh current-batch violations', async () => {
    const row = greenRow();
    for (let i = 0; i < 3; i++)
      seedCreative({
        id: `extra-${i}`,
        status: 'RENDERED',
        headline: `Distinct review example ${i}`,
        generationMeta: { batchSeq: 0 },
      });
    const { validateCreativePublishSafety } = await import('./creative-guard');
    expect(
      (await validateCreativePublishSafety(row.id, true)).issues.some((v) =>
        v.startsWith('current-batch-qa'),
      ),
    ).toBe(true);
    await expect(approveCreativeGated(row.id)).rejects.toThrow('Cannot approve');
  });
  it('fresh passing batch QA supersedes a stale cached batch failure without auto-approval', async () => {
    const row = greenRow();
    row.generationMeta!['batch'] = { passed: false };
    expect(row.status).toBe('RENDERED');
    await approveCreativeGated(row.id);
    expect(row.status).toBe('APPROVED');
  });

  it('a fully green creative approves', async () => {
    const row = greenRow();
    await expect(approveCreativeGated(row.id)).resolves.toBeUndefined();
    expect(state.creatives.get(row.id)?.status).toBe('APPROVED');
  });

  it('item 8: a REJECTED creative cannot pass publish safety', async () => {
    const { validateCreativePublishSafety } = await import('./creative-guard');
    const row = greenRow();
    await rejectCreative(row.id, { reason: 'WEAK_HOOK' });
    const safety = await validateCreativePublishSafety(row.id);
    expect(safety.ready).toBe(false);
    expect(safety.issues.some((i) => i.includes('creative-approved'))).toBe(true);
  });
});

describe('late work cannot revive rejected artifacts', () => {
  it('queued rendering leaves a passed-over candidate and its stored image unchanged', async () => {
    const row = seedCreative({ status: 'NOT_SELECTED', mediaAssetId: 'preserved-asset' });
    const snapshot = JSON.stringify(row);
    const { renderCreativeById } = await import('./creatives');
    expect((await renderCreativeById(row.id)).mediaAssetId).toBe('');
    expect(JSON.stringify(row)).toBe(snapshot);
    expect(PlaywrightRenderer.prototype.renderWithQA).not.toHaveBeenCalled();
  });

  it('pass-over during an already-running render wins over its late result', async () => {
    const row = seedCreative();
    vi.spyOn(PlaywrightRenderer.prototype, 'renderWithQA').mockImplementation(async () => {
      row.status = 'NOT_SELECTED';
      return {
        png: Buffer.from('mock png'),
        width: 1000,
        height: 1500,
        qa: { passed: true, issues: [], metrics: {} },
      } as never;
    });
    const { renderCreativeById } = await import('./creatives');
    expect((await renderCreativeById(row.id)).mediaAssetId).toBe('');
    expect(row.status).toBe('NOT_SELECTED');
    expect(row.mediaAssetId).toBeNull();
  });

  it('legacy recomposition refuses to change a rejected row', async () => {
    const row = seedCreative({ status: 'REJECTED' });
    const snapshot = JSON.stringify(row);
    const { recomposeCreative } = await import('./creative-guard');
    expect((await recomposeCreative(row.id)).ok).toBe(false);
    expect(JSON.stringify(row)).toBe(snapshot);
  });

  it('rejection during Chromium rendering wins over the late result', async () => {
    const row = seedCreative();
    const { PlaywrightRenderer } = await import('@budgettrellis/creative-engine');
    vi.spyOn(PlaywrightRenderer.prototype, 'renderWithQA').mockImplementation(async () => {
      await rejectCreative(row.id, { reason: 'BAD_IMAGE' });
      return {
        png: Buffer.from('mock png'),
        width: 1000,
        height: 1500,
        qa: { passed: true, issues: [], metrics: {} },
      } as never;
    });
    const { renderCreativeById } = await import('./creatives');
    expect((await renderCreativeById(row.id)).mediaAssetId).toBe('');
    expect(state.creatives.get(row.id)!.status).toBe('REJECTED');
    expect(state.creatives.get(row.id)!.mediaAssetId).toBeNull();
  });
});

describe('preview plan (item 19)', () => {
  it('uses the stored PNG when rendered, HTML for unrendered CODE, placeholder for unrendered RUNWAY', () => {
    expect(previewPlanFor({ mediaAssetId: 'a1', generationMeta: { visualMode: 'RUNWAY' } })).toBe(
      'png',
    );
    expect(previewPlanFor({ mediaAssetId: null, generationMeta: { visualMode: 'CODE' } })).toBe(
      'html',
    );
    expect(
      previewPlanFor({
        mediaAssetId: null,
        generationMeta: { visualStrategy: 'RUNWAY_LIFESTYLE' },
      }),
    ).toBe('placeholder');
    expect(previewPlanFor({ mediaAssetId: null, generationMeta: null })).toBe('html');
  });

  it('V3 FIXTURE G: LAYOUT rework produces a DIFFERENT composition archetype (not renamed metadata)', async () => {
    const old = seedCreative({
      status: 'RENDERED',
      mediaAssetId: 'asset-1',
      generationMeta: {
        visualStrategy: 'CODE_BIG_NUMBER',
        composedVariant: 'hero-timeline',
        structuralSignature: { compositionArchetype: 'HERO_CARD_ROW' },
      },
    });
    const result = await reworkCreative(old.id, 'LAYOUT');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const successor = state.creatives.get(result.creativeId!)!;
    const archetype = (
      successor.generationMeta as { structuralSignature?: { compositionArchetype?: string } }
    ).structuralSignature?.compositionArchetype;
    expect(archetype).toBeTruthy();
    expect(archetype).not.toBe('HERO_CARD_ROW');
  });
});
