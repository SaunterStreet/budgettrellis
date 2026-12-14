'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import {
  markPinScheduledExternally,
  markPinPublishedImpl,
  skipPin,
  flagPinNeedsAttention,
  overridePin,
  prepareSchedule,
  generateMarketingConcepts,
  approveConcept,
} from '@budgettrellis/services';
import { getDb } from '@budgettrellis/database';
import { enqueue } from '@budgettrellis/queue';

const actionSchema = z.object({
  pinId: z.string().min(1),
  action: z.enum(['scheduled', 'published', 'skip', 'attention']),
});

export async function pinAction(formData: FormData): Promise<{ error?: string }> {
  const user = await requireAdmin();
  const parsed = actionSchema.safeParse({
    pinId: formData.get('pinId'),
    action: formData.get('action'),
  });
  if (!parsed.success) return { error: 'invalid input' };
  const { pinId, action } = parsed.data;
  const db = getDb();
  if (action === 'scheduled') await markPinScheduledExternally([pinId]);
  if (action === 'published')
    await markPinPublishedImpl(pinId, (formData.get('pinUrl') as string) || undefined);
  if (action === 'skip') await skipPin(pinId);
  if (action === 'attention')
    await flagPinNeedsAttention(pinId, String(formData.get('reason') ?? 'operator flagged'));
  await db.auditLog.create({
    data: {
      userId: user.id,
      action: `publishing.${action}`,
      entityType: 'Pin',
      entityId: pinId,
    },
  });
  revalidatePath('/admin/publishing');
  return {};
}

export async function overridePinAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await overridePin(formData.get('pinId') as string, {
    ...(formData.get('overrideTitle')
      ? { overrideTitle: String(formData.get('overrideTitle')).slice(0, 200) }
      : {}),
    ...(formData.get('overrideDescription')
      ? { overrideDescription: String(formData.get('overrideDescription')).slice(0, 800) }
      : {}),
  });
  revalidatePath('/admin/publishing');
}

export async function prepareScheduleAction(): Promise<{ assigned: number; skipped: number }> {
  await requireAdmin();
  const from = new Date();
  const to = new Date(from.getTime() + 7 * 86_400_000);
  const result = await prepareSchedule({ from, to });
  revalidatePath('/admin/publishing');
  return result;
}

export async function generateConceptsAction(
  formData: FormData,
): Promise<{ created?: number; error?: string }> {
  await requireAdmin();
  const articleId = String(formData.get('articleId') ?? '');
  const count = Math.max(1, Math.min(10, Number(formData.get('count') ?? 6)));
  if (!articleId) return { created: 0, error: 'articleId required' };
  const result = await generateMarketingConcepts(articleId, count);
  revalidatePath('/admin/publishing');
  revalidatePath('/admin/studio');
  return { created: result.created.length };
}

export async function setConceptStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await approveConcept(String(formData.get('conceptId')), formData.get('approve') === '1');
  revalidatePath('/admin/publishing');
  revalidatePath('/admin/studio');
}

/** Render finals for APPROVED concepts of an article (code + AI-assisted mix). */
export async function renderConceptCreativesAction(
  formData: FormData,
): Promise<{ queued: number; error?: string }> {
  await requireAdmin();
  const articleId = String(formData.get('articleId') ?? '');
  if (!articleId) return { queued: 0, error: 'articleId required' };
  const db = getDb();
  const concepts = await db.creativeConcept.findMany({
    where: { articleId, status: 'APPROVED' },
    select: { id: true },
  });
  let queued = 0;
  for (const c of concepts) {
    await enqueue({ type: 'GENERATE_CREATIVE', payload: { articleId, conceptId: c.id } });
    queued += 1;
  }
  revalidatePath('/admin/queue');
  return { queued };
}
