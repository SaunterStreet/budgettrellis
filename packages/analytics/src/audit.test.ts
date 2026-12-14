import { expect, it } from 'vitest';
import { parseCsv } from './csv';
import { inferColumnMap, mapRows, parseAnalyticsDate } from './columns';
it('sniffs delimiters outside quoted headers and preserves multiline Unicode', () => {
  const csv = parseCsv(
    '\uFEFFDate;"Pin title, with commas, here";Saves\r\n2026-09-17;"Café,\nsmall steps";2',
  );
  expect(csv.rows[0]?.['Pin title, with commas, here']).toBe('Café,\nsmall steps');
});
it.each(['a,a\n1,2', 'a,b\n1,2,3', 'a,b\n"unclosed,2'])('rejects malformed CSV', (csv) =>
  expect(() => parseCsv(csv)).toThrow(),
);
it('does not map outbound clicks to pin clicks or title to id', () => {
  expect(inferColumnMap(['Date', 'Outbound clicks', 'Pin title'])).toEqual({
    date: 'Date',
    outboundClicks: 'Outbound clicks',
    pinTitle: 'Pin title',
  });
});
it.each(['2026-02-30', '2026-13-01', '02/29/2025', '2026-09-17garbage', 'Feb 30, 2026'])(
  'rejects invalid date %s',
  (date) => expect(parseAnalyticsDate(date)).toBe(null),
);
it.each(['2024-02-29', '2/29/2024', 'Feb 29, 2024'])('accepts leap day %s', (date) =>
  expect(parseAnalyticsDate(date)).toBe('2024-02-29'),
);
it.each(['oops', '-1', '1.5', 'Infinity', '2147483648'])('rejects invalid metric %s', (n) =>
  expect(
    mapRows([{ date: '2026-09-17', saves: n }], { date: 'date', saves: 'saves' }).errors,
  ).toHaveLength(1),
);
