/**
 * Robust CSV parsing (RFC-4180-style): quoted fields, embedded commas,
 * newlines inside quotes, CRLF. Written in-house so Pinterest format
 * changes never break a third-party dependency contract.
 */

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

export function parseCsv(text: string, opts: { delimiter?: string } = {}): ParsedCsv {
  if (new TextEncoder().encode(text).byteLength > 5 * 1024 * 1024)
    throw new Error('CSV exceeds 5 MB');
  const delimiter = opts.delimiter ?? detectDelimiter(text);
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  let closedQuote = false;
  let i = 0;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // strip BOM

  const pushField = (): void => {
    record.push(field);
    field = '';
    closedQuote = false;
  };
  const pushRecord = (): void => {
    pushField();
    if (record.some((c) => c !== '')) records.push(record);
    record = [];
  };

  while (i < src.length) {
    const ch = src[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        closedQuote = true;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (closedQuote && ch !== delimiter && ch !== '\r' && ch !== '\n') {
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      throw new Error('Unexpected text after quoted CSV field');
    }
    if (ch === '"') {
      if (field.length) throw new Error('Unexpected quote in CSV field');
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i++;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      pushRecord();
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  if (inQuotes) throw new Error('Unterminated quoted CSV field');
  pushRecord();

  const [headerRow, ...dataRows] = records;
  const headers = (headerRow ?? []).map((h) => h.trim());
  if (headers.some((h) => !h) || new Set(headers).size !== headers.length)
    throw new Error('CSV headers must be nonempty and unique');
  const rows = dataRows.map((r) => {
    if (r.length !== headers.length) throw new Error('CSV row width differs from header');
    const obj: Record<string, string> = Object.create(null);
    headers.forEach((h, idx) => {
      if (h) obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
  return { headers, rows };
}

function detectDelimiter(text: string): string {
  const counts = new Map([
    [',', 0],
    [';', 0],
    ['\t', 0],
  ]);
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        i++;
        continue;
      }
      quoted = !quoted;
    }
    if (!quoted && (ch === '\n' || ch === '\r')) break;
    if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]![0];
}
