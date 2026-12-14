#!/usr/bin/env node
/**
 * Build-time tripwire for the React Client Manifest.
 *
 * Production incident (digest 4227155966): a Next.js build completed
 * "successfully" while emitting a page client-reference manifest that was
 * missing an app client component (SourceVerifyRow). Every Article Detail
 * SSR then threw "Could not find the module ... in the React Client
 * Manifest" at runtime — a full operator-route outage from a silent build
 * defect. This guard fails the build loudly: every 'use client' module
 * imported by the app source must appear in at least one emitted page
 * client-reference manifest.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const webRoot = process.argv[2] ?? process.cwd();
const src = join(webRoot, 'src');
const nextDir = join(webRoot, '.next');

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const files = walk(src).filter((f) => /\.(tsx|ts|js|jsx)$/.test(f));
const clientModules = new Set();
for (const f of files) {
  const head = readFileSync(f, 'utf8').slice(0, 200);
  if (/^['"]use client['"];?/.test(head.trim())) {
    clientModules.add(resolve(f));
  }
}
if (!clientModules.size) {
  console.error('client-manifest guard: no client components found — guard misconfigured');
  process.exit(1);
}

// Which client modules cross the server→client boundary? Only those get
// manifest entries; client-to-client imports (e.g. shared.tsx helpers) are
// inlined into client chunks and legitimately never appear.
const imported = new Set();
const resolveSpec = (fromFile, spec) => {
  if (spec.startsWith('@/')) spec = join(src, spec.slice(2));
  else if (!spec.startsWith('.')) return null;
  else spec = resolve(dirname(fromFile), spec);
  for (const suffix of ['', '.tsx', '.ts', '.js', '.jsx', '/index.tsx', '/index.ts']) {
    const candidate = spec + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return resolve(candidate);
  }
  return null;
};
for (const f of files) {
  if (clientModules.has(resolve(f))) continue; // client→client import: inlined, not a boundary module
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    const resolved = resolveSpec(f, m[1]);
    if (resolved && clientModules.has(resolved)) imported.add(resolved);
  }
}
if (!imported.size) {
  console.error('client-manifest guard: no client components are imported — guard misconfigured');
  process.exit(1);
}

// Concatenate every emitted page client-reference manifest.
const serverApp = join(nextDir, 'server', 'app');
let emitted = '';
const collect = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) collect(p);
    else if (name.endsWith('client-reference-manifest.js')) emitted += readFileSync(p, 'utf8');
  }
};
if (!existsSync(serverApp)) {
  console.error('client-manifest guard: no .next/server/app — build output missing');
  process.exit(1);
}
collect(serverApp);

const missing = [...imported].filter((f) => !emitted.includes(f));
if (missing.length) {
  console.error(
    'client-manifest guard: build emitted manifests MISSING client modules (would 500 at runtime):',
  );
  for (const f of missing) console.error('  - ' + f);
  console.error('This is a bundler defect; rebuild from a clean state.');
  process.exit(1);
}
console.log(
  `client-manifest guard: ${imported.size} imported client modules all present in emitted manifests`,
);
