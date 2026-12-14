/** Convert decimal dollars to safe integer cents, rounding half away from zero. */
export function toCents(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Money must be finite');
  const [mantissa = '', exponent = '0'] = Math.abs(value).toString().split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  const digits = BigInt(whole + fraction);
  const shift = 2 + Number(exponent) - fraction.length;
  const divisor = 10n ** BigInt(Math.max(0, -shift));
  const cents = shift >= 0 ? digits * 10n ** BigInt(shift) : (digits + divisor / 2n) / divisor;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError('Money exceeds safe cents range');
  return Number(cents) * Math.sign(value);
}

export function nonnegativeMoney(value: number): number {
  if (value < 0) throw new RangeError('Money must be non-negative');
  return toCents(value);
}

export function periods(value: number, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1))
    throw new RangeError('Periods must be a positive safe integer');
}

export function fromCents(value: number): number {
  if (!Number.isSafeInteger(value)) throw new RangeError('Money exceeds safe cents range');
  return value / 100;
}
