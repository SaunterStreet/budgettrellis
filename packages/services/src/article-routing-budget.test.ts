import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  routed: vi.fn(),
  fallback: vi.fn(),
  write: vi.fn(),
}));
vi.mock('./ai-settings', () => ({ createRoutedProvider: state.routed, DbCostRecorder: class {} }));
vi.mock('@budgettrellis/content-engine', async (original) => ({
  ...(await original<typeof import('@budgettrellis/content-engine')>()),
  createContentTextProvider: state.fallback,
}));
vi.mock('@budgettrellis/database', async (original) => ({
  ...(await original<typeof import('@budgettrellis/database')>()),
  getDb: () => ({
    topic: {
      findUniqueOrThrow: async () => ({
        id: 'topic',
        projectId: 'project',
        title: 'Household Expense Worksheet',
        primaryKeyword: 'expense worksheet',
        secondaryKeywords: [],
        notes: '',
        searchIntent: 'informational',
        pinterestIntent: 'WORKSHEET',
        category: null,
        brief: {},
      }),
    },
    article: { findMany: async () => [], findUnique: async () => null, create: state.write },
    contentBrief: { findUnique: async () => null, upsert: state.write },
  }),
}));
import { generateBriefForTopic, generateArticleForTopic } from './articles';
it.each([generateBriefForTopic, generateArticleForTopic])(
  'route budget rejection cannot open an unmetered provider',
  async (generate) => {
    state.routed.mockRejectedValue(new Error('AI budget limit: daily AI budget reached'));
    await expect(generate('topic')).rejects.toThrow('AI budget limit');
    expect(state.fallback).not.toHaveBeenCalled();
    expect(state.write).not.toHaveBeenCalled();
  },
);
