import { rpm, safeRatio } from '@budgettrellis/shared';

/** Dashboard metric math (all divide-by-zero safe). */

export interface PinPerformance {
  impressions: number;
  saves: number;
  pinClicks: number;
  outboundClicks: number;
}

export interface PinRates {
  saveRate: number; // percent
  outboundCtr: number; // percent
  pinCtr: number; // percent
}

export function pinRates(p: PinPerformance): PinRates {
  return {
    saveRate: safeRatio(p.saves, p.impressions) * 100,
    outboundCtr: safeRatio(p.outboundClicks, p.impressions) * 100,
    pinCtr: safeRatio(p.pinClicks, p.impressions) * 100,
  };
}

export interface RevenueSummary {
  revenueCents: number;
  pageviews: number;
  sessions: number;
  pageRpmCents: number; // RPM in cents for consistent integer display
  sessionRpmCents: number;
}

export function revenueSummary(
  rows: { revenueCents: number; pageviews: number; sessions: number }[],
): RevenueSummary {
  const totals = rows.reduce(
    (acc, r) => ({
      revenueCents: acc.revenueCents + r.revenueCents,
      pageviews: acc.pageviews + r.pageviews,
      sessions: acc.sessions + r.sessions,
    }),
    { revenueCents: 0, pageviews: 0, sessions: 0 },
  );
  const pageRpm = rpm(totals.revenueCents, totals.pageviews);
  const sessionRpm = rpm(totals.revenueCents, totals.sessions);
  return {
    ...totals,
    pageRpmCents: Math.round(pageRpm * 100) / 100,
    sessionRpmCents: Math.round(sessionRpm * 100) / 100,
  };
}

/** Aggregate generation cost totals for a period. */
export function costSummary(rows: { estimatedCostUsd: number | null }[]): number {
  return Math.round(rows.reduce((sum, r) => sum + (r.estimatedCostUsd ?? 0), 0) * 10000) / 10000;
}

/** Estimated gross profit — labeled estimate wherever displayed. */
export function grossProfitEstimateCents(revenueCents: number, generationCostUsd: number): number {
  return Math.round(revenueCents - generationCostUsd * 100);
}

export function sumRange(
  rows: { dateKey: string; value: number }[],
  fromKey: string,
  toKey: string,
): number {
  return rows
    .filter((r) => r.dateKey >= fromKey && r.dateKey <= toKey)
    .reduce((sum, r) => sum + r.value, 0);
}
