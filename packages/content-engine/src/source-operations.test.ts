import { describe, expect, it } from 'vitest';
import fixture from '../../creative-engine/src/artifact/fixtures/production-operation-incident.json';
import {
  canonicalSourceOperations,
  sourceOperationCheck,
  validateSourceOperation,
  type OperationArticle,
} from './source-operations';
import { runQa } from './qa';
import { blockSchema } from './blocks';
type Check = {
  kind: string;
  inputs: Record<string, number>;
  expect: Record<string, number>;
  operation: { name: string; cadence: string; periods: number; amountDollars: number };
};
const article = (): OperationArticle => structuredClone(fixture.article);
const ops = () => canonicalSourceOperations(article());

describe('canonical checked source operations: production revision 2', () => {
  it('binds the exact three equations and checked catch-up division to distinct checked cadences without trusting claim flags', () => {
    expect(ops().map((op) => [op.cadence, op.operands.periods, op.result])).toEqual([
      ['MONTHLY', 12, 416.67],
      ['BIWEEKLY', 26, 192.31],
      ['WEEKLY', 52, 96.15],
      ['MONTHLY', 3, 139],
    ]);
    expect(ops().map((op) => op.source.blockIndex)).toEqual([12, 19, 25, 29]);
    expect(new Set(ops().map((op) => op.id)).size).toBe(4);
    ops().forEach((op) => expect(validateSourceOperation(op, article())).toEqual([]));
  });
  it('keeps mathematical IDs across prose edits, safe repair, key order and moved blocks; old revision bindings fail closed', () => {
    const original = ops();
    const changed = article();
    changed.content.blocks[12]!.body = 'Different words, unchanged calculation.';
    changed.content.blocks[12]!.title = 'A monthly contribution';
    expect(canonicalSourceOperations(changed).map((op) => op.id)).toEqual(
      original.map((op) => op.id),
    );
    expect(validateSourceOperation(original[0]!, changed)).toEqual(['STALE_SOURCE_OPERATION']);
    const older = {
      ...article(),
      content: fixture.revisions.find((r) => r.version === 1)!.content,
    } as OperationArticle;
    expect(canonicalSourceOperations(older).map((op) => op.id)).toEqual(
      original.map((op) => op.id),
    );
    const reverse = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(reverse)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v)
                .reverse()
                .map(([k, v]) => [k, reverse(v)]),
            )
          : v;
    expect(canonicalSourceOperations(reverse(article()) as OperationArticle)).toEqual(original);
    const moved = article();
    moved.content.blocks = [...moved.content.blocks].reverse();
    expect(
      canonicalSourceOperations(moved)
        .map((op) => op.id)
        .sort(),
    ).toEqual(original.map((op) => op.id).sort());
    expect(validateSourceOperation(original[0]!, moved)).toEqual(['STALE_SOURCE_OPERATION']);
  });
  it('rejects changed operands, wrong results, missing names, arbitrary prose and unsupported checks', () => {
    for (const mutate of [
      (b: Record<string, unknown>) => {
        (b.check as Check).inputs.goalDollars = 6000;
      },
      (b: Record<string, unknown>) => {
        (b.check as Check).expect.monthlyDollars = 999;
      },
      (b: Record<string, unknown>) => {
        b.result = '12 deposits × $400.00 ≈ $5,000 in one year.';
      },
      (b: Record<string, unknown>) => {
        b.title = '';
      },
      (b: Record<string, unknown>) => {
        (b.check as Check).kind = 'made-up';
      },
      (b: Record<string, unknown>) => {
        delete b.check;
      },
    ]) {
      const a = article();
      mutate(a.content.blocks[12]!);
      expect(canonicalSourceOperations(a).some((op) => op.source.blockIndex === 12)).toBe(false);
    }
    const a = article();
    a.content.blocks = [{ type: 'paragraph', text: 'Save $5000 / 12 = $416.67' }];
    expect(canonicalSourceOperations(a)).toEqual([]);
    expect(validateSourceOperation({ ...ops()[0]!, name: '' }, article())).toEqual([
      'UNNAMED_SOURCE_OPERATION',
    ]);
    expect(validateSourceOperation({ ...ops()[0]!, id: 'unknown' }, article())).toEqual([
      'UNNAMED_SOURCE_OPERATION',
    ]);
    expect(validateSourceOperation(ops()[0]!, { ...article(), id: 'other-article' })).toEqual([
      'STALE_SOURCE_OPERATION',
    ]);
  });
  it('supports explicit structured operation metadata independently of result prose and validates it', () => {
    const a = article();
    const b = a.content.blocks[19]!;
    (b.check as Check).operation = {
      name: 'Annual biweekly savings',
      cadence: 'BIWEEKLY',
      periods: 26,
      amountDollars: 192.31,
    };
    b.result = 'A new way of expressing the same checked operation.';
    expect(canonicalSourceOperations(a)[1]!.id).toBe(ops()[1]!.id);
    expect(canonicalSourceOperations(a)[1]!.source.certification).toBe('structured-check');
    (b.check as Check).operation.periods = 24;
    expect(sourceOperationCheck(b).error).toBe('INVALID_SOURCE_OPERATION_MATH');
  });
  it('changes identity when operands change consistently and refuses missing explicit names', () => {
    const a = article();
    const b = a.content.blocks[12]!;
    (b.check as Check).inputs.goalDollars = 6000;
    (b.check as Check).expect.monthlyDollars = 500;
    b.result = '12 deposits × $500.00 ≈ $6,000 in one year.';
    expect(canonicalSourceOperations(a)[0]!.id).not.toBe(ops()[0]!.id);
    (b.check as Check).operation = {
      name: '',
      cadence: 'MONTHLY',
      periods: 12,
      amountDollars: 500,
    };
    expect(sourceOperationCheck(b).error).toBe('UNNAMED_SOURCE_OPERATION');
  });
  it('Math QA blocks wrong explicit equation output even when the monthly check passes', () => {
    const a = article();
    a.content.blocks[19]!.result = '26 deposits × $999.00 ≈ $5,000 in one year.';
    const qa = runQa(
      {
        title: a.title,
        slug: 'savings-plan',
        excerpt: 'A savings plan',
        seoDescription: 'A savings plan',
        blocks: a.content.blocks.map((b) => blockSchema.parse(b)),
        claims: [],
      },
      { existingSlugs: new Set(), existingTitles: new Set(), otherExcerpts: [] },
    );
    expect(qa.checks.find((c) => c.id === 'calculations')?.passed).toBe(false);
  });
  it('does not launder unsupported external claims through a valid calculation', () => {
    const a = article();
    const qa = runQa(
      {
        title: a.title,
        slug: 'savings-plan',
        excerpt: 'A savings plan',
        seoDescription: 'A savings plan',
        blocks: a.content.blocks.map((b) => blockSchema.parse(b)),
        claims: [
          { claimType: 'SOURCE_REQUIRED_FACT', claim: 'Every bank guarantees 20% returns.' },
        ],
      },
      { existingSlugs: new Set(), existingTitles: new Set(), otherExcerpts: [] },
    );
    expect(qa.checks.find((c) => c.id === 'claims-sourced')?.passed).toBe(false);
    expect(canonicalSourceOperations(a)).toHaveLength(4);
  });
});
