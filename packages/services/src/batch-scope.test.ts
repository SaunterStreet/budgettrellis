import { beforeEach, expect, it, vi } from 'vitest';
import { checkBatchDiversity } from '@budgettrellis/creative-engine';
import { currentCreativeBatch } from './creative-state';
interface Row {
  id: string;
  articleId: string;
  projectId: string;
  status: string;
  headline: string;
  subtitle: string;
  cta: string;
  templateKey: string;
  family: string;
  hookType: string;
  data: Record<string, unknown>;
  generationMeta: {
    batchSeq: number;
    batchId?: string;
    structuralSignature?: { compositionArchetype: string };
  };
}
interface Query {
  where: { articleId?: string; projectId?: string; id?: { notIn?: string[] } };
}
const state = vi.hoisted(() => ({ rows: [] as Row[], update: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    creative: {
      findMany: async ({ where }: Query) =>
        state.rows.filter(
          (r) =>
            (!where.articleId || r.articleId === where.articleId) &&
            (!where.projectId || r.projectId === where.projectId) &&
            !where.id?.notIn?.includes(r.id),
        ),
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) =>
        state.rows.find((r) => r.id === where.id),
      update: state.update,
    },
  }),
  Prisma: {},
}));
import { validateBatchDiversity } from './creative-guard';
const definitions: [string, string, string, string][] = [
  ['CALENDAR', 'savings-challenge.calendar', 'SAVINGS_CHALLENGE', 'CHALLENGE'],
  ['HERO_NUMBER', 'number-hook.giant-number', 'NUMBER_HOOK', 'NUMBER'],
  ['STAT_GRID', 'number-hook.stat-grid', 'NUMBER_HOOK', 'BENEFIT'],
  ['PROGRESS_METER', 'infographic.progress-meter', 'INFOGRAPHIC', 'NUMBER'],
  ['CHALLENGE_BOARD', 'savings-challenge.challenge-card', 'SAVINGS_CHALLENGE', 'CHALLENGE'],
  ['PHOTO_COVER', 'photo.photo-cover', 'CURIOSITY', 'QUESTION'],
];
beforeEach(() => {
  state.update.mockClear();
  state.rows = definitions.map(([archetype, templateKey, family, hookType], i) => ({
    id: `current-${i}`,
    articleId: 'article',
    projectId: 'project',
    status: 'RENDERED',
    headline: [
      'Calendar milestones',
      'Small daily deposits',
      'Understand paycheck amounts',
      'Watch progress grow',
      'Complete saving challenge',
      'Peaceful kitchen mornings',
    ][i]!,
    subtitle: '',
    cta: `Read ${i}`,
    templateKey,
    family,
    hookType,
    data: {},
    generationMeta: {
      batchSeq: 3,
      batchId: 'batch-3',
      structuralSignature: { compositionArchetype: archetype },
    },
  }));
  for (let i = 0; i < 11; i++)
    state.rows.push({
      ...state.rows[i % 6]!,
      id: `history-${i}`,
      status: ['RENDERED', 'APPROVED', 'REJECTED', 'ARCHIVED', 'SUPERSEDED'][i % 5]!,
      generationMeta: {
        ...state.rows[i % 6]!.generationMeta,
        batchSeq: (i % 2) + 1,
        batchId: `batch-${(i % 2) + 1}`,
      },
    });
});
it('uses only six batch-3 rows for counts and every same-batch pair; history remains advisory', async () => {
  const expected = checkBatchDiversity(
    state.rows.slice(0, 6).map((r) => ({
      ...r,
      compositionArchetype: r.generationMeta.structuralSignature?.compositionArchetype,
    })),
  );
  const result = await validateBatchDiversity('article', { persist: false });
  expect(result.checked).toBe(6);
  expect(result.batchSeq).toBe(3);
  expect(result.archetypes).toBe(6);
  expect(result.pairs).toHaveLength(15);
  expect(result.pairs.every((p) => p.a.startsWith('current-') && p.b.startsWith('current-'))).toBe(
    true,
  );
  expect(result.violations.filter((v) => !v.startsWith('STRUCTURAL_'))).toEqual(
    expected.violations,
  );
  expect(result.violations.every((v) => !v.includes('history-'))).toBe(true);
  expect(
    result.historicalPairs.some(
      (p) => p.currentId === 'current-0' && p.historicalId === 'history-0' && p.structural === 1,
    ),
  ).toBe(true);
  expect(result.novelty.find((n) => n.archetype === 'CALENDAR')?.historicalUses).toBe(2);
  expect(state.update).not.toHaveBeenCalled();
});
it('still blocks two identical structural signatures within the current batch', async () => {
  state.rows[1] = { ...state.rows[0]!, id: 'current-1', headline: 'Another distinct headline' };
  const result = await validateBatchDiversity('article', { persist: false });
  expect(result.passed).toBe(false);
  expect(result.violations.some((v) => v.startsWith('STRUCTURAL_NEAR_DUPLICATE'))).toBe(true);
});
it('includes blocked review members, excludes historical states and other articles, never falls back to old active rows', () => {
  state.rows[0]!.status = 'MATH_BLOCKED';
  state.rows[1]!.status = 'RENDER_BLOCKED';
  state.rows.push({
    ...state.rows[0]!,
    id: 'other',
    articleId: 'other',
    generationMeta: { batchSeq: 99 },
  });
  expect(currentCreativeBatch(state.rows, 'article').creatives).toHaveLength(6);
  for (const row of state.rows.slice(0, 6)) row.status = 'REJECTED';
  expect(currentCreativeBatch(state.rows, 'article')).toMatchObject({ batchSeq: 3, creatives: [] });
});

it('a structural match with history is advisory, not a current-batch blocker', async () => {
  state.rows = state.rows.filter((r) => ['current-0', 'current-1', 'history-0'].includes(r.id));
  const result = await validateBatchDiversity('article', { persist: false });
  expect(result.passed).toBe(true);
  expect(result.historicalPairs).toEqual([
    expect.objectContaining({ currentId: 'current-0', historicalId: 'history-0', structural: 1 }),
  ]);
});
