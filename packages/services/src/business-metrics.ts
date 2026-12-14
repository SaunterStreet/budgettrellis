/**
 * Business metrics & revenue attribution (business loop Parts 11-13).
 *
 * The join chain: Creative (publicId + generationMeta composition) → Pin →
 * PinAnalyticsDaily (Pinterest metrics) + AttributionEvent (first-party
 * visits) → RevenueDaily (actual provider revenue) → ESTIMATED per-creative
 * revenue via daily revenue-per-pageview share.
 *
 * Estimates are always labeled estimates. Actual provider revenue is never
 * presented as per-creative fact. Small samples read INSUFFICIENT_DATA.
 */
import { getDb } from '@budgettrellis/database';
import { analyticsDateWindow } from '@budgettrellis/shared';

export const MIN_IMPRESSIONS_FOR_RATES = 100;
export const MIN_IMPRESSIONS_FOR_WINNER = 500;

export type BusinessDimension =
  | 'creative'
  | 'article'
  | 'board'
  | 'templateFamily'
  | 'compositionArchetype'
  | 'hookType'
  | 'visualStrategy'
  | 'experimentFamily';

export interface BusinessRow {
  key: string;
  impressions: number;
  saves: number;
  pinClicks: number;
  outboundClicks: number;
  attributedSessions: number;
  engagedSessions: number;
  engagedSeconds: number;
  articleViews: number;
  monetizedPageviews: number;
  actualRevenueCents: number;
  estimatedRevenueCents: number;
  /** Rate verdict — INSUFFICIENT_DATA when the sample is too small. */
  sample: 'OK' | 'INSUFFICIENT_DATA';
}

export interface BusinessReport {
  dimension: BusinessDimension;
  days: number;
  rows: BusinessRow[];
  totals: Omit<BusinessRow, 'key' | 'sample'>;
  methodology: string;
  revenueAvailable: boolean;
  unmatchedAttributionEvents: number;
}

const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

function emptyRow(key: string): BusinessRow {
  return {
    key,
    impressions: 0,
    saves: 0,
    pinClicks: 0,
    outboundClicks: 0,
    attributedSessions: 0,
    engagedSessions: 0,
    engagedSeconds: 0,
    articleViews: 0,
    monetizedPageviews: 0,
    actualRevenueCents: 0,
    estimatedRevenueCents: 0,
    sample: 'INSUFFICIENT_DATA',
  };
}

interface CreativeContext {
  id: string;
  publicId: string | null;
  articleId: string | null;
  templateKey: string;
  hookType: string;
  boardSlug: string | null;
  experimentFamily: string | null;
  compositionArchetype: string | null;
  visualMode: string | null;
  headline: string;
}

/**
 * Estimated attribution: for each day, creative estimated revenue =
 * dayRevenue × (creative attributed article views ÷ site pageviews that day).
 * Only days with site pageviews > 0 contribute. Clearly an estimate.
 */
export function estimateCreativeRevenue(
  attributionByDay: Map<string, Map<string, number>>, // day -> creativePublicId -> views
  revenueDays: {
    date: string;
    revenueCents: number;
    pageviews: number;
    provider: string;
    site: string;
    isDemo: boolean;
  }[],
): Map<string, number> {
  // One revenue number per day (sum across providers, demo excluded).
  const dayRevenue = new Map<string, { cents: number; pageviews: number }>();
  for (const r of revenueDays) {
    if (r.isDemo) continue;
    const agg = dayRevenue.get(r.date) ?? { cents: 0, pageviews: 0 };
    agg.cents += r.revenueCents;
    agg.pageviews += r.pageviews;
    dayRevenue.set(r.date, agg);
  }
  const estimates = new Map<string, number>();
  for (const [day, creatives] of attributionByDay) {
    const rev = dayRevenue.get(day);
    if (!rev || rev.pageviews <= 0) continue;
    for (const [publicId, views] of creatives) {
      const share = (rev.cents * views) / rev.pageviews;
      estimates.set(publicId, (estimates.get(publicId) ?? 0) + share);
    }
  }
  return estimates;
}

const METHODOLOGY =
  'Estimated creative revenue = daily provider revenue × (creative attributed article views ÷ site pageviews that day). ' +
  'Actual revenue is provider-reported total and is never split exactly; estimates are clearly labeled and never presented as provider fact.';

export async function businessReport(
  opts: { days?: number; dimension?: BusinessDimension; articleId?: string; now?: Date } = {},
): Promise<BusinessReport> {
  const db = getDb();
  const days = Math.min(365, Math.max(1, opts.days ?? 30));
  const dimension = opts.dimension ?? 'creative';
  const window = analyticsDateWindow(days, opts.now);

  const [pinRows, events, revenueDays, creatives] = await Promise.all([
    db.pinAnalyticsDaily.findMany({
      where: { date: window, isDemo: false },
      include: {
        pin: {
          select: {
            creativeId: true,
            board: { select: { slug: true } },
            creative: { select: { conceptId: true } },
          },
        },
      },
    }),
    db.attributionEvent.findMany({
      where: { day: window },
      select: {
        event: true,
        anonId: true,
        creativePublicId: true,
        day: true,
        secondsBucket: true,
        articleId: true,
      },
    }),
    db.revenueDaily.findMany({
      where: { date: window, site: 'main' },
      select: {
        date: true,
        revenueCents: true,
        pageviews: true,
        provider: true,
        site: true,
        isDemo: true,
      },
    }),
    db.creative.findMany({
      where: opts.articleId ? { articleId: opts.articleId } : undefined,
      select: {
        id: true,
        publicId: true,
        articleId: true,
        templateKey: true,
        hookType: true,
        headline: true,
        concept: { select: { experimentFamily: true } },
        pins: { select: { board: { select: { slug: true } } } },
        generationMeta: true,
      },
    }),
  ]);

  const byId = new Map<string, CreativeContext>();
  for (const c of creatives) {
    const meta =
      (c.generationMeta as { composition?: { archetype?: string }; visualMode?: string } | null) ??
      {};
    byId.set(c.id, {
      id: c.id,
      publicId: c.publicId,
      articleId: c.articleId,
      templateKey: c.templateKey,
      hookType: c.hookType || '—',
      boardSlug:
        new Set(c.pins.map((p) => p.board?.slug).filter(Boolean)).size === 1
          ? (c.pins.find((p) => p.board)?.board?.slug ?? null)
          : null,
      experimentFamily: c.concept?.experimentFamily ?? null,
      compositionArchetype: meta.composition?.archetype ?? null,
      visualMode: meta.visualMode ?? null,
      headline: c.headline,
    });
  }

  // Pinterest metrics per creative.
  const rows = new Map<string, BusinessRow>();
  const rowFor = (key: string): BusinessRow => {
    let row = rows.get(key);
    if (!row) {
      row = emptyRow(key);
      rows.set(key, row);
    }
    return row;
  };
  const dimensionKey = (ctx: CreativeContext | undefined): string | null => {
    if (!ctx) return null;
    switch (dimension) {
      case 'creative':
        return ctx.publicId ? `${ctx.publicId} · ${ctx.headline.slice(0, 40)}` : null;
      case 'article':
        return ctx.articleId ?? null;
      case 'board':
        return ctx.boardSlug;
      case 'templateFamily':
        return ctx.templateKey.split('.')[0] ?? '—';
      case 'compositionArchetype':
        return ctx.compositionArchetype ?? '(unknown)';
      case 'hookType':
        return ctx.hookType;
      case 'visualStrategy':
        return ctx.visualMode ?? '(unknown)';
      case 'experimentFamily':
        return ctx.experimentFamily ?? '(none)';
    }
  };
  for (const pr of pinRows) {
    const ctx = byId.get(pr.pin.creativeId);
    const key = dimension === 'board' ? (pr.pin.board?.slug ?? '(no board)') : dimensionKey(ctx);
    if (!key) continue;
    const row = rowFor(key);
    row.impressions += pr.impressions;
    row.saves += pr.saves;
    row.pinClicks += pr.pinClicks;
    row.outboundClicks += pr.outboundClicks;
  }

  // Attribution events: sessions per creative public id.
  const attributionByDay = new Map<string, Map<string, number>>();
  const sessions = new Map<string, Set<string>>();
  const engaged = new Map<string, Set<string>>();

  const byPublicId = new Map(
    [...byId.values()].filter((c) => c.publicId).map((c) => [c.publicId!, c]),
  );
  let unmatchedAttributionEvents = 0;
  for (const e of events) {
    const day = dayKey(e.day);
    const ctx = e.creativePublicId ? byPublicId.get(e.creativePublicId) : undefined;
    // A conflicting article owner never inherits a creative attribution.
    const bound = ctx && (!e.articleId || ctx.articleId === e.articleId) ? ctx : undefined;
    const key = bound ? dimensionKey(bound) : dimension === 'article' ? e.articleId : null;
    if (!key) {
      unmatchedAttributionEvents++;
      continue;
    }
    const row = rowFor(key);
    if (e.event === 'ARTICLE_VIEW') {
      row.articleViews++;
      row.monetizedPageviews++; // compatibility field: attributed views, not verified monetization
      if (bound?.publicId) {
        const perDay = attributionByDay.get(day) ?? new Map<string, number>();
        perDay.set(bound.publicId, (perDay.get(bound.publicId) ?? 0) + 1);
        attributionByDay.set(day, perDay);
      }
    }
    // Cookie identity measures unique visitors, not reconstructed sessions.
    const credit = (map: Map<string, Set<string>>) => {
      const set = map.get(key) ?? new Set<string>();
      set.add(e.anonId);
      map.set(key, set);
    };
    if (e.event === 'LANDING') credit(sessions);
    if (e.event === 'ENGAGED' || e.event === 'SCROLL_75') credit(engaged);
    if (e.event === 'ENGAGED' && e.secondsBucket != null) row.engagedSeconds += e.secondsBucket;
  }

  // Estimated revenue per creative public id → dimension rows.
  const revenueRows = revenueDays.map((r) => ({
    date: dayKey(r.date),
    revenueCents: r.revenueCents,
    pageviews: r.pageviews,
    provider: r.provider,
    site: r.site,
    isDemo: r.isDemo,
  }));
  const estimates = estimateCreativeRevenue(attributionByDay, revenueRows);
  const actualTotal = revenueRows.filter((r) => !r.isDemo).reduce((s, r) => s + r.revenueCents, 0);

  for (const row of rows.values()) {
    row.attributedSessions = 0;
    row.engagedSessions = 0;
  }
  for (const [key, set] of sessions) rowFor(key).attributedSessions = set.size;
  for (const [key, set] of engaged) {
    const row = rowFor(key);
    row.engagedSessions = set.size;
  }
  for (const ctx of byId.values()) {
    if (!ctx.publicId) continue;
    const est = Math.round(estimates.get(ctx.publicId) ?? 0);
    const key = dimensionKey(ctx);
    if (key) {
      const row = rowFor(key);
      row.estimatedRevenueCents += est;
    }
  }
  const list = [...rows.values()]
    .map((row) => ({
      ...row,
      sample:
        row.impressions >= MIN_IMPRESSIONS_FOR_RATES
          ? ('OK' as const)
          : ('INSUFFICIENT_DATA' as const),
    }))
    .sort(
      (a, b) =>
        b.impressions -
        b.estimatedRevenueCents / 100 -
        (a.impressions - a.estimatedRevenueCents / 100),
    );

  const totals = list.reduce(
    (acc, row) => ({
      impressions: acc.impressions + row.impressions,
      saves: acc.saves + row.saves,
      pinClicks: acc.pinClicks + row.pinClicks,
      outboundClicks: acc.outboundClicks + row.outboundClicks,
      attributedSessions: acc.attributedSessions + row.attributedSessions,
      engagedSessions: acc.engagedSessions + row.engagedSessions,
      engagedSeconds: acc.engagedSeconds + row.engagedSeconds,
      articleViews: acc.articleViews + row.articleViews,
      monetizedPageviews: acc.monetizedPageviews + row.monetizedPageviews,
      actualRevenueCents: actualTotal,
      estimatedRevenueCents: acc.estimatedRevenueCents + row.estimatedRevenueCents,
    }),
    {
      impressions: 0,
      saves: 0,
      pinClicks: 0,
      outboundClicks: 0,
      attributedSessions: 0,
      engagedSessions: 0,
      engagedSeconds: 0,
      articleViews: 0,
      monetizedPageviews: 0,
      actualRevenueCents: 0,
      estimatedRevenueCents: 0,
    },
  );

  totals.actualRevenueCents = actualTotal;
  return {
    dimension,
    days,
    rows: list,
    totals,
    methodology: METHODOLOGY,
    revenueAvailable: revenueRows.some((r) => !r.isDemo),
    unmatchedAttributionEvents,
  };
}

export interface LearningSummary {
  dimension: BusinessDimension;
  key: string;
  impressions: number;
  saves: number;
  outboundClicks: number;
  saveRate: number | null;
  outboundCtr: number | null;
  verdict: 'WINNER_CANDIDATE' | 'PROMISING' | 'INSUFFICIENT_DATA';
}

/**
 * Deterministic learning summaries for the Creative Engine (Part 13): no
 * black-box optimizer — plain rates with explicit sample gates. Anything
 * under MIN_IMPRESSIONS_FOR_WINNER impressions never gets a winner label.
 */
export async function learningSummaries(opts: { days?: number } = {}): Promise<LearningSummary[]> {
  const dimensions: BusinessDimension[] = [
    'compositionArchetype',
    'hookType',
    'board',
    'visualStrategy',
    'templateFamily',
  ];
  const out: LearningSummary[] = [];
  for (const dimension of dimensions) {
    const report = await businessReport({ days: opts.days ?? 90, dimension });
    for (const row of report.rows) {
      const saveRate = row.impressions > 0 ? row.saves / row.impressions : null;
      const outboundCtr = row.impressions > 0 ? row.outboundClicks / row.impressions : null;
      const verdict: LearningSummary['verdict'] =
        row.impressions < MIN_IMPRESSIONS_FOR_RATES
          ? 'INSUFFICIENT_DATA'
          : row.impressions >= MIN_IMPRESSIONS_FOR_WINNER && saveRate !== null && saveRate > 0.005
            ? 'WINNER_CANDIDATE'
            : 'PROMISING';
      out.push({
        dimension,
        key: row.key,
        impressions: row.impressions,
        saves: row.saves,
        outboundClicks: row.outboundClicks,
        saveRate,
        outboundCtr,
        verdict,
      });
    }
  }
  return out.sort((a, b) => b.impressions - a.impressions);
}
