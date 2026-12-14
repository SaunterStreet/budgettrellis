import { isValidDateKey } from '@budgettrellis/shared';
/**
 * Fuzzy column mapping.
 *
 * Pinterest (and most analytics exporters) change column names over time.
 * Instead of one hardcoded parser, each canonical field declares synonyms
 * and matching is normalized + fuzzy (exact > startsWith > contains).
 */

export type CanonicalField =
  | 'date'
  | 'impressions'
  | 'saves'
  | 'pinClicks'
  | 'outboundClicks'
  | 'sessions'
  | 'users'
  | 'pageviews'
  | 'pinId'
  | 'pinTitle';

const SYNONYMS: Record<CanonicalField, string[]> = {
  date: ['date', 'day', 'report date', 'reporting day', 'period', 'time'],
  impressions: ['impressions', 'impr', 'views', 'impression'],
  saves: ['saves', 'saved', 'repins', 'saves count'],
  pinClicks: ['pin clicks', 'clicks', 'pin clicks count', 'closeups', 'closeup views'],
  outboundClicks: [
    'outbound clicks',
    'outbound',
    'outbound clicks count',
    'link clicks',
    'click-throughs',
  ],
  sessions: ['sessions', 'visits', 'session count'],
  users: ['users', 'visitors', 'active users', 'unique visitors'],
  pageviews: ['pageviews', 'page views', 'pageview count', 'views (ga)'],
  pinId: ['pin id', 'id', 'pin'],
  pinTitle: ['pin title', 'title', 'name'],
};

export type ColumnMap = Partial<Record<CanonicalField, string>>;

/** Normalize a header for matching. */
function norm(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Infer a column map from CSV headers. Returns only confident matches.
 */
export function inferColumnMap(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  const used = new Set<string>();
  const normalized = headers.map((h) => norm(h));

  for (const exactOnly of [true, false]) {
    for (const [field, synonyms] of Object.entries(SYNONYMS) as [CanonicalField, string[]][]) {
      if (map[field]) continue;
      let best: { header: string; score: number } | null = null;
      for (let i = 0; i < normalized.length; i++) {
        const h = normalized[i] ?? '';
        const original = headers[i] ?? '';
        if (!h || used.has(original)) continue;
        let score = 0;
        for (const syn of synonyms) {
          const s = norm(syn);
          if (h === s) score = Math.max(score, 100);
          else if (!exactOnly && h.startsWith(s + ' ')) score = Math.max(score, 70);
          else if (!exactOnly && h.includes(s) && s.length > 3) score = Math.max(score, 50);
        }
        if (score > 0 && (!best || score > best.score)) best = { header: original, score };
      }
      if (best) {
        map[field] = best.header;
        used.add(best.header);
      }
    }
  }
  return map;
}

export interface AnalyticsRow {
  dateKey: string;
  impressions: number;
  saves: number;
  pinClicks: number;
  outboundClicks: number;
  sessions: number;
  users: number;
  pageviews: number;
  pinId?: string;
  pinTitle?: string;
}

export interface RowError {
  row: number;
  error: string;
}

function toNumber(value: string | undefined): number {
  if (!value) return 0;
  const cleaned = value.replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647)
    throw new Error('Metrics must be non-negative 32-bit integers');
  return n;
}

/** Parse dates in the formats Pinterest/GA exports commonly use. */
export function parseAnalyticsDate(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  let key: string | null = m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(v);
  if (m)
    key = `${m[3]!.length === 2 ? '20' : ''}${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
  m = /^([A-Za-z]+) (\d{1,2}),? (\d{4})$/.exec(v);
  if (m) {
    const month =
      ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
        m[1]!.slice(0, 3).toLowerCase(),
      ) + 1;
    key = `${m[3]}-${String(month).padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
  }
  if (key && isValidDateKey(key)) return key;
  return null;
}

/** Validate + convert raw CSV rows into analytics rows using a column map. */
export function mapRows(
  rows: Record<string, string>[],
  map: ColumnMap,
  opts: { requireField?: 'pinId' | null } = {},
): { valid: AnalyticsRow[]; errors: RowError[] } {
  const valid: AnalyticsRow[] = [];
  const errors: RowError[] = [];
  const dateCol = map['date'];

  rows.forEach((raw, idx) => {
    const rowNo = idx + 2; // +1 header, +1 1-based
    const dateKey = dateCol ? parseAnalyticsDate(raw[dateCol] ?? '') : null;
    if (!dateKey) {
      errors.push({
        row: rowNo,
        error: `missing or unparseable date (${raw[dateCol ?? ''] ?? ''})`,
      });
      return;
    }
    if (
      opts.requireField === 'pinId' &&
      !(map['pinId'] && raw[map['pinId']]) &&
      !(map['pinTitle'] && raw[map['pinTitle']])
    ) {
      errors.push({ row: rowNo, error: 'missing pin id' });
      return;
    }
    try {
      valid.push({
        dateKey,
        impressions: toNumber(map['impressions'] ? raw[map['impressions']] : undefined),
        saves: toNumber(map['saves'] ? raw[map['saves']] : undefined),
        pinClicks: toNumber(map['pinClicks'] ? raw[map['pinClicks']] : undefined),
        outboundClicks: toNumber(map['outboundClicks'] ? raw[map['outboundClicks']] : undefined),
        sessions: toNumber(map['sessions'] ? raw[map['sessions']] : undefined),
        users: toNumber(map['users'] ? raw[map['users']] : undefined),
        pageviews: toNumber(map['pageviews'] ? raw[map['pageviews']] : undefined),
        pinId: map['pinId'] ? raw[map['pinId']] || undefined : undefined,
        pinTitle: map['pinTitle'] ? raw[map['pinTitle']] || undefined : undefined,
      });
    } catch (error) {
      errors.push({ row: rowNo, error: error instanceof Error ? error.message : 'Invalid metric' });
    }
  });

  return { valid, errors };
}
