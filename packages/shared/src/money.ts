/**
 * Money helpers. All internal amounts are integer **cents** to avoid
 * floating point drift; formatting happens only at display edges.
 */

export function dollarsToCents(dollars: number): number {
  if (!Number.isFinite(dollars)) throw new RangeError('Money must be finite');
  const [coefficient, exponent = '0'] = dollars.toString().split('e');
  const result = Math.round(Number(`${coefficient}e${Number(exponent) + 2}`));
  if (!Number.isSafeInteger(result)) throw new RangeError('Money exceeds safe cents range');
  return result;
}

export function centsToDollars(cents: number): number {
  return cents / 100;
}

/** Format cents as USD, e.g. 123456 -> "$1,234.56". */
export function formatUsdCents(cents: number, opts?: { cents?: boolean }): string {
  const showCents = opts?.cents ?? true;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: showCents ? 2 : 0,
  }).format(cents / 100);
}

/** Format a dollar number (not cents) as USD. */
export function formatUsd(dollars: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: dollars % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

/**
 * RPM (revenue per mille). Returns 0 instead of Infinity/NaN when the
 * denominator is zero — divide-by-zero safety is a hard requirement.
 */
export function rpm(revenueCents: number, views: number): number {
  if (!Number.isFinite(views) || views <= 0) return 0;
  if (!Number.isFinite(revenueCents)) return 0;
  return (revenueCents / views) * 1000;
}

/** Safe ratio (0..n) that never divides by zero. */
export function safeRatio(numerator: number, denominator: number): number {
  if (!Number.isFinite(denominator) || denominator <= 0) return 0;
  return numerator / denominator;
}

/** Percentage 0..100 with divide-by-zero guard. */
export function safePercent(numerator: number, denominator: number): number {
  return safeRatio(numerator, denominator) * 100;
}
