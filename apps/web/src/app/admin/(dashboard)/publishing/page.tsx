import Link from 'next/link';
import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge } from '@/components/admin/ui';
import { PublishingStation } from '@/components/admin/PublishingStation';
import { PinterestConnectionBanner } from '@/components/admin/PinterestConnection';
import { BulkPinPublish } from '@/components/admin/BulkPinPublish';
import { pinterestConnectionState, apiPublishableCount } from '@budgettrellis/services';
import { getSessionPins, validatePinReady } from '@budgettrellis/services';
import {
  PrepareScheduleButton,
  PackButton,
  ConceptTools,
} from '@/components/admin/PublishingTools';

export const dynamic = 'force-dynamic';

/**
 * Publishing Station: Focus Mode for today's session, the week scheduler,
 * concept pipeline per article, and Publishing Pack export. Manual Pinterest
 * publishing only — this page prepares everything and records outcomes.
 */
export default async function PublishingPage() {
  const db = getDb();
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const weekEnd = new Date(dayStart.getTime() + 7 * 86_400_000);

  // Focus Mode invariant: the carousel contains ONLY pins that still require
  // operator action. Terminal/handled statuses (PUBLISHED, SKIPPED, FAILED)
  // stay preserved in the scheduler/history and the database — they simply
  // never enter the work queue.
  const ACTIONABLE_PIN_STATUSES = ['READY', 'SCHEDULED', 'NEEDS_ATTENTION'] as const;
  const [todayPins, weekPins, articles, concepts, boards] = await Promise.all([
    getSessionPins({ from: dayStart, to: dayEnd, statuses: [...ACTIONABLE_PIN_STATUSES] }),
    db.pin.findMany({
      where: {
        scheduledFor: { gte: dayStart, lte: weekEnd },
        status: { in: ['READY', 'SCHEDULED'] },
      },
      orderBy: { scheduledFor: 'asc' },
      include: {
        board: { select: { name: true } },
        creative: { select: { concept: { select: { angle: true } } } },
      },
      take: 100,
    }),
    db.article.findMany({
      where: { status: { in: ['READY', 'PUBLISHED'] } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, status: true },
    }),
    db.creativeConcept.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        article: { select: { title: true } },
        creatives: { select: { id: true, status: true } },
      },
    }),
    db.board.findMany({ orderBy: { name: 'asc' } }),
  ]);

  const [pinterestConnection, publishable] = await Promise.all([
    pinterestConnectionState(),
    apiPublishableCount(),
  ]);
  const validations = await Promise.all(
    todayPins.filter((p) => p.status === 'READY').map((p) => validatePinReady(p.pinId)),
  );
  const issues = validations.filter((v) => !v.ready);

  const todayBoardsWithIds = new Set(boards.filter((b) => b.externalId).map((b) => b.slug));
  const pinExtras = await db.pin.findMany({
    where: { id: { in: todayPins.map((p) => p.pinId) } },
    select: { id: true, externalId: true, failedReason: true, status: true },
  });
  const extrasById = new Map(pinExtras.map((p) => [p.id, p]));
  const focusPins = todayPins.map((p) => ({
    pinId: p.pinId,
    sequence: p.sequence,
    scheduledFor: p.scheduledFor ? p.scheduledFor.toISOString() : null,
    boardName: p.boardName,
    title: p.title,
    description: p.description,
    destinationUrl: p.destinationUrl,
    imageUrl: p.imageUrl ? `/api/creatives/${p.creativeId}/png` : null,
    imageFilename: p.imageFilename,
    articleTitle: p.articleTitle,
    angle: p.angle,
    status: extrasById.get(p.pinId)?.status ?? p.status,
    boardHasExternalId: todayBoardsWithIds.has(p.boardSlug ?? ''),
    failedReason: extrasById.get(p.pinId)?.failedReason ?? null,
    externalId: extrasById.get(p.pinId)?.externalId ?? null,
  }));
  void publishable;

  const byDay = new Map<string, typeof weekPins>();
  for (const p of weekPins) {
    const key = p.scheduledFor ? p.scheduledFor.toISOString().slice(0, 10) : 'unscheduled';
    byDay.set(key, [...(byDay.get(key) ?? []), p]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="admin-pagehead">
          <div>
            <h1>Publishing Station</h1>
            <p>Review creatives, copy captions, and mark pins published.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <PrepareScheduleButton />
          <PackButton range="today" label="Download pack — today" />
          <PackButton range="7d" label="Download pack — 7 days" />
        </div>
      </div>

      {issues.length > 0 ? (
        <div className="rounded-lg border border-warn bg-warning/15 p-3 text-sm text-warn">
          <b>{issues.length} pin(s) have pre-publish issues:</b>{' '}
          {issues
            .slice(0, 3)
            .map((v) => `${v.issues.join(', ')}`)
            .join(' · ')}
          {issues.length > 3 ? ' …' : ''}
        </div>
      ) : null}

      <PinterestConnectionBanner
        connection={pinterestConnection}
        publishable={publishable}
        boards={boards.map((b) => ({ name: b.name, externalId: b.externalId }))}
      />

      {todayPins.length > 0 ? (
        <BulkPinPublish
          connected={pinterestConnection.connected}
          pins={todayPins
            .filter(
              (p) =>
                extrasById.get(p.pinId)?.status === 'READY' ||
                p.status === 'READY' ||
                p.status === 'SCHEDULED',
            )
            .filter((p) => {
              const board = boards.find((b) => b.name === p.boardName);
              return board?.externalId;
            })
            .map((p) => ({
              pinId: p.pinId,
              title: p.title,
              boardName: p.boardName,
              status: p.status,
              boardHasExternalId: true,
            }))}
        />
      ) : null}

      <AdminCard title={`Focus Mode — ${todayPins.length} pin(s) today`}>
        <PublishingStation pins={focusPins} />
      </AdminCard>

      <AdminCard title={`Scheduler — next 7 days (${weekPins.length} scheduled)`}>
        {weekPins.length === 0 ? (
          <p className="text-sm text-fg-muted">
            Nothing scheduled yet. Approve creatives, then press Prepare schedule.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {[...byDay.entries()].map(([day, pins]) => (
              <div key={day} className="rounded-lg border border-line-soft bg-surface p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-fg-muted">
                  {day} · {pins.length}
                </p>
                <ul className="space-y-1.5 text-sm">
                  {pins.map((p) => (
                    <li key={p.id} className="flex items-start justify-between gap-2">
                      <span>
                        <span className="text-xs text-fg-muted">
                          {p.scheduledFor?.toTimeString().slice(0, 5)}
                        </span>{' '}
                        {p.overrideTitle ?? p.title}
                        <span className="block text-xs text-fg-muted">
                          {p.board?.name ?? '⚠ no board'}
                          {p.creative.concept?.angle ? ` · ${p.creative.concept.angle}` : ''}
                        </span>
                      </span>
                      <StatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      {concepts.length > 0 || articles.length > 0 ? (
        <details className="rounded-lg border border-line-soft bg-surface">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-bold text-fg-muted">
            Earlier concept workflow ({concepts.length}) · use Creative Studio for current work
          </summary>
          <div className="border-t border-line-soft p-4">
            <div className="space-y-4">
              {articles.map((a) => (
                <ConceptTools key={a.id} articleId={a.id} articleTitle={a.title} />
              ))}
              {concepts.length > 0 ? (
                <table className="admin-table">
                  <thead>
                    <tr className="border-b border-line-soft text-left text-xs uppercase text-fg-muted">
                      <th className="py-1 pr-3">Concept</th>
                      <th className="py-1 pr-3">Angle</th>
                      <th className="py-1 pr-3">Visual</th>
                      <th className="py-1 pr-3">Status</th>
                      <th className="py-1">Creatives</th>
                    </tr>
                  </thead>
                  <tbody>
                    {concepts.map((c) => (
                      <tr key={c.id} className="border-b border-line/50">
                        <td className="py-1.5 pr-3">
                          <p className="font-medium">{c.headline}</p>
                          <p className="text-xs text-fg-muted">{c.article.title}</p>
                        </td>
                        <td className="py-1.5 pr-3 text-fg-muted">{c.angle}</td>
                        <td className="py-1.5 pr-3">
                          <span className="rounded bg-brand/10 px-1.5 py-0.5 text-xs font-mono">
                            {c.visualStrategy}
                          </span>
                        </td>
                        <td className="py-1.5 pr-3">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="py-1.5 text-fg-muted">{c.creatives.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
          </div>
        </details>
      ) : null}

      <AdminCard title={`Board registry (${boards.length})`}>
        <p className="mb-2 text-xs text-fg-muted">
          Internal records — configure category mappings so board recommendation is deterministic.
          Not verified against Pinterest.
        </p>
        <ul className="grid gap-1 text-sm md:grid-cols-2">
          {boards.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between rounded border border-line/60 px-2 py-1"
            >
              <span>
                {b.name}{' '}
                {b.categorySlug ? (
                  <span className="text-xs text-fg-muted">← {b.categorySlug}</span>
                ) : null}
              </span>
              <span
                className={`text-xs font-semibold ${b.enabled ? 'text-brand-strong' : 'text-danger-warm'}`}
              >
                {b.enabled ? 'enabled' : 'off'}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-fg-muted">
          Board mapping is edited in{' '}
          <Link href="/admin/settings" className="text-brand underline">
            Settings
          </Link>
          .
        </p>
      </AdminCard>
    </div>
  );
}
