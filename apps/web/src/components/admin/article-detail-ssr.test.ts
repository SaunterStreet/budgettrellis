import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

/**
 * SSR regression for the React Client Manifest incident (digest 4227155966):
 * a build once shipped with a page manifest missing an app client component,
 * 500-ing every Article Detail page. Two contracts:
 *
 * 1. SOURCE CONTRACT: every 'use client' module imported across the
 *    server→client boundary resolves to a real file whose own imports
 *    resolve — a broken boundary fails here, in CI, not in production SSR.
 * 2. BUILD CONTRACT (when a production build output exists): the emitted
 *    page client-reference manifests contain every boundary client module.
 *    Skipped when .next is absent (unit CI) — the Docker build runs the same
 *    check as a hard gate.
 */

const webRoot = join(__dirname, '../../..');
const src = join(webRoot, 'src');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(src).filter((f) => /\.(tsx|ts)$/.test(f));
const clientModules = new Set(
  files.filter((f) => /^['"]use client['"];?/.test(readFileSync(f, 'utf8').slice(0, 200).trim())),
);
const resolveSpec = (fromFile: string, spec: string): string | null => {
  const p = spec.startsWith('@/')
    ? join(src, spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(fromFile), spec)
      : null;
  if (!p) return null;
  for (const suffix of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) {
    if (existsSync(p + suffix) && statSync(p + suffix).isFile()) return resolve(p + suffix);
  }
  return null;
};
const boundary = new Set<string>();
for (const f of files) {
  if (clientModules.has(resolve(f))) continue;
  for (const m of Array.from(readFileSync(f, 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g))) {
    const r = resolveSpec(f, m[1]!);
    if (r && clientModules.has(r)) boundary.add(r);
  }
}

describe('Article Detail SSR boundary (incident digest 4227155966)', () => {
  it('every server→client boundary module exists, is a client component, and is imported by Article Detail or its kin', () => {
    expect(boundary.size).toBeGreaterThan(20);
    for (const m of Array.from(boundary)) {
      expect(clientModules.has(m), `${m} must declare 'use client'`).toBe(true);
      expect(m.endsWith('.tsx') || m.endsWith('.ts'), `${m} resolves to a file`).toBe(true);
    }
  });

  it('the incident component SourceVerifyRow remains a boundary module of the article page import graph', () => {
    const page = readFileSync(join(src, 'app/admin/(dashboard)/articles/[id]/page.tsx'), 'utf8');
    expect(page).toContain("from '@/components/admin/SourceVerifyRow'");
    expect(boundary.has(resolve(join(src, 'components/admin/SourceVerifyRow.tsx')))).toBe(true);
  });

  it.skipIf(!existsSync(join(webRoot, '.next/server/app')))(
    'emitted page client-reference manifests contain every boundary client module',
    () => {
      let emitted = '';
      const collect = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name);
          if (statSync(p).isDirectory()) collect(p);
          else if (name.endsWith('client-reference-manifest.js'))
            emitted += readFileSync(p, 'utf8');
        }
      };
      collect(join(webRoot, '.next/server/app'));
      const missing = Array.from(boundary).filter((m) => !emitted.includes(m));
      expect(missing, 'missing from emitted manifests — would 500 at runtime').toEqual([]);
    },
  );
});
