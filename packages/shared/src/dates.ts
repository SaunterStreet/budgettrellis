/**
 * Date/timezone helpers. Storage is UTC (Prisma default); publishing
 * schedules are generated in a configurable display timezone.
 */

/** Current UTC time, truncated to the second (matches Postgres precision). */
export function utcNow(): Date {
  const d = new Date();
  d.setMilliseconds(0);
  return d;
}

/** UTC calendar date (midnight UTC) for a given date/time. */
export function utcDate(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Inclusive UTC calendar days, including today; DATE columns must never
 * be filtered by a time-of-day cutoff that drops the first requested day. */
export function analyticsDateWindow(days: number, now = new Date()) {
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new Error('INVALID_ANALYTICS_WINDOW');
  const today = utcDate(now);
  return {
    gte: new Date(today.getTime() - (days - 1) * 86_400_000),
    lt: new Date(today.getTime() + 86_400_000),
  };
}

/** Format a date as YYYY-MM-DD in a given IANA timezone. */
export function dateKeyInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts; // en-CA gives YYYY-MM-DD
}

/** Parse a YYYY-MM-DD string as a UTC midnight date. */
export function parseDateKey(key: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`Invalid date key: ${key}`);
  const [, y, mo, d] = m;
  const result = new Date(`${y}-${mo}-${d}T00:00:00.000Z`);
  if (!Number.isFinite(result.getTime()) || result.toISOString().slice(0, 10) !== key)
    throw new Error(`Invalid date key: ${key}`);
  return result;
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  try {
    parseDateKey(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Build a wall-clock Date from local date+hour in a timezone.
 * Uses the Intl offset math to stay correct across DST boundaries.
 */
export function zonedTimeToUtc(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const naive = parseDateKey(dateKey);
  naive.setUTCHours(hour, minute, 0, 0);
  return applyTimezoneOffset(naive, timeZone, 0);
}

function applyTimezoneOffset(naiveUtc: Date, timeZone: string, pass: number): Date {
  if (pass > 2) return naiveUtc; // safety: unresolvable zone edge case
  const offsetMin = timezoneOffsetMinutes(naiveUtc, timeZone);
  const shifted = new Date(naiveUtc.getTime() - offsetMin * 60_000);
  const shiftedOffset = timezoneOffsetMinutes(shifted, timeZone);
  if (shiftedOffset === offsetMin) return shifted;
  return applyTimezoneOffset(naiveUtc, timeZone, pass + 1);
}

function timezoneOffsetMinutes(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(
    map['year'] ?? 1970,
    (map['month'] ?? 1) - 1,
    map['day'] ?? 1,
    map['hour'] === 24 ? 0 : (map['hour'] ?? 0),
    map['minute'] ?? 0,
    map['second'] ?? 0,
  );
  return Math.round((asUtc - date.getTime()) / 60_000);
}

/** Format a Date for display in the given timezone. */
export function formatInZone(
  date: Date,
  timeZone: string,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, ...opts }).format(date);
}

/** Estimated reading time in whole minutes (200 wpm). */
export function readingMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Weekday (0=Sun..6=Sat) of a wall-clock date+hour in an IANA timezone. */
export function zonedWeekday(dateKey: string, hour: number, timeZone: string): number {
  const at = zonedTimeToUtc(dateKey, hour, 0, timeZone);
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' })
      .format(at)
      .replace(/Sun|Mon|Tue|Wed|Thu|Fri|Sat/g, (d) =>
        String(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d)),
      ),
  );
}
