import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { enqueue } from '@budgettrellis/queue';
import { enqueueArticleGeneration, planDailyQueue } from '@budgettrellis/services';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  action: z.enum(['plan-pins', 'enqueue-batch', 'recurring-check']),
  date: z.string().date().optional(),
  topicId: z.string().optional(),
  articleId: z.string().optional(),
});

/**
 * Internal automation endpoint for n8n / cron.
 * Protected by INTERNAL_API_TOKEN (checked in middleware).
 *
 * - plan-pins: run the daily pin planner for today (or a given date)
 * - enqueue-batch: enqueue GENERATE_ARTICLE for a topic
 * - recurring-check: enqueue QA re-runs for stale READY articles
 */
export async function POST(request: Request) {
  const expected = process.env['INTERNAL_API_TOKEN'];
  const supplied = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${expected ?? ''}`);
  if (!expected || supplied.length !== wanted.length || !timingSafeEqual(supplied, wanted)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: 'invalid json' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: 'invalid body', issues: parsed.error.issues }, { status: 400 });
  }
  const { action, date, topicId } = parsed.data;

  switch (action) {
    case 'plan-pins': {
      const when = date ? new Date(`${date}T12:00:00Z`) : new Date();
      const result = await planDailyQueue(when);
      return Response.json({ ok: true, ...result });
    }
    case 'enqueue-batch': {
      if (!topicId) return Response.json({ error: 'topicId required' }, { status: 400 });
      const { job, created } = await enqueueArticleGeneration(topicId);
      return Response.json({ ok: true, jobId: job.id, created });
    }
    case 'recurring-check': {
      // Re-run QA on all READY+PUBLISHED articles created over a day ago.
      const { getDb } = await import('@budgettrellis/database');
      const db = getDb();
      const articles = await db.article.findMany({
        where: {
          status: { in: ['READY', 'PUBLISHED'] },
          createdAt: { lt: new Date(Date.now() - 86_400_000) },
        },
        select: { id: true },
        take: 50,
      });
      for (const a of articles) {
        await enqueue({ type: 'QA_ARTICLE', payload: { articleId: a.id } });
      }
      return Response.json({ ok: true, enqueued: articles.length });
    }
  }
}
