import { expect, it } from 'vitest';
import {
  ProviderResponseError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { designCases } from './fixtures/designed-package';
import { reviewFreshSourceUtility } from './source-utility-review';
import { generateBrief } from './index';
import type { BriefVariables } from './prompts';
function fixture(make = designCases.worksheet) {
  const f = make();
  const brief = structuredClone(f.context.brief);
  brief.contentPackage!.narrativeOutput = 'plain-slot@3';
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const vars: BriefVariables = {
    readerPromise: f.promise,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    topicTitle: f.context.topicTitle,
    primaryKeyword: 'household',
    secondaryKeywords: [],
    categoryName: 'Household',
    searchIntent: 'informational',
    pinterestIntent: f.promise.kind,
    internalLinks: [],
  };
  return { brief, vars };
}
function provider(fn: (r: TextGenerationRequest) => unknown): TextGenerationProvider {
  return {
    name: 'fixture',
    configured: true,
    generateStructured: async (r: TextGenerationRequest) => ({
      data: fn(r) as never,
      meta: {
        provider: 'fixture',
        model: 'fixture',
        promptVersion: r.promptVersion,
        timestamp: 'now',
      },
    }),
  } as unknown as TextGenerationProvider;
}
it('a budget form with only funds fails before a paid review without changing its source', async () => {
  const { brief, vars } = fixture();
  vars.topicTitle = 'A Household Budget Worksheet';
  brief.contentPackage!.centralSource!.block = {
    type: 'table',
    columns: ['Field', 'Your entry'],
    rows: [
      ['Available funds', ''],
      ['Notes', ''],
    ],
  };
  const before = JSON.stringify(brief);
  expect(
    (
      await reviewFreshSourceUtility(
        provider(() => {
          throw Error('unnecessary spend');
        }),
        brief,
        vars,
      )
    ).issues.join(' '),
  ).toContain('planned spending/cost input');
  expect(JSON.stringify(brief)).toBe(before);
  brief.contentPackage!.centralSource!.block.rows.push(['Planned cost', '']);
  expect(
    (
      await reviewFreshSourceUtility(
        provider(() => ({ issue: null })),
        brief,
        vars,
      )
    ).issues,
  ).toEqual([]);
});
it('old seals do not acquire a new paid judgment; unsupported quotes and malformed receipts fail closed', async () => {
  const { brief, vars } = fixture();
  brief.contentPackage!.narrativeOutput = 'plain-slot@2';
  expect(
    await reviewFreshSourceUtility(
      provider(() => {
        throw Error('legacy spend');
      }),
      brief,
      vars,
    ),
  ).toEqual({ issues: [] });
  brief.contentPackage!.narrativeOutput = 'plain-slot@3';
  await expect(
    reviewFreshSourceUtility(
      provider(() => ({
        issue: {
          kind: 'MISSING_INPUT',
          quote: 'forged absent source',
          reason: 'This phrase is outside the exact supplied candidate.',
        },
      })),
      brief,
      vars,
    ),
  ).rejects.toThrow('outside');
  await expect(
    reviewFreshSourceUtility(
      provider(() => ({ issue: null, bypass: true })),
      brief,
      vars,
    ),
  ).rejects.toThrow();
});
it('a rejected utility uses the existing one complete replacement and reports every paid review', async () => {
  const { brief, vars } = fixture(designCases.reference);
  const source = brief.contentPackage!.centralSource!.block;
  if (source.type !== 'table') throw Error('table');
  const quote = source.rows[0]![0]!;
  const calls: TextGenerationRequest[] = [];
  let reviews = 0;
  const result = await generateBrief(
    provider((r) => {
      calls.push(r);
      if (r.task === 'brief.source-review')
        return ++reviews === 1
          ? {
              issue: {
                kind: 'UNSUPPORTED_PROPERTY',
                quote,
                reason:
                  'Fixture source property is unsupported; retain complete promise in a new source.',
              },
            }
          : { issue: null };
      return {
        centralUtilityName: brief.contentPackage!.centralUtilityName,
        centralSource: source,
      };
    }),
    project,
    vars,
  );
  expect(calls.map((c) => c.task)).toEqual([
    'brief.generate',
    'brief.source-review',
    'brief.generate',
    'brief.source-review',
  ]);
  expect(result.meta).toMatchObject({
    sourceUtilityReview: { promptVersion: 'source-utility-review@19' },
    packagePlanningRetry: {
      used: true,
      firstMeta: { sourceUtilityReview: { promptVersion: 'source-utility-review@19' } },
    },
  });
  expect(result.brief.contentPackage!.centralSource!.block).toEqual(source);
  expect(calls[2]!.prompt).toContain('UNSUPPORTED_PROPERTY');
});

it('a malformed additional receipt stops without replacing the source and retains both paid identities', async () => {
  const { brief, vars } = fixture(designCases.reference);
  const calls: TextGenerationRequest[] = [];
  let rejected = 0;
  let error: unknown;
  try {
    await generateBrief(
      provider((r) => {
        calls.push(r);
        return r.task === 'brief.source-review'
          ? { issue: null, bypass: true }
          : {
              centralUtilityName: brief.contentPackage!.centralUtilityName,
              centralSource: brief.contentPackage!.centralSource!.block,
            };
      }),
      project,
      vars,
      async () => {
        rejected++;
      },
    );
  } catch (caught) {
    error = caught;
  }
  expect(calls.map((r) => r.task)).toEqual([
    'brief.generate',
    'brief.source-review',
    'brief.source-review',
  ]);
  expect(rejected).toBe(0);
  expect(error).toMatchObject({
    output: {
      meta: {
        promptVersion: 'brief-source-design@24',
        sourceUtilityReview: { promptVersion: 'source-utility-review@19' },
      },
    },
  });
});
it('a failed additional provider preserves its fault and records the paid source exactly once', async () => {
  const { brief, vars } = fixture(designCases.reference);
  const paid: unknown[] = [];
  const failure = new ProviderResponseError('fixture', 'review unavailable', 503);
  await expect(
    generateBrief(
      provider((r) => {
        if (r.task === 'brief.source-review') throw failure;
        return {
          centralUtilityName: brief.contentPackage!.centralUtilityName,
          centralSource: brief.contentPackage!.centralSource!.block,
        };
      }),
      project,
      vars,
      async (meta) => {
        paid.push(meta);
      },
    ),
  ).rejects.toBe(failure);
  expect(paid).toHaveLength(1);
  expect(paid[0]).toMatchObject({ promptVersion: 'brief-source-design@24' });
});

it('fresh comparison adequacy needs its expected baseline; old review contracts remain intact', async () => {
  const f = designCases.comparison(),
    pkg = f.context.brief.contentPackage!;
  pkg.narrativeOutput = 'plain-slot@4';
  if (pkg.centralSource!.block.type !== 'table') throw Error('Expected table');
  pkg.centralSource!.block.rows[0] = [
    'How a shortfall shows',
    'Pool balance drops',
    'One contribution log falls behind others',
  ];
  const before = JSON.stringify(pkg.centralSource);
  let paid = 0;
  const p = {
    generateStructured: async () => {
      paid++;
      return {
        data: { issue: null },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: 'now',
          promptVersion: 'source-utility-review@2',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  const vars = {
    topicTitle: f.promise.topicSnapshot.title,
    readerPromise: f.promise,
  } as BriefVariables;
  expect((await reviewFreshSourceUtility(p, f.context.brief, vars)).issues.join(' ')).toContain(
    'expected baseline',
  );
  expect(paid).toBe(0);
  expect(JSON.stringify(pkg.centralSource)).toBe(before);
  pkg.narrativeOutput = 'plain-slot@3';
  expect((await reviewFreshSourceUtility(p, f.context.brief, vars)).issues).toEqual([]);
  expect(paid).toBe(1);
});

it('fresh named records are reviewed as records and never as payment decisions', async () => {
  const f = designCases.categories();
  f.context.brief.contentPackage!.narrativeOutput = 'plain-slot@4';
  let req: TextGenerationRequest | undefined;
  const p = {
    generateStructured: async (r: TextGenerationRequest) => {
      req = r;
      return {
        data: { issue: null },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: 'now',
          promptVersion: r.promptVersion,
        },
      };
    },
  } as unknown as TextGenerationProvider;
  await reviewFreshSourceUtility(p, f.context.brief, {
    topicTitle: f.promise.topicSnapshot.title,
    readerPromise: f.promise,
  } as BriefVariables);
  expect(req!.system).toContain('Do not demand payment availability from a record');
  expect(req!.system!.split('\n')[0]).not.toContain('MISSING_INPUT');
  expect(req!.promptVersion).toBe('source-utility-review@2');
});

it('fresh action review distinguishes neutral records from an actual irreversible source operation', async () => {
  const f = fixture();
  f.brief.contentPackage!.narrativeOutput = 'plain-slot@5';
  f.vars.readerPromise = { ...f.vars.readerPromise!, kind: 'CHECKLIST' };
  for (const [entry, allowed] of [
    ['Record who has paid their share', false],
    ['List every item you plan to buy', false],
    ['Pay the outstanding balance', true],
    ['Day 4: Decide each toss-pile receipt, then act on it', true],
  ] as const) {
    f.brief.contentPackage!.centralSource!.block = { type: 'list', ordered: false, items: [entry] };
    let request: TextGenerationRequest | undefined;
    await reviewFreshSourceUtility(
      provider((r) => {
        request = r;
        return { issue: null };
      }),
      f.brief,
      f.vars,
    );
    const wire = JSON.stringify(request!.schemaHint);
    expect(wire.includes('UNRESOLVED_ACTION')).toBe(allowed);
    expect(request!.promptVersion).toBe('source-utility-review@3');
  }
});
it('automatic totals need the actual configured comparison alternative, retaining old contracts and exact cells', async () => {
  const f = fixture(designCases.comparison);
  const pkg = f.brief.contentPackage!;
  pkg.narrativeOutput = 'plain-slot@5';
  pkg.centralSource!.block = {
    type: 'table',
    columns: ['Dimension', 'Receipt folder', 'Expense spreadsheet'],
    rows: [['Totals', 'Added by hand when needed', 'Formula sums update on edit']],
  };
  let calls = 0;
  const p = provider(() => {
    calls++;
    return { issue: null };
  });
  const before = JSON.stringify(pkg.centralSource);
  expect((await reviewFreshSourceUtility(p, f.brief, f.vars)).issues.join(' ')).toContain(
    'configured',
  );
  expect(calls).toBe(0);
  expect(JSON.stringify(pkg.centralSource)).toBe(before);
  pkg.centralSource!.block.columns[2] = 'Formula-enabled spreadsheet';
  expect((await reviewFreshSourceUtility(p, f.brief, f.vars)).issues).toEqual([]);
  expect(calls).toBe(1);
});

it('fresh shortfall language requires a visible baseline, not a gap label; legacy contracts and source remain unchanged', async () => {
  const f = fixture(designCases.comparison);
  const pkg = f.brief.contentPackage!;
  pkg.narrativeOutput = 'plain-slot@6';
  pkg.centralSource!.block = {
    type: 'table',
    columns: ['Dimension', 'Shared wallet', 'Separate records'],
    rows: [['Shortfall', 'Gap shown in balance', 'Gap shown in each record']],
  };
  const before = JSON.stringify(pkg.centralSource);
  let calls = 0;
  const p = provider(() => {
    calls++;
    return { issue: null };
  });
  expect((await reviewFreshSourceUtility(p, f.brief, f.vars)).issues.join(' ')).toContain(
    'baseline',
  );
  expect(calls).toBe(0);
  expect(JSON.stringify(pkg.centralSource)).toBe(before);
  pkg.narrativeOutput = 'plain-slot@5';
  expect((await reviewFreshSourceUtility(p, f.brief, f.vars)).issues).toEqual([]);
  pkg.narrativeOutput = 'plain-slot@6';
  pkg.centralSource!.block.rows[0] = [
    'Shortfall',
    'Compare with planned spending',
    'Compare with agreed contribution',
  ];
  expect((await reviewFreshSourceUtility(p, f.brief, f.vars)).issues).toEqual([]);
  expect(calls).toBe(2);
});

it('process review can identify missing arithmetic operands while neutral vendor planning is not treated as payment', async () => {
  const f = fixture(designCases.steps);
  f.brief.contentPackage!.narrativeOutput = 'plain-slot@6';
  let req: TextGenerationRequest | undefined;
  await reviewFreshSourceUtility(
    provider((r) => {
      req = r;
      return { issue: null };
    }),
    f.brief,
    f.vars,
  );
  expect(JSON.stringify(req!.schemaHint)).toContain('MISSING_INPUT');
  expect(JSON.stringify(req!.schemaHint)).not.toContain('UNRESOLVED_ACTION');
  expect(req!.system).toContain('Choosing a potential supplier is planning');
  expect(req!.system).toContain('Waiting/deferment requires no money');
});

it('fresh scalar acquisition and same-scope references are reviewed without inventing a summation requirement', async () => {
  const { default: incidents } =
    await import('./fixtures/development-plain10-writing-guidance.json');
  const { deriveReaderPromise } = await import('./reader-promise');
  const { assembleSourceBrief } = await import('./source-planning');
  const { briefOutputSchema } = await import('./contracts');
  const c = incidents.cases.find((c) => c.id.endsWith('-38'))!;
  const { vars } = fixture();
  vars.topicTitle = c.topic.title;
  vars.readerPromise = deriveReaderPromise(c.topic, 'TOPIC', 'reader-promise@7');
  const brief = briefOutputSchema.parse(assembleSourceBrief(c.failedOutput, vars));
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const original = JSON.stringify(brief);
  const requests: TextGenerationRequest[] = [];
  expect(
    (
      await reviewFreshSourceUtility(
        provider((r) => {
          requests.push(r);
          return { issue: null };
        }),
        brief,
        vars,
      )
    ).issues,
  ).toEqual([]);
  expect(requests).toHaveLength(1);
  expect(requests[0]!.promptVersion).toBe('source-utility-review@19');
  expect(requests[0]!.system).toContain('Positive recording/writing that amount acquires it');
  expect(requests[0]!.system).toContain('without restating its day/step index');
  expect(requests[0]!.system).toContain(
    'per-receipt/category values are not an overall expense aggregate',
  );
  expect(JSON.stringify(brief)).toBe(original);
  const bad = incidents.cases.find((c) => c.id.endsWith('-28'))!;
  vars.topicTitle = bad.topic.title;
  vars.readerPromise = deriveReaderPromise(bad.topic, 'TOPIC', 'reader-promise@7');
  const incomplete = briefOutputSchema.parse(assembleSourceBrief(bad.failedOutput, vars));
  expect(
    (
      await reviewFreshSourceUtility(
        provider(() => {
          throw Error('unnecessary spend');
        }),
        incomplete,
        vars,
      )
    ).issues.join(' '),
  ).toContain('baseline');
});
