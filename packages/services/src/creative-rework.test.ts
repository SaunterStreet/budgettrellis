import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from './fixtures/batch3-rework.json';
import type { RepairRow } from './creative-repair';
interface Row extends RepairRow {
  projectId: string;
  mediaAssetId?: string;
  contentHash?: string;
  updatedAt?: Date;
}
const state = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  active: false,
  creates: 0,
  puts: 0,
  deletes: 0,
  jobs: [] as unknown[],
  root: vi.fn(),
}));
vi.mock('@budgettrellis/database', () => ({ getDb: state.root, Prisma: {} }));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({
    put: async (key: string, png: Buffer) => {
      expect(state.active).toBe(false);
      state.puts++;
      return { key, bytes: png.length };
    },
    delete: async () => {
      expect(state.active).toBe(false);
      state.deletes++;
    },
    publicUrl: (k: string) => '/media/' + k,
  }),
}));
vi.mock('./ai-settings', () => ({
  createRoutedProvider: () => {
    throw new Error('FORBIDDEN provider call');
  },
}));
vi.mock('./visuals', () => ({
  generateSourceImage: () => {
    throw new Error('FORBIDDEN Runway call');
  },
}));
import { executeConstrainedRework, type CandidateRender } from './creative-rework';
import { buildBatchContext, planBatchRepair } from './creative-repair';
import { factSheetFor } from './creative-state';
const article = { ...fixture.article, projectId: 'project', status: 'READY' };
const badParent = (hook = 'NUMBER') =>
  [...state.rows.values()].find(
    (c) => c.templateKey === 'number-hook.hero-timeline' && c.hookType === hook,
  )!;
const output = () => ({
  png: Buffer.from('test PNG'),
  width: 1000,
  height: 1500,
  qa: {
    passed: true,
    issues: [],
    metrics: {} as never,
    perceptual: {
      dHash: 'aaaaaaaa55555555',
      layoutFingerprint: { grid: '0', textAreaRatio: 0.3, imageAreaRatio: 0, occupancyRatio: 0.3 },
    },
  },
});
const render: CandidateRender = async () => {
  expect(state.active).toBe(false);
  return output();
};
beforeEach(() => {
  state.rows = new Map(
    fixture.creatives.map((c) => [c.id, { ...structuredClone(c), projectId: 'project' }]),
  );
  state.creates = 0;
  state.puts = 0;
  state.deletes = 0;
  state.active = false;
  state.jobs = [];
  const client = {
    creative: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const r = state.rows.get(where.id);
        return r ? { ...structuredClone(r), article, pins: [] } : null;
      },
      findMany: async () => [...state.rows.values()].map((r) => structuredClone(r)),
      create: async ({ data }: { data: Row }) => {
        expect(state.active).toBe(true);
        state.creates++;
        state.rows.set(data.id, structuredClone(data));
        return data;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
        expect(state.active).toBe(true);
        const r = state.rows.get(where.id)!;
        Object.assign(r, data);
        return r;
      },
    },
    auditLog: {
      create: async () => {
        expect(state.active).toBe(false);
        return {};
      },
    },
    article: { findUniqueOrThrow: async () => article },
    pin: { findFirst: async () => null },
    board: { findMany: async () => [] },
    generationJob: {
      create: async ({ data }: { data: unknown }) => {
        expect(state.active).toBe(true);
        state.jobs.push(data);
        return data;
      },
    },
    mediaAsset: {
      create: async () => {
        expect(state.active).toBe(true);
        return { id: 'new-asset' };
      },
    },
    $executeRaw: async () => 0,
    $queryRaw: async () => [],
  };
  const root = {
    ...client,
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>) => {
      const snapshot = structuredClone(state.rows);
      state.active = true;
      try {
        return await fn(client);
      } catch (e) {
        state.rows = snapshot;
        throw e;
      } finally {
        state.active = false;
      }
    },
  };
  state.root.mockImplementation(() => {
    if (state.active) throw new Error('global client under lock');
    return root;
  });
});
afterEach(() => vi.clearAllMocks());
it.each(['math/render', 'perceptual'])(
  'failed %s candidate never changes parent or creates a creative',
  async (kind) => {
    const parent = badParent(),
      before = JSON.stringify([...state.rows]);
    let attempts = 0;
    const result = await executeConstrainedRework(parent.id, 'HOOK', 'failed', async () => {
      attempts++;
      const o = output();
      if (kind === 'math/render') o.qa.passed = false;
      else
        o.qa.perceptual = (
          state.rows.get(fixture.creatives[0]!.id)!.generationMeta as {
            renderQa: { perceptual: typeof o.qa.perceptual };
          }
        ).renderQa.perceptual;
      return o;
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('REWORK_UNSATISFIED');
    expect(attempts).toBeLessThanOrEqual(6);
    expect(JSON.stringify([...state.rows])).toBe(before);
    expect(state.creates).toBe(0);
    expect(state.puts).toBe(0);
  },
);
it('commits a RENDERED/unapproved successor only after QA; request retry never rerenders/repurchases', async () => {
  const p = badParent();
  let rendered = false;
  const result = await executeConstrainedRework(p.id, 'HOOK', 'once', async (spec) => {
    expect(state.rows.get(p.id)?.status).toBe('RENDERED');
    expect(state.creates).toBe(0);
    rendered = true;
    return render(spec);
  });
  expect(result.ok).toBe(true);
  expect(rendered).toBe(true);
  expect(state.rows.get(p.id)?.status).toBe('SUPERSEDED');
  expect(state.rows.get(result.creativeId!)?.status).toBe('RENDERED');
  expect(
    (state.rows.get(result.creativeId!)?.generationMeta as { scrollStopMechanism: string })
      .scrollStopMechanism,
  ).toBe('CHECKLIST');
  expect(
    (state.rows.get(result.creativeId!)?.generationMeta as { similarity: { score: number } })
      .similarity.score,
  ).toBeGreaterThan(0);
  const retry = await executeConstrainedRework(p.id, 'HOOK', 'once', async () => {
    throw new Error('must not render');
  });
  expect(retry.creativeId).toBe(result.creativeId);
  expect(state.creates).toBe(1);
});
it('rejection during render leaves parent rejected without successor or broken lineage', async () => {
  const p = badParent();
  const result = await executeConstrainedRework(p.id, 'HOOK', 'race', async (spec) => {
    state.rows.get(p.id)!.status = 'REJECTED';
    return render(spec);
  });
  expect(result.ok).toBe(false);
  expect(result.reason).toContain('STALE_STATE');
  expect(state.creates).toBe(0);
  expect(state.rows.get(p.id)?.status).toBe('REJECTED');
  expect(state.deletes).toBe(1);
});
it('two reworks from one snapshot cannot commit the same slot', async () => {
  const a = badParent('NUMBER'),
    b = badParent('CHALLENGE');
  let firstDone = false;
  const second = await executeConstrainedRework(b.id, 'HOOK', 'second', async (spec) => {
    if (!firstDone) {
      firstDone = true;
      const first = await executeConstrainedRework(a.id, 'HOOK', 'first', render);
      expect(first.ok).toBe(true);
    }
    return render(spec);
  });
  expect(second.ok).toBe(false);
  expect(second.reason).toContain('STALE_STATE');
  expect(state.creates).toBe(1);
  expect(state.rows.get(b.id)?.status).toBe('RENDERED');
});
it.each(['APPROVED', 'REJECTED', 'SUPERSEDED', 'ARCHIVED'])(
  '%s parent cannot attach a replacement',
  async (status) => {
    const p = badParent();
    p.status = status;
    const result = await executeConstrainedRework(p.id, 'HOOK', 'inactive', async () => {
      throw new Error('must not render');
    });
    expect(result.ok).toBe(false);
    expect(state.creates).toBe(0);
  },
);
it('unknown photo needs never purchase during VISUAL search', async () => {
  const p = badParent();
  const before = state.rows.size;
  const result = await executeConstrainedRework(p.id, 'VISUAL', 'visual', async () => {
    const o = output();
    o.qa.passed = false;
    return o;
  });
  expect(result.ok).toBe(false);
  expect(state.rows.size).toBe(before);
});
it('real Chromium accepts two CODE replacements and the resulting six pass full batch QA', async () => {
  const { PlaywrightRenderer, renderCreative } = await import('@budgettrellis/creative-engine');
  const renderer = new PlaywrightRenderer();
  try {
    const context = buildBatchContext([...state.rows.values()], article.id),
      plan = planBatchRepair(context, article, factSheetFor(article));
    expect(plan.repairs).toHaveLength(2);
    for (const target of plan.repairs) {
      const result = await executeConstrainedRework(
        target.creativeId,
        'HOOK',
        'real-' + target.creativeId,
        async (spec) => renderer.renderWithQA(renderCreative(spec), { failOnQa: false }),
      );
      expect(result.ok, result.reason).toBe(true);
    }
    const after = buildBatchContext([...state.rows.values()], article.id);
    expect(after.active).toHaveLength(6);
    expect(after.qa.violations).toEqual([]);
    expect(Object.keys(after.counts.archetypes)).toHaveLength(6);
    expect(Object.values(after.counts.hooks).every((n) => n <= 2)).toBe(true);
    expect(state.creates).toBe(2);
  } finally {
    await renderer.close();
  }
}, 30000);
it('unknown rework dispatch cannot fall through into new batch generation', async () => {
  const { handlerFor } = await import('./jobs');
  await expect(
    handlerFor('GENERATE_CREATIVE')({ operation: 'MISSPELLED_REWORK', articleId: article.id }),
  ).rejects.toThrow('Unknown creative operation');
  expect(state.creates).toBe(0);
});

it('critic repair atomically stamps the pass count and queues exactly one follow-up', async () => {
  const p = badParent();
  const result = await executeConstrainedRework(p.id, 'HOOK', 'critic-once', render, {
    maxPasses: 1,
  });
  expect(result.ok).toBe(true);
  const successor = state.rows.get(result.creativeId!)!;
  expect(successor.generationMeta).toMatchObject({
    repairCount: 1,
    creativeRootId: p.id,
    visualCritic: { state: 'PENDING' },
  });
  expect(state.jobs).toEqual([
    {
      type: 'GENERATE_CREATIVE',
      payload: { operation: 'V4_CRITIC', creativeId: successor.id },
      maxAttempts: 1,
    },
  ]);
  const retry = await executeConstrainedRework(
    p.id,
    'HOOK',
    'critic-once',
    async () => {
      throw new Error('retry must not render');
    },
    { maxPasses: 1 },
  );
  expect(retry.creativeId).toBe(successor.id);
  expect(state.jobs).toHaveLength(1);
  const exhausted = await executeConstrainedRework(
    successor.id,
    'LAYOUT',
    'again',
    async () => {
      throw new Error('exhausted must not render');
    },
    { maxPasses: 1 },
  );
  expect(exhausted).toMatchObject({ ok: false, reason: 'CRITIC_REPAIR_EXHAUSTED' });
});
it('fresh repair counter cannot race past the configured bound', async () => {
  const p = badParent();
  const result = await executeConstrainedRework(
    p.id,
    'HOOK',
    'critic-race',
    async (spec) => {
      const row = state.rows.get(p.id)!;
      row.generationMeta = { ...(row.generationMeta as Record<string, unknown>), repairCount: 1 };
      return render(spec);
    },
    { maxPasses: 1 },
  );
  expect(result.ok).toBe(false);
  expect(state.creates).toBe(0);
  expect(state.jobs).toHaveLength(0);
  expect(state.rows.get(p.id)!.status).toBe('RENDERED');
});

// Captured Batch 5: four approved peers, weak editorial, and the pointless progress COPY.
import batch5 from './fixtures/batch5-repair-quality.json';
import criticEvidence from './v4/fixtures/critic-reason-evidence.json';
import { criticSchemaV2 } from './v4/contracts';
const weakProgress = 'c62911d7-e515-456d-84bf-003655702c49';
function loadBatch5() {
  state.rows = new Map(
    batch5.rows.map((r) => [
      r.id,
      { ...structuredClone(r), articleId: article.id, projectId: 'project' } as Row,
    ]),
  );
}
it('real Batch 5 COPY failure remains ephemeral; repeated targeted findings cannot supersede parent', async () => {
  loadBatch5();
  const before = JSON.stringify([...state.rows.values()]);
  const copy = await executeConstrainedRework(weakProgress, 'COPY', 'pointless', async () => {
    throw Error('Predictable failure must not render');
  });
  expect(copy.ok).toBe(false);
  expect(copy.reason).toContain('REPAIR_INFORMATION_NOT_IMPROVED');
  const { PlaywrightRenderer, renderCreative } = await import('@budgettrellis/creative-engine');
  const renderer = new PlaywrightRenderer();
  let reviews = 0;
  try {
    const result = await executeConstrainedRework(
      weakProgress,
      'LAYOUT',
      'same-findings',
      async (spec) => renderer.renderWithQA(renderCreative(spec), { failOnQa: false }),
      undefined,
      async () => {
        reviews++;
        expect(state.active).toBe(false);
        expect(state.rows.get(weakProgress)?.status).toBe('RENDERED');
        expect(state.puts).toBe(0);
        return {
          state: 'REPAIR_RECOMMENDED',
          result: {
            ...criticSchemaV2.parse(criticEvidence),
            problems: ['TOO_SPARSE', 'LOW_INFORMATION_VALUE', 'GENERIC_LAYOUT'],
          },
        };
      },
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('REPAIR_TARGET_UNRESOLVED');
    expect(reviews).toBe(1);
    expect(state.creates).toBe(0);
    expect(state.puts).toBe(0);
    expect(JSON.stringify([...state.rows.values()])).toBe(before);
  } finally {
    await renderer.close();
  }
}, 15000);
it('accepts genuine grounded improvement only after Critic confirmation, with approved peers byte-unchanged', async () => {
  loadBatch5();
  const approved = [...state.rows.values()]
    .filter((r) => r.status === 'APPROVED')
    .map((r) => JSON.stringify(r));
  const { PlaywrightRenderer, renderCreative } = await import('@budgettrellis/creative-engine');
  const renderer = new PlaywrightRenderer();
  try {
    const result = await executeConstrainedRework(
      weakProgress,
      'LAYOUT',
      'better',
      async (spec) => renderer.renderWithQA(renderCreative(spec), { failOnQa: false }),
      { maxPasses: 2 },
      async () => {
        expect(state.active).toBe(false);
        expect(state.rows.get(weakProgress)?.status).toBe('RENDERED');
        expect(state.creates).toBe(0);
        return {
          state: 'REPAIR_RECOMMENDED',
          result: {
            ...criticSchemaV2.parse(criticEvidence),
            problems: ['GENERIC_LAYOUT'],
            informationValue: 'HIGH',
          },
        };
      },
    );
    expect(result.ok, result.reason).toBe(true);
    expect(state.rows.get(weakProgress)?.status).toBe('SUPERSEDED');
    const child = state.rows.get(result.creativeId!)!;
    expect(child.status).toBe('RENDERED');
    expect(child.generationMeta).toMatchObject({
      repairObjective: {
        resolved: ['TOO_SPARSE', 'LOW_INFORMATION_VALUE'],
        remaining: ['GENERIC_LAYOUT'],
      },
      visualCritic: { result: { informationValue: 'HIGH' } },
    });
    expect(state.jobs).toHaveLength(0);
    expect(
      [...state.rows.values()].filter((r) => r.status === 'APPROVED').map((r) => JSON.stringify(r)),
    ).toEqual(approved);
    const again = await executeConstrainedRework(weakProgress, 'LAYOUT', 'better', async () => {
      throw Error('Retry must not render');
    });
    expect(again.creativeId).toBe(child.id);
  } finally {
    await renderer.close();
  }
}, 15000);
it('approval during ephemeral Critic confirmation wins; stale repair cannot supersede it', async () => {
  loadBatch5();
  const { PlaywrightRenderer, renderCreative } = await import('@budgettrellis/creative-engine');
  const renderer = new PlaywrightRenderer();
  try {
    const result = await executeConstrainedRework(
      weakProgress,
      'LAYOUT',
      'stale-review',
      async (spec) => renderer.renderWithQA(renderCreative(spec), { failOnQa: false }),
      undefined,
      async () => {
        expect(state.active).toBe(false);
        state.rows.get(weakProgress)!.status = 'APPROVED';
        return { state: 'PASS', result: { ...criticSchemaV2.parse(criticEvidence), problems: [] } };
      },
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('STALE_STATE');
    expect(state.creates).toBe(0);
    expect(state.rows.get(weakProgress)?.status).toBe('APPROVED');
    expect(state.deletes).toBe(1);
  } finally {
    await renderer.close();
  }
}, 15000);
