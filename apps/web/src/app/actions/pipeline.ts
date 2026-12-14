'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { enqueueArticleGeneration } from '@budgettrellis/services';

/** Batch-enqueue article generation for selected topics. */
export async function batchGenerateAction(
  topicIds: string[],
): Promise<{ queued: number; errors: string[] }> {
  await requireAdmin();
  const errors: string[] = [];
  let queued = 0;
  for (const id of topicIds) {
    try {
      await enqueueArticleGeneration(id);
      queued++;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'generation failed');
    }
  }
  revalidatePath('/admin/pipeline');
  revalidatePath('/admin/queue');
  return { queued, errors };
}
