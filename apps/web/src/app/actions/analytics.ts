'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  commitImport,
  previewCsv,
  recordRevenue,
  importRevenueCsv,
  syncPinterestAnalytics,
} from '@budgettrellis/services';
import type { ColumnMap } from '@budgettrellis/analytics';
import { dollarsToCents, isValidDateKey, analyticsDateWindow } from '@budgettrellis/shared';
import { requireAdmin } from '@/lib/auth';

const MAX_CSV_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['text/csv', 'text/plain', 'application/vnd.ms-excel', ''];

export async function previewCsvAction(
  _prev: { message?: string } | null,
  formData: FormData,
): Promise<{ message?: string; error?: string; preview?: string }> {
  await requireAdmin();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a CSV file first.' };
  if (file.size > MAX_CSV_BYTES) return { error: 'File is larger than 5 MB.' };
  if (file.type && !ALLOWED_TYPES.includes(file.type)) {
    return { error: `Unsupported file type: ${file.type}. Upload a CSV.` };
  }
  const text = await file.text();
  if (text.includes('\u0000')) return { error: 'File does not look like a text CSV.' };
  let preview;
  try {
    preview = previewCsv(text);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Invalid CSV' };
  }
  const mapped = Object.entries(preview.suggestedMap)
    .map(([field, col]) => `${field} ← "${col}"`)
    .join(', ');
  return {
    message: `${preview.rowCount} rows detected. Suggested mapping: ${mapped || 'none'}. Date range: ${
      preview.dateRange ? `${preview.dateRange.from}..${preview.dateRange.to}` : 'n/a'
    }. ${preview.problems.length} problem row(s).`,
    preview: text,
  };
}

export async function importCsvAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  const source = z
    .enum(['PINTEREST', 'GA4', 'MANUAL', 'OTHER'])
    .catch('PINTEREST')
    .parse(formData.get('source') ?? 'PINTEREST');
  const pinScoped = formData.get('pinScoped') === '1';

  let csvText: string;
  let filename = 'upload.csv';
  const file = formData.get('file');
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: 'File is larger than 5 MB.' };
    if (file.type && !ALLOWED_TYPES.includes(file.type)) {
      return { error: `Unsupported file type: ${file.type}.` };
    }
    csvText = await file.text();
    filename = file.name;
  } else {
    csvText = String(formData.get('csvText') ?? '');
  }
  if (!csvText.trim()) return { error: 'No CSV content to import.' };

  try {
    const mapJson = String(formData.get('columnMap') ?? '');
    let columnMap: ColumnMap | undefined;
    if (mapJson.trim()) {
      const parsed = z.record(z.string(), z.string()).safeParse(JSON.parse(mapJson));
      if (parsed.success) columnMap = parsed.data as ColumnMap;
    }

    const result = await commitImport(csvText, {
      filename,
      source,
      pinScoped,
      columnMapOverride: columnMap,
    });
    revalidatePath('/admin/analytics');
    revalidatePath('/admin');
    return {
      message: `Imported ${result.rowsImported}/${result.rowsTotal} rows (${result.rowsSkipped} skipped).${
        result.errors.length > 0 ? ` First issue: ${result.errors[0]?.error}` : ''
      }`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Import failed.' };
  }
}

const revenueSchema = z.object({
  dateKey: z.string().refine(isValidDateKey),
  dollars: z.coerce.number().min(0).max(1_000_000),
  pageviews: z.coerce.number().int().min(0).max(100_000_000).optional().default(0),
  sessions: z.coerce.number().int().min(0).max(100_000_000).optional().default(0),
  provider: z.string().max(60).optional().default('manual'),
});

export async function recordRevenueAction(
  formData: FormData,
): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  const parsed = revenueSchema.safeParse({
    dateKey: formData.get('dateKey'),
    dollars: formData.get('dollars'),
    pageviews: formData.get('pageviews') ?? 0,
    sessions: formData.get('sessions') ?? 0,
    provider: formData.get('provider') ?? 'manual',
  });
  if (!parsed.success) return { error: 'Enter a valid date and a non-negative dollar amount.' };
  await recordRevenue({
    dateKey: parsed.data.dateKey,
    revenueCents: dollarsToCents(parsed.data.dollars),
    pageviews: parsed.data.pageviews,
    sessions: parsed.data.sessions,
    provider: parsed.data.provider,
  });
  revalidatePath('/admin/revenue');
  revalidatePath('/admin');
  return { message: 'Saved.' };
}

/** Revenue CSV import (business loop Part 10) — idempotent upserts. */
export async function importRevenueCsvAction(
  formData: FormData,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  let csvText = String(formData.get('csvText') ?? '');
  const file = formData.get('file');
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: 'File is larger than 5 MB.' };
    csvText = await file.text();
  }
  if (!csvText.trim())
    return { error: 'Paste revenue CSV or choose a file (date,provider,site,revenue,...).' };
  try {
    const result = await importRevenueCsv(csvText);
    revalidatePath('/admin/revenue');
    revalidatePath('/admin/analytics');
    return {
      message: `Imported ${result.rowsImported} rows (${result.rowsSkipped} skipped).${result.errors.length ? ` First issue: ${result.errors[0]}` : ''} Re-importing the same file never double-counts.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Revenue import failed.' };
  }
}

/** Pinterest API sync status (never scrapes; no call without credentials). */
export async function syncPinterestAnalyticsAction(
  days = 30,
): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  if (![7, 30, 90].includes(days)) return { error: 'Choose a 7, 30 or 90 day window.' };
  const window = analyticsDateWindow(days);
  const today = new Date(window.lt.getTime() - 86400000).toISOString().slice(0, 10);
  const from = window.gte.toISOString().slice(0, 10);
  const result = await syncPinterestAnalytics(from, today);
  if (result.status === 'synced') {
    revalidatePath('/admin/analytics');
    revalidatePath('/admin/settings');
    return {
      message: `Checked ${from} → ${today} UTC: ${result.coverage?.parsedPinDays ?? result.rows} complete READY Pin-days; ${result.rows} upserted, ${result.coverage?.unchangedPinDays ?? 0} unchanged. Newest Pinterest READY date: ${result.coverage?.newestReadyDate ?? 'unavailable'}.`,
    };
  }
  return { error: `Pinterest API: ${result.status} — ${result.reason ?? 'unavailable'}` };
}
