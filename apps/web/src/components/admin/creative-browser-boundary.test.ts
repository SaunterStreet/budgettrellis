import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const webSource = resolve(__dirname, '../..');
const repoRoot = resolve(webSource, '../../..');
const browserEntry = join(__dirname, 'CreativeReviewCard.tsx');

function runtimeImports(path: string): { source: string; runtime: boolean }[] {
  const file = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const imports: { source: string; runtime: boolean }[] = [];
  for (const node of file.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const names = clause?.namedBindings;
      const runtime =
        !clause ||
        (!clause.isTypeOnly &&
          (Boolean(clause.name) ||
            !names ||
            ts.isNamespaceImport(names) ||
            names.elements.some((element) => !element.isTypeOnly)));
      imports.push({ source: node.moduleSpecifier.text, runtime });
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const clause = node.exportClause;
      imports.push({
        source: node.moduleSpecifier.text,
        runtime:
          !node.isTypeOnly &&
          (!clause ||
            ts.isNamespaceExport(clause) ||
            clause.elements.some((element) => !element.isTypeOnly)),
      });
    }
  }
  return imports;
}

function projectImport(from: string, source: string): string | null {
  const base = source.startsWith('.')
    ? resolve(dirname(from), source)
    : source.startsWith('@/')
      ? join(webSource, source.slice(2))
      : source.startsWith('@budgettrellis/')
        ? join(repoRoot, 'packages', source.slice('@budgettrellis/'.length), 'src/index')
        : null;
  if (!base) return null;
  return (
    ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
      .map((suffix) => base + suffix)
      .find(existsSync) ?? null
  );
}

describe('Studio browser import boundary', () => {
  it('client review metadata cannot transitively load Node APIs, renderer services or server QA helpers', () => {
    const visited = new Set<string>(),
      forbidden: string[] = [];
    const visit = (path: string, chain: string[]) => {
      if (visited.has(path)) return;
      visited.add(path);
      // Next turns these exports into RPC references instead of bundling services.
      if (/^['"]use server['"];?/.test(readFileSync(path, 'utf8').trim())) return;
      if (/\.server\.[tj]sx?$/.test(path)) forbidden.push([...chain, path].join(' → '));
      for (const dependency of runtimeImports(path)) {
        if (!dependency.runtime) continue;
        if (dependency.source.startsWith('node:')) {
          forbidden.push([...chain, path, dependency.source].join(' → '));
          continue;
        }
        const target = projectImport(path, dependency.source);
        if (target) visit(target, [...chain, path]);
      }
    };
    visit(browserEntry, []);
    expect(visited.has(join(__dirname, 'portfolio-review.ts'))).toBe(true);
    expect(forbidden, 'server dependencies crossing the Studio browser boundary').toEqual([]);
  });
});
