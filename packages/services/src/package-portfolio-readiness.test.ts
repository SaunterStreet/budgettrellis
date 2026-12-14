import { beforeEach, describe, it, expect, vi } from 'vitest';
import {
  creativeHash,
  portfolioIdentity,
  portfolioTopologies,
  sealedArtifactUtility,
} from '@budgettrellis/creative-engine';
import { packagePortfolioFixture } from '../../creative-engine/src/artifact/fixtures/package-portfolio';
import { extractVisualArtifacts } from '../../creative-engine/src/artifact/model';
import { buildArtifactSpec } from '../../creative-engine/src/artifact/spec';
const state = vi.hoisted(() => ({
  rows: [] as ReturnType<typeof rows>,
  article: null as unknown as ReturnType<typeof packagePortfolioFixture>['article'] & {
    status: string;
    slug: string;
  },
}));
const db = vi.hoisted(() => ({
  creative: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
      ...state.rows.find((r) => r.id === where.id)!,
      article: state.article,
    })),
    findMany: vi.fn(async ({ where }: { where?: { id?: { not?: string } } }) =>
      where?.id?.not ? state.rows.filter((r) => r.id !== where.id!.not) : state.rows,
    ),
  },
  pin: { findFirst: vi.fn(async () => null) },
  board: { findMany: vi.fn(async () => [{ id: 'board', enabled: true, projectId: 'project' }]) },
}));
vi.mock('@budgettrellis/database', () => ({ getDb: () => db }));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({ exists: async () => true }),
}));
import { validateCreativePublishSafety } from './creative-readiness';
function rows() {
  const f = packagePortfolioFixture(),
    artifacts = extractVisualArtifacts(f.article);
  return ['PRIMARY', 'SECONDARY'].map((role) => {
    const artifact = artifacts.find((a) => sealedArtifactUtility(a, f.article)?.role === role)!;
    const topology = portfolioTopologies(artifact)[0]!;
    const spec = buildArtifactSpec(artifact, f.article, 'OBJECT', { topology }),
      hash = creativeHash(spec);
    return {
      ...spec,
      id: role,
      articleId: f.article.id,
      projectId: 'project',
      status: 'RENDERED',
      mediaAssetId: `asset-${role}`,
      mediaAsset: { id: `asset-${role}`, width: 1000, height: 1500, storageKey: `${role}.png` },
      generationMeta: {
        palette: 'sage',
        batchSeq: 1,
        batchId: 'same',
        portfolio: portfolioIdentity(spec)!,
        mathGuard: { status: 'PASS' },
        qaSpecHash: hash,
        renderQa: { passed: true, specHash: hash, mediaAssetId: `asset-${role}` },
        similarity: { state: 'UNIQUE' },
        board: { boardId: 'board' },
      },
    };
  });
}
beforeEach(() => {
  state.rows = rows();
  state.article = {
    ...packagePortfolioFixture().article,
    slug: 'household-checks',
    status: 'READY',
  };
  vi.clearAllMocks();
});
describe('sealed secondary approval still requires a current primary', () => {
  it('uses an explicit secondary check while keeping the primary central gate', async () => {
    const result = await validateCreativePublishSafety('SECONDARY', true);
    expect(result.checks.find((c) => c.name === 'sealed-secondary-utility')?.passed).toBe(true);
    expect(result.checks.find((c) => c.name === 'central-reader-promise')).toBeUndefined();
    expect(result.checks.find((c) => c.name === 'portfolio-primary-candidate')?.passed).toBe(true);
    expect(result.ready).toBe(true);
    expect(
      (await validateCreativePublishSafety('PRIMARY', true)).checks.find(
        (c) => c.name === 'central-reader-promise',
      )?.passed,
    ).toBe(true);
  });
  it.each(['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'RENDER_BLOCKED'])(
    'a %s primary cannot authorize a secondary',
    async (status) => {
      state.rows[0]!.status = status;
      const result = await validateCreativePublishSafety('SECONDARY', true);
      expect(result.checks.find((c) => c.name === 'portfolio-primary-candidate')?.passed).toBe(
        false,
      );
      expect(result.ready).toBe(false);
    },
  );
  it('passed-over good primary remains evidence without acquiring approval or rejection semantics', async () => {
    state.rows[0]!.status = 'NOT_SELECTED';
    expect((await validateCreativePublishSafety('SECONDARY', true)).ready).toBe(true);
    expect((await validateCreativePublishSafety('PRIMARY', true)).ready).toBe(false);
  });
  it.each(['batch', 'qa', 'seal'])(
    'changed primary %s cannot authorize a secondary',
    async (change) => {
      if (change === 'batch') state.rows[0]!.generationMeta.batchId = 'another';
      if (change === 'qa') state.rows[0]!.generationMeta.renderQa.passed = false;
      if (change === 'seal') state.rows[0]!.generationMeta.portfolio.sourceSeal = 'changed';
      expect(
        (await validateCreativePublishSafety('SECONDARY', true)).checks.find(
          (c) => c.name === 'portfolio-primary-candidate',
        )?.passed,
      ).toBe(false);
    },
  );
});
