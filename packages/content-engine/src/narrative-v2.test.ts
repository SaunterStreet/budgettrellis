import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { designCases, designedPackage } from './fixtures/designed-package';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { compileArticleSkeleton } from './article-skeleton';
import { sourceScopeIssues, narrativeRepetitionIssues } from './narrative-semantics';
function modern(f = designCases.decision()) {
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@2';
  const catalog = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
it('decision mapping prose is forbidden even when it resembles a correct branch; the exact table owns every outcome', () => {
  const plan = modern();
  const row = plan.objects.find((o) => o.block.type === 'table')!;
  if (row.block.type !== 'table') throw Error('table');
  const label = row.block.rows[0]![1]!;
  for (const text of [
    `${label} is the choice when the opposite condition holds.`,
    `If the input is missing, otherwise choose ${label}.`,
    `The ${label} outcome means any condition is sufficient.`,
    `When only part of the condition is met, pick ${label}.`,
  ])
    expect(sourceScopeIssues([text], plan)).not.toEqual([]);
  expect(
    sourceScopeIssues(
      [
        'Verify the requested inputs, then read each complete condition in the table. Leave an unresolved input unanswered until you have checked your records.',
      ],
      plan,
    ),
  ).toEqual([]);
});
it('source absence and blank fields do not license legal, causal or record-cardinality claims', () => {
  const plan = modern(designCases.worksheet());
  for (const text of [
    'This sheet is not a contract.',
    'It does not create an obligation.',
    'A short record is easier to sustain.',
    'Preparing this record reduces the chance of overlooking costs.',
    'Record one purchase per day.',
    'Do not add rows to your own record.',
  ])
    expect(sourceScopeIssues([text], plan)).not.toEqual([]);
  expect(
    sourceScopeIssues(
      ['You can extend your own record when you need room for another entry.'],
      plan,
    ),
  ).toEqual([]);
});
it('all/every instruction cannot become a chosen subset and no partial-total rule is invented', () => {
  const f = designedPackage(
    { title: 'A 3-Day Order Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Day 1: List every order placed.',
        'Day 2: Gather each order confirmation.',
        'Day 3: Review the order records.',
      ],
    },
  );
  const plan = modern(f);
  expect(sourceScopeIssues(['Choose which orders to include in your record.'], plan)).not.toEqual(
    [],
  );
  expect(sourceScopeIssues(['Exclude unresolved entries from the total.'], plan)).not.toEqual([]);
});
it('period identity also binds inside natural headings without rewriting old skeleton identities', () => {
  const f = designedPackage(
    { title: 'A 3-Day Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: ['Day 1: Gather receipts.', 'Day 2: Sort receipts.', 'Day 3: Verify receipts.'],
    },
  );
  f.context.brief.outline[0]!.heading = 'How to Run Day 2';
  const p = modern(f);
  expect(compileArticleSkeleton(p).slots[1]!.periodSource?.entry).toBe('Day 2: Sort receipts.');
  expect(readContentPlan(p)).toEqual(p);
});
it('near-duplicate explanations are rejected within and across slots', () => {
  const a =
    'Keep the reference beside your records while reviewing the entries carefully before deciding which information needs clarification.';
  const b =
    'Keep this reference beside your records while reviewing the entries carefully before deciding which information needs clarification.';
  expect(narrativeRepetitionIssues({ opening: [a] }, [b])).not.toEqual([]);
  expect(narrativeRepetitionIssues({}, [a + ' ' + b])).not.toEqual([]);
  expect(
    narrativeRepetitionIssues({ opening: [a] }, [
      'Find the original receipt for an unresolved entry and compare its description with the record you kept.',
    ]),
  ).toEqual([]);
});
it('ordered payload has no provider-owned IDs; schema repair preserves accepted work and checkpoint accounting', async () => {
  const plan = modern(designCases.worksheet());
  const reqs: TextGenerationRequest[] = [];
  const opening =
    'Bring your existing records and identify the information you still need to verify.';
  const provider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('unused');
    },
    generateStructured: async (req: TextGenerationRequest) => {
      reqs.push(req);
      return {
        data: {
          prose:
            reqs.length === 1
              ? [opening, 'Record one purchase per day in your own spending record.']
              : [
                  'Use the field labels to record your own information, leaving unresolved entries for a later check against the original record.',
                ],
        },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: req.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as TextGenerationProvider;
  const result = await generateSkeletonNarrative(provider, plan);
  expect(reqs).toHaveLength(2);
  expect(result.narrative.opening).toEqual([opening]);
  expect(reqs[1]!.variables!.slots as unknown[]).toHaveLength(1);
  expect(reqs[0]!.schemaHint!.properties).toHaveProperty('prose');
  expect(reqs[0]!.schemaHint!.properties).not.toHaveProperty('slots');
  expect(readNarrativeCheckpoint(result.checkpoint, plan)).toEqual(result.checkpoint);
  await generateSkeletonNarrative(provider, plan, { checkpoint: result.checkpoint });
  expect(reqs).toHaveLength(2);
});

it('a decision can describe its inputs and record named outcomes without assigning a branch', () => {
  const plan = modern();
  expect(
    sourceScopeIssues(
      [
        'Write the choice from the table beside the record you checked. Gather condition records before applying the rule.',
      ],
      plan,
    ),
  ).toEqual([]);
});

it('period labels cannot be recast as an unbound sequence', () => {
  const f = designedPackage(
    { title: 'A 3-Day Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: ['Day 1: Gather records.', 'Day 2: Sort records.', 'Day 3: Verify records.'],
    },
  );
  const plan = modern(f);
  expect(
    sourceScopeIssues(['The day labels are only steps, not a daily schedule.'], plan),
  ).not.toEqual([]);
});

it('causal benefits and legal negatives cannot be manufactured by changing their phrasing', () => {
  const plan = modern(designCases.worksheet());
  for (const text of [
    'Treat this record not as a contract.',
    'It does not create legal duties or settle disputes.',
    'A short focused record can be easier to keep up with than a broad log.',
    'Preparation is what prevents renegotiation mid-match.',
    'Receipts drift out of sync for practical reasons.',
  ])
    expect(sourceScopeIssues([text], plan)).not.toEqual([]);
});

it('decision input names in conditional record-gathering prose are not branch assignments', () => {
  const p = modern();
  expect(
    sourceScopeIssues(
      ['Gather a repair estimate if one is available, and leave missing evidence unresolved.'],
      p,
    ),
  ).toEqual([]);
});
