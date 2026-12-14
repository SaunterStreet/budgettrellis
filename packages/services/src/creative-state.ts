/** Canonical stored-creative reconstruction and lifecycle/fact vocabulary. Pure; no DB access. */
import type { Creative, Article } from '@budgettrellis/database';
import type { Block } from '@budgettrellis/content-engine';
import {
  buildFactSheet,
  type CreativeSpec,
  type CreativeFactSheet,
} from '@budgettrellis/creative-engine';

/** Active review candidates; APPROVED remains active until publication. */
export const ACTIVE_STATUSES = [
  'CONCEPT',
  'RENDERED',
  'APPROVED',
  'MATH_BLOCKED',
  'RENDER_BLOCKED',
] as const;

/** History = permanently out of the review batch, kept for audit + learning. */
export const HISTORY_STATUSES = ['REJECTED', 'ARCHIVED', 'SUPERSEDED'] as const;

/** Kept in the gallery and live hash occupancy, without negative learning. */
export const PASSED_OVER_STATUS = 'NOT_SELECTED' as const;

export function isHistoryStatus(status: string): boolean {
  return (HISTORY_STATUSES as readonly string[]).includes(status);
}

export interface ArticleWithBlocks extends Pick<
  Article,
  'id' | 'projectId' | 'title' | 'slug' | 'status' | 'excerpt' | 'seoDescription'
> {
  content: unknown;
}

export function articleBlocks(article: { content: unknown }): Block[] {
  return ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
}

export function factSheetFor(article: {
  title: string;
  content: unknown;
}): CreativeFactSheet | null {
  return buildFactSheet({ title: article.title, blocks: articleBlocks(article) });
}

export function specFromRow(row: Creative): CreativeSpec {
  return {
    family: row.family,
    templateKey: row.templateKey,
    layout: row.layout,
    hookType: (row.hookType || 'NUMBER') as CreativeSpec['hookType'],
    headline: row.headline,
    subtitle: row.subtitle,
    cta: row.cta,
    data: (row.data ?? {}) as CreativeSpec['data'],
    palette: (row.generationMeta as { palette?: string } | null)?.palette ?? 'sage',
  };
}

/** Studio and batch QA share the latest article batch, never falling back to history. */
export function creativeBatchSequence(metadata: unknown): number {
  const value =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>).batchSeq
      : undefined;
  const sequence =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+$/.test(value)
        ? Number(value)
        : 0;
  return Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : 0;
}

export function currentCreativeBatch<
  T extends { articleId: string | null; status: string; generationMeta: unknown },
>(rows: readonly T[], articleId: string) {
  const articleRows = rows.filter((row) => row.articleId === articleId);
  const sequence = (row: T) => creativeBatchSequence(row.generationMeta);
  const batchSeq = articleRows.reduce((latest, row) => Math.max(latest, sequence(row)), 0);
  return {
    batchSeq,
    creatives: articleRows.filter(
      (row) => sequence(row) === batchSeq && !isHistoryStatus(row.status),
    ),
  };
}
