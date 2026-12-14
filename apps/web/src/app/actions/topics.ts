'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@budgettrellis/database';
import { enqueueArticleGeneration, generateBriefForTopic } from '@budgettrellis/services';
import { slugify } from '@budgettrellis/shared';
import { requireAdmin } from '@/lib/auth';

const topicSchema = z.object({
  title: z.string().min(8).max(160),
  categorySlug: z.string().max(80),
  primaryKeyword: z.string().max(120).optional().default(''),
  secondaryKeywords: z.string().max(400).optional().default(''),
  searchIntent: z.string().max(120).optional().default('informational'),
  pinterestIntent: z.string().max(120).optional().default(''),
  priority: z.coerce.number().int().min(1).max(5).optional().default(3),
  notes: z.string().max(2000).optional().default(''),
});

export async function createTopicAction(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const parsed = topicSchema.safeParse({
    title: formData.get('title'),
    categorySlug: formData.get('categorySlug'),
    primaryKeyword: formData.get('primaryKeyword') ?? '',
    secondaryKeywords: formData.get('secondaryKeywords') ?? '',
    searchIntent: formData.get('searchIntent') ?? 'informational',
    pinterestIntent: formData.get('pinterestIntent') ?? '',
    priority: formData.get('priority') ?? 3,
    notes: formData.get('notes') ?? '',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid topic.' };
  }
  const db = getDb();
  const project = await db.project.findFirstOrThrow();
  const category = await db.category.findFirst({
    where: { projectId: project.id, slug: parsed.data.categorySlug },
  });
  try {
    await db.topic.create({
      data: {
        projectId: project.id,
        title: parsed.data.title.trim(),
        categoryId: category?.id ?? null,
        primaryKeyword: parsed.data.primaryKeyword || parsed.data.title.toLowerCase(),
        secondaryKeywords: parsed.data.secondaryKeywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8),
        searchIntent: parsed.data.searchIntent,
        pinterestIntent: parsed.data.pinterestIntent,
        priority: parsed.data.priority,
        notes: parsed.data.notes,
      },
    });
  } catch (error) {
    if (error instanceof Error && /unique/i.test(error.message)) {
      return { error: 'A topic with this title already exists.' };
    }
    throw error;
  }
  revalidatePath('/admin/topics');
  return {};
}

export async function updateTopicPriorityAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id'));
  const priority = Number(formData.get('priority'));
  if (!id || !Number.isFinite(priority)) return;
  await getDb().topic.update({
    where: { id },
    data: { priority: Math.max(1, Math.min(5, Math.round(priority))) },
  });
  revalidatePath('/admin/topics');
}

export async function rejectTopicAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id'));
  if (!id) return;
  await getDb().topic.update({ where: { id }, data: { status: 'REJECTED' } });
  revalidatePath('/admin/topics');
}

/** Briefs are fast and deterministic — run inline for instant feedback. */
export async function generateBriefAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const topicId = String(formData.get('topicId'));
  if (!topicId) return;
  await generateBriefForTopic(topicId);
  revalidatePath('/admin/topics');
}

/** Articles can take longer — always through the job queue. */
export async function enqueueArticleAction(
  formData: FormData,
): Promise<{ created: boolean; status?: string }> {
  await requireAdmin();
  const topicId = String(formData.get('topicId'));
  if (!topicId) return { created: false };
  const { created, job } = await enqueueArticleGeneration(topicId);
  revalidatePath('/admin/topics');
  revalidatePath('/admin/queue');
  return { created, status: job.status };
}

export async function topicSlugHint(title: string): Promise<string> {
  return slugify(title);
}
