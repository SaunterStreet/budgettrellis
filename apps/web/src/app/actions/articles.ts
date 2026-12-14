'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@budgettrellis/database';
import {
  approveArticle,
  archiveArticle,
  rejectArticleSource,
  repairArticleQaIssues,
  runArticleQa,
  saveManualArticleEdit,
} from '@budgettrellis/services';
import { requireAdmin } from '@/lib/auth';

export async function rerunQaAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const articleId = String(formData.get('articleId'));
  if (!articleId) return;
  await runArticleQa(articleId);
  revalidatePath(`/admin/articles/${articleId}`);
  revalidatePath('/admin/articles');
}

export async function approveArticleAction(formData: FormData): Promise<{ error?: string }> {
  const user = await requireAdmin();
  const articleId = String(formData.get('articleId'));
  const publish = formData.get('publish') === '1';
  if (!articleId) return { error: 'Missing article.' };
  const result = await approveArticle(articleId, { publish, actorId: user.id });
  if (!result.ok) return { error: result.reason };
  revalidatePath(`/admin/articles/${articleId}`);
  revalidatePath('/admin/articles');
  revalidatePath('/admin');
  return {};
}

export async function archiveArticleAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const articleId = String(formData.get('articleId'));
  if (!articleId) return;
  await archiveArticle(articleId);
  revalidatePath('/admin/articles');
}

const verifySchema = z.object({
  sourceId: z.string().min(1),
  url: z.string().url().max(500),
  title: z.string().max(300).optional().default(''),
});

export async function verifySourceAction(formData: FormData): Promise<{ error?: string }> {
  const user = await requireAdmin();
  const parsed = verifySchema.safeParse({
    sourceId: formData.get('sourceId'),
    url: formData.get('url'),
    title: formData.get('title') ?? '',
  });
  if (!parsed.success) return { error: 'A valid source URL is required.' };
  await getDb().articleSource.update({
    where: { id: parsed.data.sourceId },
    data: {
      url: parsed.data.url,
      title: parsed.data.title,
      status: 'VERIFIED',
      verifiedAt: new Date(),
    },
  });
  await getDb().auditLog.create({
    data: {
      userId: user.id,
      action: 'source.verify',
      entityType: 'ArticleSource',
      entityId: parsed.data.sourceId,
      meta: { url: parsed.data.url },
    },
  });
  revalidatePath('/admin/articles');
  return {};
}

export async function rejectSourceAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const sourceId = String(formData.get('sourceId'));
  if (!sourceId) return;
  await rejectArticleSource(sourceId);
  revalidatePath('/admin/articles');
}

// ---------------------------------------------------------------------------
// QA Repair Loop
// ---------------------------------------------------------------------------

export interface AiFixResult {
  ok: boolean;
  reason?: string;
  newRevisionVersion?: number;
  repairPass?: number;
  provider?: string;
  model?: string;
  promptVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number | null;
  changes?: {
    issueId: string;
    kind: string;
    blockIndex: number | null;
    before: string;
    after: string;
    reason: string;
  }[];
  skipped?: { issueId: string; error: string }[];
  qa?: { score: number; criticalFailures: number; warnings: number; passed: boolean };
}

/** Operator-initiated AI repair pass. Never approves or publishes. */
export async function aiFixAction(formData: FormData): Promise<AiFixResult> {
  const user = await requireAdmin();
  const articleId = String(formData.get('articleId'));
  if (!articleId) return { ok: false, reason: 'Missing article.' };
  const expectedRaw = String(formData.get('expectedRevisionVersion') ?? '');
  const expectedRevisionVersion = /^\d+$/.test(expectedRaw) ? Number(expectedRaw) : undefined;
  const result = await repairArticleQaIssues(articleId, {
    expectedRevisionVersion,
    actorId: user.id,
  });
  revalidatePath(`/admin/articles/${articleId}`);
  revalidatePath('/admin/articles');
  if (!result.ok) return { ok: false, reason: result.reason };
  return {
    ok: true,
    newRevisionVersion: result.newRevisionVersion,
    repairPass: result.repairPass,
    provider: result.provider,
    model: result.model,
    promptVersion: result.promptVersion,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    estimatedCostUsd: result.estimatedCostUsd,
    changes: result.changes,
    skipped: result.skipped,
    qa: result.qa,
  };
}

export interface ManualEditResult {
  ok: boolean;
  reason?: string;
  newRevisionVersion?: number;
}

const manualEditPayload = z.object({
  articleId: z.string().min(1),
  expectedRevisionVersion: z.number().int().min(0),
  title: z.string(),
  excerpt: z.string(),
  seoTitle: z.string(),
  seoDescription: z.string(),
  blocks: z.string(), // JSON-encoded block array from the editor
});

/** Manual editor save: strict validation, new revision, QA invalidated. */
export async function saveManualEditAction(formData: FormData): Promise<ManualEditResult> {
  const user = await requireAdmin();
  const parsed = manualEditPayload.safeParse({
    articleId: formData.get('articleId'),
    expectedRevisionVersion: Number(formData.get('expectedRevisionVersion')),
    title: formData.get('title'),
    excerpt: formData.get('excerpt'),
    seoTitle: formData.get('seoTitle') ?? '',
    seoDescription: formData.get('seoDescription'),
    blocks: formData.get('blocks'),
  });
  if (!parsed.success) return { ok: false, reason: 'Malformed editor payload.' };
  let blocks: unknown;
  try {
    blocks = JSON.parse(parsed.data.blocks);
  } catch {
    return { ok: false, reason: 'Block data is not valid JSON — reload the editor.' };
  }
  const result = await saveManualArticleEdit(parsed.data.articleId, {
    expectedRevisionVersion: parsed.data.expectedRevisionVersion,
    title: parsed.data.title,
    excerpt: parsed.data.excerpt,
    seoTitle: parsed.data.seoTitle,
    seoDescription: parsed.data.seoDescription,
    blocks: Array.isArray(blocks) ? blocks : [],
    actorId: user.id,
  });
  revalidatePath(`/admin/articles/${parsed.data.articleId}`);
  revalidatePath('/admin/articles');
  return result;
}
