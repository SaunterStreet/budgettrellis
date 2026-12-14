import Link from 'next/link';
import { getDb, type Prisma } from '@budgettrellis/database';
import { AdminCard, StatusBadge, MetricCard } from '@/components/admin/ui';
import { PlanQueueButton } from '@/components/admin/PlanQueueButton';
import { PublishKit } from '@/components/admin/PublishKit';
import { BatchPinForm } from '@/components/admin/BatchPinForm';

export const dynamic = 'force-dynamic';

export default async function PinsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const view = (status ?? 'ACTIVE') as string;
  const db = getDb();
  const where: Prisma.PinWhereInput =
    view === 'ALL'
      ? {}
      : view === 'PUBLISHED'
        ? { status: 'PUBLISHED' }
        : view === 'FAILED'
          ? { status: 'FAILED' }
          : { status: { in: ['DRAFT', 'READY', 'SCHEDULED'] } };

  const [pins, counts] = await Promise.all([
    db.pin.findMany({
      where,
      orderBy: [{ scheduledFor: 'asc' }, { createdAt: 'desc' }],
      include: {
        creative: { include: { mediaAsset: true } },
        article: { select: { title: true, slug: true } },
        board: { select: { name: true } },
        analytics: {
          where: { isDemo: false },
          select: { impressions: true, saves: true, outboundClicks: true },
        },
      },
      take: 60,
    }),
    db.pin.groupBy({ by: ['status'], _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="admin-pagehead">
          <div>
            <h1>Pinterest publishing queue</h1>
            <p>Scheduled and published pins, with analytics sync state.</p>
          </div>
        </div>
        <PlanQueueButton />
      </div>

      <div className="grid gap-4 sm:grid-cols-5">
        <MetricCard label="Draft" value={String(count('DRAFT'))} />
        <MetricCard label="Ready" value={String(count('READY'))} tone="warn" />
        <MetricCard label="Scheduled" value={String(count('SCHEDULED'))} />
        <MetricCard label="Published" value={String(count('PUBLISHED'))} tone="good" />
        <MetricCard
          label="Failed"
          value={String(count('FAILED'))}
          tone={count('FAILED') > 0 ? 'bad' : 'default'}
        />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {['ACTIVE', 'PUBLISHED', 'FAILED', 'ALL'].map((v) => (
          <Link
            key={v}
            href={`/admin/pins?status=${v}`}
            className={`rounded-full border px-3 py-1 font-medium ${view === v ? 'border-brand-strong bg-brand-strong text-page' : 'border-line-soft bg-surface text-fg-muted hover:text-brand'}`}
          >
            {v}
          </Link>
        ))}
      </div>

      <BatchPinForm
        pins={pins.filter((p) => p.status === 'DRAFT').map((p) => ({ id: p.id, title: p.title }))}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        {pins.map((pin) => {
          const agg = pin.analytics.reduce(
            (a, r) => ({
              impressions: a.impressions + r.impressions,
              saves: a.saves + r.saves,
              outboundClicks: a.outboundClicks + r.outboundClicks,
            }),
            { impressions: 0, saves: 0, outboundClicks: 0 },
          );
          return (
            <AdminCard key={pin.id} className="break-inside-avoid">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-fg">{pin.title}</p>
                  <p className="text-xs text-fg-muted">
                    {pin.creative.family} · {pin.creative.templateKey} ·{' '}
                    {pin.article?.title ?? 'no article'}
                  </p>
                </div>
                <StatusBadge status={pin.status} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
                <span>Board: {pin.board?.name ?? '—'}</span>
                <span>
                  Scheduled: {pin.scheduledFor ? new Date(pin.scheduledFor).toLocaleString() : '—'}
                </span>
                {pin.publishedAt ? (
                  <span>Published: {new Date(pin.publishedAt).toLocaleString()}</span>
                ) : null}
                {agg.impressions > 0 ? (
                  <span>
                    {agg.impressions.toLocaleString()} impr · {agg.saves.toLocaleString()} saves
                  </span>
                ) : null}
              </div>
              <PublishKit
                pin={{
                  id: pin.id,
                  title: pin.title,
                  description: pin.description,
                  destinationUrl: pin.destinationUrl,
                  altText: pin.altText,
                  imageUrl: pin.creative.mediaAsset?.url ?? null,
                  hasPng: Boolean(pin.creative.mediaAsset),
                  status: pin.status,
                  externalId: pin.externalId,
                  recommendedBoard: null,
                }}
              />
            </AdminCard>
          );
        })}
        {pins.length === 0 ? (
          <AdminCard>
            <p className="py-6 text-center text-sm text-fg-muted">No pins in this view.</p>
          </AdminCard>
        ) : null}
      </div>
    </div>
  );
}
