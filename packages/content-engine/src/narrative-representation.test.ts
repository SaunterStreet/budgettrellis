import { expect, it } from 'vitest';
import { designedPackage, designCases } from './fixtures/designed-package';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { narrativeRepresentationIssues } from './narrative-representation';
import { sourceScopeIssues } from './narrative-semantics';
import { narrativeStyleIssues } from './narrative-style';
function plan(
  f = designCases.calculation(),
  version: 'article-skeleton@3' | 'article-skeleton@2' = 'article-skeleton@3',
) {
  f.context.brief.contentPackage!.authoringVersion = version;
  const c = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
it('complete field recaps and unsupported comparative benefits fail without blocking a concrete individual application', () => {
  const f = designedPackage(
    { title: 'A Household Cost Worksheet', pinterestIntent: 'WORKSHEET' },
    {
      type: 'table',
      columns: ['Field', 'Your entry'],
      rows: [
        ['Payment date', ''],
        ['Planned cost', ''],
        ['Account name', ''],
      ],
    },
  );
  const p = plan(f);
  expect(
    sourceScopeIssues(
      ['The fields record Payment date, Planned cost, and Account name for your review.'],
      p,
    ),
  ).not.toEqual([]);
  expect(
    sourceScopeIssues(
      [
        'Check the payment date against your own bill and leave any unclear date open for checking.',
      ],
      p,
    ),
  ).toEqual([]);
  expect(sourceScopeIssues(['A small change beats a dramatic overhaul.'], p)).not.toEqual([]);
  expect(
    sourceScopeIssues(['Do not assume a small change is better than another approach.'], p),
  ).toEqual([]);
  expect(
    narrativeStyleIssues(p, ['This record shows what you entered, not why it happened.'], {
      opening: ['The displayed worksheet does not explain what caused a change.'],
    }),
  ).not.toEqual([]);
});
it('static worked examples cannot impersonate a calculator; explicitly personal tools remain possible', () => {
  const p = plan();
  for (const text of [
    'Enter your own goal amount and timeline into the calculation and read the monthly figure it returns.',
    'Enter your own goal into the displayed calculation. It is not an interactive tool.',
    'You supply your own saved amount and trip total, and the displayed calculation returns the saved share.',
    'The displayed utility takes the goal amount and the month count you provide and shows a monthly savings figure.',
  ])
    expect(sourceScopeIssues([text], p)).not.toEqual([]);
  for (const text of [
    'The displayed example shows the checked result for its illustrative assumptions.',
    'You can enter your own figures into your own calculator and record the result separately.',
    'Check that the goal and timeline match the plan in your own records.',
    'If any input was uncertain when you ran the calculation, mark that uncertainty in your notes.',
    'Do not enter your own figures into the displayed calculation; it is a worked example.',
    'Don’t enter your figures into the displayed calculation; it is a worked example.',
  ])
    expect(narrativeRepresentationIssues([text], p)).toEqual([]);
  expect(
    narrativeRepresentationIssues(
      ['Enter your own goal into the calculation.'],
      plan(designCases.calculation(), 'article-skeleton@2'),
    ),
  ).toEqual([]);
});
it('a canonical action does not gain a completion gate from explanatory prose', () => {
  const f = designedPackage(
    { title: 'A 3-Step Shared Receipt Reconciliation Routine', pinterestIntent: 'STEP_PROCESS' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Gather the receipts and the shared record.',
        'Compare each receipt line to the shared record.',
        'Mark the receipt as reconciled in the shared record.',
      ],
    },
  );
  const p = plan(f);
  expect(
    sourceScopeIssues(
      [
        "Where a receipt line does not match the shared record, the routine's later marking action is not supported for that receipt.",
      ],
      p,
    ),
  ).not.toEqual([]);
  expect(
    narrativeRepresentationIssues(
      [
        'If a record is unclear, you can write a question in your own notes.',
        'If a record is missing, the checklist cannot confirm details you do not have.',
      ],
      p,
    ),
  ).toEqual([]);
});
it('default-row prose cannot silently convert unknown earlier conditions into false', () => {
  const p = plan(designCases.decision());
  for (const text of [
    'If no row matches, the final row applies.',
    'If the earlier input is unknown, take another matching row.',
    'When no condition is confirmed, use the other outcome.',
  ])
    expect(sourceScopeIssues([text], p)).not.toEqual([]);
  expect(
    narrativeRepresentationIssues(
      [
        'Verify the inputs before reading the source caption. Keep any unresolved detail open rather than deciding it either way.',
        'If an earlier input is unknown, do not choose another row.',
      ],
      p,
    ),
  ).toEqual([]);
});
it('complete period recaps and dimension enumerations fail; concrete application remains distinct', () => {
  const f = designedPackage(
    { title: 'A 3-Day Order Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Day 1: Gather and read your gift-order records.',
        'Day 2: Check each gift order against your own records.',
        'Day 3: Resolve any unclear or incomplete gift-order records.',
      ],
    },
  );
  expect(
    sourceScopeIssues(
      [
        'On the first day you gather and read your gift-order records; on the second you check each gift order against your own records; on the third you resolve any unclear or incomplete gift-order records.',
      ],
      plan(f),
    ),
  ).not.toEqual([]);
  const comparison = plan(designCases.comparison());
  expect(
    narrativeRepresentationIssues(
      [
        'The table compares both options across these dimensions: Entry, Correction, Review. Read each row across the columns.',
      ],
      comparison,
    ),
  ).not.toEqual([]);
  expect(
    narrativeRepresentationIssues(
      ['Check how an entry in your own record was corrected before comparing the choices.'],
      comparison,
    ),
  ).toEqual([]);
});

it('a checklist cannot acquire the calculation instructions from an unrelated writer template', () => {
  const p = plan(designCases.checklist());
  const incident =
    'If you want to apply the same operation to your own figures, use a separate calculator or spreadsheet you control, since the displayed example is static and does not accept your inputs.';
  expect(narrativeRepresentationIssues([incident], p)).not.toEqual([]);
  expect(
    narrativeRepresentationIssues(
      ['You can total your figures in your own separate spreadsheet if you want to.'],
      p,
    ),
  ).toEqual([]);
  expect(narrativeRepresentationIssues(['No displayed example is supplied here.'], p)).toEqual([]);
});
