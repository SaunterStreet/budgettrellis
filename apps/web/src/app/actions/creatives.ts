'use server';

import { randomUUID } from 'node:crypto';

import { revalidatePath } from 'next/cache';
import { getDb } from '@budgettrellis/database';
import { enqueue } from '@budgettrellis/queue';
import {
  approveCreative,
  getV4Policy,
  enqueueV4Batch,
  enqueueArtifactSelection,
  archiveCreative,
  assignBoardRecommendation,
  assessCreativeSimilarity,
  createPinFromCreative,
  generateConceptsForArticle,
  guardCreativeMath,
  recomposeCreative,
  rejectCreative,
  setCreativeSelection,
  validateBatchDiversity,
  validateCreativePublishSafety,
} from '@budgettrellis/services';
import { requireAdmin } from '@/lib/auth';

/**
 * Generate a new review batch: AI candidate pool → deterministic filter →
 * finalists rendered. The message is the funnel, so the operator always sees
 * WHY the batch looks the way it does — never a bare "0 created".
 */
export async function generateConceptsAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const articleId = String(formData.get('articleId'));
  const count = Math.max(1, Math.min(8, Number(formData.get('count') ?? 6)));
  if (!articleId) return { error: 'Missing article.' };
  try {
    if ((await getV4Policy()).grammar) {
      const result = await enqueueV4Batch(articleId, count);
      revalidatePath('/admin/studio');
      revalidatePath('/admin/queue');
      return {
        message: result.reused
          ? 'A batch is already queued or running.'
          : `Creative batch queued (${count} creatives). Planning and rendering run in the worker; nothing is published.`,
      };
    }
    const result = await generateConceptsForArticle(articleId, count);
    revalidatePath('/admin/studio');
    return {
      message: `Batch ${result.batchSeq ?? '?'}: ${result.created.length} new creatives queued for render — ${result.summary ?? 'funnel unavailable'}.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Concept generation failed.' };
  }
}

/** Explicit operator-only artifact selection. No exact final quota or legacy PHOTO stage. */
export async function selectArtifactCandidatesAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const articleId = String(formData.get('articleId') ?? '').trim();
  if (!articleId) return { error: 'Choose an article.' };
  try {
    const result = await enqueueArtifactSelection(articleId);
    refreshStudio(articleId);
    revalidatePath('/admin/queue');
    return {
      message: result.reused
        ? 'Creative generation is already queued or running for this article.'
        : 'Creative portfolio queued. QA-clean primary and useful secondary options will be offered where supported. Nothing is approved or published.',
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Artifact selection could not be queued.',
    };
  }
}

/** Rendering uses Playwright — always through the worker queue. */
export async function enqueueRenderAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  if (!creativeId) return;
  await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId } });
  revalidatePath('/admin/studio');
  revalidatePath('/admin/queue');
}

export async function enqueueRenderBatchAction(formData: FormData): Promise<{ message?: string }> {
  await requireAdmin();
  const articleId = String(formData.get('articleId'));
  if (!articleId) return {};
  const creatives = await getDb().creative.findMany({
    where: { articleId, status: { in: ['CONCEPT', 'APPROVED', 'RENDER_BLOCKED', 'MATH_BLOCKED'] } },
    select: { id: true },
  });
  for (const c of creatives) {
    await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId: c.id } });
  }
  revalidatePath('/admin/studio');
  revalidatePath('/admin/queue');
  return { message: `Queued ${creatives.length} renders.` };
}

export async function approveCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    await approveCreative(creativeId);
    refreshStudio(String(formData.get('articleId') ?? '') || null);
    return { message: 'Approved ✓ (publish still requires the per-pin safety check)' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Approval failed.' };
  }
}

export async function archiveCreativeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  if (!creativeId) return;
  await archiveCreative(creativeId);
  revalidatePath('/admin/studio');
}

export async function createPinFromCreativeAction(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  const boardId = String(formData.get('boardId') ?? '') || undefined;
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    await createPinFromCreative(creativeId, { boardId });
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Pin creation failed.' };
  }
  revalidatePath('/admin/pins');
  return {};
}

// ---------------------------------------------------------------------------
// Pinterest Engine V2 operator actions
// ---------------------------------------------------------------------------

function refreshStudio(articleId: string | null): void {
  revalidatePath('/admin/studio');
  if (articleId) {
    revalidatePath(`/admin/studio?articleId=${articleId}`);
    revalidatePath(`/admin/articles/${articleId}`);
  }
}

/** An acceptable option passed over for taste never becomes rejection memory. */
export async function notSelectCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  return creativeSelectionAction(formData, 'NOT_SELECTED');
}

/** Return to pending human review; approval remains a separate gated action. */
export async function reconsiderCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  return creativeSelectionAction(formData, 'RECONSIDER');
}

async function creativeSelectionAction(
  formData: FormData,
  selection: 'NOT_SELECTED' | 'RECONSIDER',
) {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId') ?? '').trim();
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    await setCreativeSelection(
      creativeId,
      selection,
      String(formData.get('expectedUpdatedAt') ?? ''),
    );
    const row = await getDb().creative.findUniqueOrThrow({
      where: { id: creativeId },
      select: { articleId: true },
    });
    refreshStudio(row.articleId);
    return {
      message:
        selection === 'NOT_SELECTED'
          ? 'Not selected. Kept as an acceptable option; rejection history is unchanged.'
          : 'Returned to review. Approval and publishing remain separate.',
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Selection could not be changed.' };
  }
}

/** Run all deterministic guards on one creative (math + similarity + board). */
export async function runGuardsAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  if (!creativeId) return { error: 'Missing creative.' };
  const articleId = String(formData.get('articleId') ?? '') || null;
  try {
    const math = await guardCreativeMath(creativeId);
    const similarity = await assessCreativeSimilarity(creativeId);
    const board = await assignBoardRecommendation(creativeId);
    refreshStudio(articleId);
    const bits = [`math ${math.status}`];
    if (math.repaired?.length) bits.push(`repaired ${math.repaired.join(', ')}`);
    bits.push(
      `similarity ${similarity.state}`,
      `board ${board.boardName ?? '—'} (${Math.round((board.confidence ?? 0) * 100)}%)`,
    );
    return { message: bits.join(' · ') };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Guards failed.' };
  }
}

/** Deterministic V2 recomposition: fact-sheet-driven, free, reproducible. */
export async function recomposeCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  const variant = String(formData.get('variant') ?? '') || undefined;
  const articleId = String(formData.get('articleId') ?? '') || null;
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    const result = await recomposeCreative(creativeId, { variant });
    if (!result.ok) return { error: result.reason };
    await guardCreativeMath(creativeId);
    await assessCreativeSimilarity(creativeId);
    await assignBoardRecommendation(creativeId);
    refreshStudio(articleId);
    return { message: `Recomposed as ${result.spec.templateKey} (${result.variant}).` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Recompose failed.' };
  }
}

/** REWORK = create a materially different SUCCESSOR (old → SUPERSEDED, lineage kept). */
export async function reworkCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  const mode = String(formData.get('mode') ?? 'LAYOUT');
  const articleId = String(formData.get('articleId') ?? '') || null;
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    if (!['HOOK', 'COPY', 'LAYOUT', 'VISUAL', 'FULL_REWORK'].includes(mode))
      return { error: 'Unknown rework mode' };
    const current = await getDb().creative.findUniqueOrThrow({
      where: { id: creativeId },
      select: { templateKey: true },
    });
    if (current.templateKey === 'artifact@1')
      return {
        error:
          'Legacy rework cannot preserve an article-bound artifact. Use Find useful pins to evaluate another presentation; this creative remains unchanged.',
      };
    const { enqueue } = await import('@budgettrellis/queue');
    const job = await enqueue({
      type: 'GENERATE_CREATIVE',
      payload: { operation: 'REWORK', creativeId, mode, requestId: randomUUID() },
      maxAttempts: 1,
    });
    refreshStudio(articleId);
    return {
      message: `Rework queued (${job.id}). Parent stays active until replacement QA passes. See Queue for the result or failure reasons.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Rework failed.' };
  }
}

/** REJECT with a reason + optional note — persisted as learning data forever. */
export async function rejectCreativeAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  const reason = String(formData.get('reason') ?? 'OTHER');
  const note = String(formData.get('note') ?? '');
  const articleId = String(formData.get('articleId') ?? '') || null;
  if (!creativeId) return { error: 'Missing creative.' };
  try {
    await rejectCreative(creativeId, { reason, note });
    refreshStudio(articleId);
    return { message: `Rejected (${reason}) — kept in history so the next batch learns from it.` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Reject failed.' };
  }
}

/** Read-only current-batch QA; individual guards remain in their explicit review actions. */
export async function validateBatchAction(formData: FormData): Promise<{
  message?: string;
  error?: string;
  batch?: Awaited<ReturnType<typeof validateBatchDiversity>>;
}> {
  await requireAdmin();
  const articleId = String(formData.get('articleId'));
  if (!articleId) return { error: 'Missing article.' };
  try {
    const batch = await validateBatchDiversity(articleId, { persist: false });
    refreshStudio(articleId);
    return {
      batch,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Batch validation failed.' };
  }
}

/** Publish-safety preview for one creative (never creates a Pin). */
export async function publishSafetyAction(formData: FormData): Promise<{ message?: string }> {
  await requireAdmin();
  const creativeId = String(formData.get('creativeId'));
  if (!creativeId) return {};
  const result = await validateCreativePublishSafety(creativeId);
  refreshStudio(null);
  return {
    message: result.ready
      ? 'Ready for publish pipeline ✓'
      : `Not ready: ${result.issues.join('; ')}`,
  };
}

/** Read-only plan preview; never queues or executes a repair. */
export async function previewBatchRepairAction(formData: FormData) {
  await requireAdmin();
  const { previewBatchRepair } = await import('@budgettrellis/services');
  return previewBatchRepair(String(formData.get('articleId')));
}
