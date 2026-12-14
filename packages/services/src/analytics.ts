import {
  inferColumnMap,
  mapRows,
  parseCsv,
  type AnalyticsRow,
  type ColumnMap,
  type RowError,
} from '@budgettrellis/analytics';
import { getDb } from '@budgettrellis/database';
import { parseDateKey } from '@budgettrellis/shared';
import type { AnalyticsSource } from '@budgettrellis/database';

/**
 * Pinterest/GA analytics CSV import with preview, fuzzy column mapping,
 * validation, and duplicate-safe upserts. Import history is always recorded.
 */

export interface ImportPreview {
  headers: string[];
  suggestedMap: ColumnMap;
  rowCount: number;
  dateRange: { from: string; to: string } | null;
  sampleRows: Record<string, string>[];
  /** Problems found during a dry-run map (first 20). */
  problems: RowError[];
}

export function previewCsv(csvText: string): ImportPreview {
  const { headers, rows } = parseCsv(csvText);
  const suggestedMap = inferColumnMap(headers);
  const { valid, errors } = mapRows(rows, suggestedMap);
  const dates = valid.map((r) => r.dateKey).sort();
  return {
    headers,
    suggestedMap,
    rowCount: rows.length,
    dateRange:
      dates.length > 0 ? { from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' } : null,
    sampleRows: rows.slice(0, 5),
    problems: errors.slice(0, 20),
  };
}

export interface ImportResult {
  importId: string;
  rowsTotal: number;
  rowsImported: number;
  rowsSkipped: number;
  errors: RowError[];
  source: AnalyticsSource;
}

/**
 * Commit an import. Rows with pin ids become PinAnalyticsDaily (matched by
 * externalId, falling back to title); aggregate-only rows become
 * AnalyticsDaily. Upserts make re-imports idempotent (no duplicates).
 */
export async function commitImport(
  csvText: string,
  opts: {
    filename: string;
    source: AnalyticsSource;
    columnMapOverride?: ColumnMap;
    pinScoped?: boolean;
    projectId?: string;
  },
): Promise<ImportResult> {
  const db = getDb();
  const projectId = opts.projectId ?? (await db.project.findFirstOrThrow()).id;
  const { headers, rows } = parseCsv(csvText);
  const map = opts.columnMapOverride ?? inferColumnMap(headers);
  const { valid, errors } = mapRows(rows, map, {
    requireField: opts.pinScoped ? 'pinId' : null,
  });

  let imported = 0;
  if (opts.pinScoped || map['pinId'] || map['pinTitle']) {
    const pins = await db.pin.findMany({
      where: { projectId },
      select: { id: true, externalId: true, title: true },
    });
    const uniqueMap = (key: (p: (typeof pins)[number]) => string | null) => {
      const result = new Map<string, string | null>();
      for (const pin of pins) {
        const k = key(pin);
        if (k) result.set(k, result.has(k) ? null : pin.id);
      }
      return result;
    };
    const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
    const byExternal = uniqueMap((p) => p.externalId);
    const byTitle = uniqueMap((p) => normalize(p.title));

    for (const row of valid) {
      const pinId = row.pinId
        ? byExternal.get(row.pinId)
        : byTitle.get(normalize(row.pinTitle ?? ''));
      if (!pinId) {
        errors.push({
          row: 0,
          error: `no unique matching pin for "${row.pinTitle ?? row.pinId ?? 'unknown'}"`,
        });
        continue;
      }
      await upsertPinRow(pinId, row);
      imported++;
    }
  } else {
    for (const row of valid) {
      await db.analyticsDaily.upsert({
        where: {
          projectId_date_source: {
            projectId,
            date: parseDateKey(row.dateKey),
            source: opts.source,
          },
        },
        create: {
          projectId,
          date: parseDateKey(row.dateKey),
          source: opts.source,
          sessions: row.sessions,
          users: row.users,
          pageviews: row.pageviews || row.impressions,
        },
        update: {
          isDemo: false,
          sessions: row.sessions,
          users: row.users,
          pageviews: row.pageviews || row.impressions,
        },
      });
      imported++;
    }
  }

  const importRow = await db.analyticsImport.create({
    data: {
      projectId,
      filename: opts.filename.slice(0, 200),
      source: opts.source,
      rowsTotal: rows.length,
      rowsImported: imported,
      rowsSkipped: rows.length - imported,
      status: errors.length > 0 && imported === 0 ? 'FAILED' : 'COMPLETED',
      errors: JSON.parse(JSON.stringify(errors.slice(0, 100))),
      columnMap: JSON.parse(JSON.stringify(map)),
    },
  });
  return {
    importId: importRow.id,
    rowsTotal: rows.length,
    rowsImported: imported,
    rowsSkipped: rows.length - imported,
    errors: errors.slice(0, 50),
    source: opts.source,
  };
}

async function upsertPinRow(pinId: string, row: AnalyticsRow): Promise<void> {
  const db = getDb();
  const date = parseDateKey(row.dateKey);
  await db.pinAnalyticsDaily.upsert({
    where: { pinId_date: { pinId, date } },
    create: {
      pinId,
      date,
      impressions: row.impressions,
      saves: row.saves,
      pinClicks: row.pinClicks,
      outboundClicks: row.outboundClicks,
    },
    update: {
      isDemo: false,
      impressions: row.impressions,
      saves: row.saves,
      pinClicks: row.pinClicks,
      outboundClicks: row.outboundClicks,
    },
  });
}

/** Manual revenue entry (provider-neutral; cents). */
export async function recordRevenue(input: {
  dateKey: string;
  revenueCents: number;
  pageviews?: number;
  sessions?: number;
  impressions?: number;
  provider?: string;
  projectId?: string;
}): Promise<void> {
  const db = getDb();
  const projectId = input.projectId ?? (await db.project.findFirstOrThrow()).id;
  await db.revenueDaily.upsert({
    where: {
      projectId_provider_site_date: {
        projectId,
        provider: input.provider ?? 'manual',
        site: 'main',
        date: parseDateKey(input.dateKey),
      },
    },
    create: {
      projectId,
      date: parseDateKey(input.dateKey),
      provider: input.provider ?? 'manual',
      revenueCents: Math.max(0, Math.round(input.revenueCents)),
      pageviews: input.pageviews ?? 0,
      sessions: input.sessions ?? 0,
      impressions: input.impressions ?? 0,
      isDemo: false,
    },
    update: {
      isDemo: false,
      revenueCents: Math.max(0, Math.round(input.revenueCents)),
      pageviews: input.pageviews ?? 0,
      sessions: input.sessions ?? 0,
      impressions: input.impressions ?? 0,
    },
  });
}

// ---------------------------------------------------------------------------
// Revenue CSV import (business loop Part 10) — idempotent by (provider, site, date)
// ---------------------------------------------------------------------------

export interface RevenueCsvRow {
  date: string;
  provider: string;
  site: string;
  revenueCents: number;
  impressions: number;
  clicks: number;
  pageviews: number;
  sessions: number;
  currency: string;
}

export interface RevenueCsvResult {
  rowsImported: number;
  rowsSkipped: number;
  errors: string[];
}

function splitCsvLine(line: string): string[] {
  return line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
}

function dollarsFieldToCents(raw: string | undefined): number | null {
  if (raw == null || raw === '') return null;
  const cleaned = raw.replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/**
 * Parse a provider revenue CSV (date, provider, site, revenue[, impressions,
 * clicks, pageviews, sessions, currency] — header or headerless in that
 * order) and upsert idempotently. Re-importing the same file never
 * double-counts.
 */
export async function importRevenueCsv(
  csvText: string,
  opts: { defaultProvider?: string; defaultSite?: string } = {},
): Promise<RevenueCsvResult> {
  const db = getDb();
  const projectId = (await db.project.findFirstOrThrow()).id;
  const errors: string[] = [];
  let rowsImported = 0;
  let rowsSkipped = 0;

  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rowsImported: 0, rowsSkipped: 0, errors: ['empty file'] };

  // Detect a header row (first cell not a date).
  const firstCells = splitCsvLine(lines[0]!);
  const looksLikeHeader = !/^\d{4}-\d{2}-\d{2}/.test(firstCells[0] ?? '');
  const header = looksLikeHeader ? firstCells.map((h) => h.toLowerCase()) : null;
  const body = looksLikeHeader ? lines.slice(1) : lines;
  const col = (name: string): number => (header ? header.indexOf(name) : -1);
  const idx = {
    date: col('date') >= 0 ? col('date') : 0,
    provider: col('provider') >= 0 ? col('provider') : 1,
    site: col('site') >= 0 ? col('site') : 2,
    revenue: col('revenue') >= 0 ? col('revenue') : 3,
    impressions: col('impressions'),
    clicks: col('clicks'),
    pageviews: col('pageviews'),
    sessions: col('sessions'),
    currency: col('currency'),
  };

  for (const [i, line] of body.entries()) {
    const cells = splitCsvLine(line);
    const dateRaw = cells[idx.date];
    if (!dateRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      rowsSkipped++;
      if (errors.length < 5)
        errors.push(`row ${i + 1}: date must be YYYY-MM-DD (got "${dateRaw ?? ''}")`);
      continue;
    }
    const revenueCents = dollarsFieldToCents(cells[idx.revenue]);
    if (revenueCents == null) {
      rowsSkipped++;
      if (errors.length < 5)
        errors.push(`row ${i + 1}: invalid revenue "${cells[idx.revenue] ?? ''}"`);
      continue;
    }
    const provider = (cells[idx.provider] || opts.defaultProvider || 'manual')
      .toLowerCase()
      .slice(0, 40);
    const site = (cells[idx.site] || opts.defaultSite || 'main').toLowerCase().slice(0, 40);
    const num = (v: string | undefined) => (/^\d+$/.test(v ?? '') ? Number(v) : 0);
    const currency = (cells[idx.currency] || 'USD').toUpperCase().slice(0, 8);
    try {
      await db.revenueDaily.upsert({
        where: {
          projectId_provider_site_date: { projectId, provider, site, date: parseDateKey(dateRaw) },
        },
        update: {
          revenueCents,
          impressions: num(cells[idx.impressions]),
          clicks: num(cells[idx.clicks]),
          pageviews: num(cells[idx.pageviews]),
          sessions: num(cells[idx.sessions]),
          currency,
          source: 'csv',
        },
        create: {
          projectId,
          date: parseDateKey(dateRaw),
          provider,
          site,
          revenueCents,
          impressions: num(cells[idx.impressions]),
          clicks: num(cells[idx.clicks]),
          pageviews: num(cells[idx.pageviews]),
          sessions: num(cells[idx.sessions]),
          currency,
          source: 'csv',
        },
      });
      rowsImported++;
    } catch (error) {
      rowsSkipped++;
      if (errors.length < 5)
        errors.push(`row ${i + 1}: ${error instanceof Error ? error.message : 'upsert failed'}`);
    }
  }
  return { rowsImported, rowsSkipped, errors };
}
