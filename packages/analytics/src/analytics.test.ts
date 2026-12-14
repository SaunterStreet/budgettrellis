import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';
import { inferColumnMap, mapRows, parseAnalyticsDate } from './columns';
import { pinRates, revenueSummary, grossProfitEstimateCents } from './metrics';

describe('csv parsing', () => {
  it('parses quoted fields with commas and newlines', () => {
    const csv =
      'Date,Title,Notes\n2026-01-05,"Pin, number one","line1\nline2"\n2026-01-06,Plain,ok';
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(['Date', 'Title', 'Notes']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.['Title']).toBe('Pin, number one');
    expect(parsed.rows[0]?.['Notes']).toBe('line1\nline2');
    expect(parsed.rows[1]?.['Title']).toBe('Plain');
  });

  it('handles CRLF, escaped quotes, and BOM', () => {
    const csv = '\uFEFFa,b\r\n1,"say ""hi"""\r\n';
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(['a', 'b']);
    expect(parsed.rows[0]?.['b']).toBe('say "hi"');
  });

  it('detects tab delimiters', () => {
    const parsed = parseCsv('date\timpressions\n2026-01-01\t42');
    expect(parsed.rows[0]?.['impressions']).toBe('42');
  });

  it('skips fully blank lines', () => {
    const parsed = parseCsv('a,b\n\n1,2\n\n');
    expect(parsed.rows).toHaveLength(1);
  });
});

describe('column mapping', () => {
  it('infers canonical fields from pinterest-style headers', () => {
    const map = inferColumnMap(['Date', 'Impressions', 'Saves', 'Outbound clicks', 'Pin clicks']);
    expect(map['date']).toBe('Date');
    expect(map['impressions']).toBe('Impressions');
    expect(map['saves']).toBe('Saves');
    expect(map['outboundClicks']).toBe('Outbound clicks');
    expect(map['pinClicks']).toBe('Pin clicks');
  });

  it('survives renamed columns (fuzzy contains)', () => {
    const map = inferColumnMap(['Reporting Day', 'Impressions (total)', 'Repins']);
    expect(map['date']).toBe('Reporting Day');
    expect(map['impressions']).toBe('Impressions (total)');
    expect(map['saves']).toBe('Repins');
  });

  it('does not double-assign the same header', () => {
    const map = inferColumnMap(['Date', 'Date']);
    const assigned = Object.values(map).filter((v) => v === 'Date');
    expect(assigned.length).toBeLessThanOrEqual(1);
  });
});

describe('date parsing', () => {
  it('accepts ISO, US, and verbose formats', () => {
    expect(parseAnalyticsDate('2026-01-05')).toBe('2026-01-05');
    expect(parseAnalyticsDate('1/5/2026')).toBe('2026-01-05');
    expect(parseAnalyticsDate('01/05/26')).toBe('2026-01-05');
    expect(parseAnalyticsDate('Jan 5, 2026')).toBe('2026-01-05');
    expect(parseAnalyticsDate('not a date')).toBeNull();
    expect(parseAnalyticsDate('')).toBeNull();
  });
});

describe('row mapping', () => {
  it('maps and validates rows, collecting errors', () => {
    const rows: Record<string, string>[] = [
      { Date: '2026-01-01', Impressions: '1,234', Saves: '12' },
      { Date: 'garbage', Impressions: '100' },
      { Impressions: '50' },
    ];
    const map = { date: 'Date', impressions: 'Impressions', saves: 'Saves' };
    const { valid, errors } = mapRows(rows, map);
    expect(valid).toHaveLength(1);
    expect(valid[0]?.impressions).toBe(1234);
    expect(valid[0]?.saves).toBe(12);
    expect(errors).toHaveLength(2);
  });
});

describe('metric math', () => {
  it('computes pin rates with zero guards', () => {
    expect(pinRates({ impressions: 1000, saves: 20, pinClicks: 10, outboundClicks: 5 })).toEqual({
      saveRate: 2,
      outboundCtr: 0.5,
      pinCtr: 1,
    });
    expect(pinRates({ impressions: 0, saves: 0, pinClicks: 0, outboundClicks: 0 }).saveRate).toBe(
      0,
    );
  });

  it('computes RPM summaries without dividing by zero', () => {
    const s = revenueSummary([
      { revenueCents: 500, pageviews: 1000, sessions: 600 },
      { revenueCents: 300, pageviews: 500, sessions: 400 },
    ]);
    expect(s.revenueCents).toBe(800);
    expect(s.pageviews).toBe(1500);
    // 800 cents / 1500 views * 1000 = 533.33 cents RPM
    expect(s.pageRpmCents).toBeCloseTo(533.33, 1);
    const empty = revenueSummary([]);
    expect(empty.pageRpmCents).toBe(0);
  });

  it('estimates gross profit as revenue minus tracked costs', () => {
    expect(grossProfitEstimateCents(100000, 12.5)).toBe(98750);
    expect(grossProfitEstimateCents(0, 0)).toBe(0);
  });
});
