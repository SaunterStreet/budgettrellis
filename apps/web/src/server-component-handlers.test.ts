import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

/**
 * Regression gate for the production bug class "Event handlers cannot be
 * passed to Client Component props": any .tsx file that passes on* handler
 * props to an element MUST start with 'use client'. Server Components with
 * inline handlers crash at render time on dynamic/ISR pages — the build does
 * not catch them when the page was not prerendered (no DB at Docker build).
 *
 * This test statically scans apps/web/src so the failure happens in CI,
 * not on production.
 */

const WEB_SRC = __dirname;

// Handler props that only exist on interactive elements.
const HANDLER_RE = /\son[A-Z]\w+\s*=/;

function collectTsxFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectTsxFiles(full, acc);
    } else if (extname(entry) === '.tsx') {
      acc.push(full);
    }
  }
  return acc;
}

describe('server components must not pass event handlers', () => {
  const offenders: string[] = [];

  for (const file of collectTsxFiles(WEB_SRC)) {
    if (file.endsWith('.test.tsx')) continue;
    const src = readFileSync(file, 'utf8');
    if (!HANDLER_RE.test(src)) continue;
    // A file is interactive only if it opts into the client runtime.
    const firstMeaningfulLine = src
      .split('\n')
      .map((l) => l.trim())
      .find(
        (l) => l.length > 0 && !l.startsWith('//') && !l.startsWith('/*') && !l.startsWith('*'),
      );
    const isClient =
      firstMeaningfulLine?.startsWith(`'use client'`) ||
      firstMeaningfulLine?.startsWith('"use client"');
    if (!isClient) offenders.push(file);
  }

  it('no .tsx without "use client" contains event handler props', () => {
    expect(
      offenders,
      `Files with on* handlers but no 'use client' directive (SSR crash at render time):\n${offenders.join('\n')}`,
    ).toEqual([]);
  });
});
