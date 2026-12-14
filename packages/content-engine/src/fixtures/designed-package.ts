/** Generic contract fixtures, separate from both frozen evaluation corpora. */
import { derivePackageReaderPromise, type TopicPromiseInput } from '../reader-promise';
import { compatibleRepresentations } from '../content-package';
import { buildPlanningCatalog } from '../plan-catalog';
import { compilePlanSelection, type PlanContext } from '../content-plan';
import type { Block } from '../blocks';
export function designedPackage(
  topic: TopicPromiseInput,
  block?: Block,
  calculations?: PlanContext['brief']['calculationRequests'],
  utilityName?: string,
) {
  const promise = derivePackageReaderPromise(topic);
  const context: PlanContext = {
    articleId: 'design-fixture',
    projectId: 'design-project',
    topicId: 'design-topic',
    briefId: 'design-brief',
    topicTitle: topic.title,
    readerPromise: promise,
    internalLinks: [],
    brief: {
      angle: 'Useful reader-controlled household guidance.',
      keywords: [topic.primaryKeyword ?? 'household'],
      wordTarget: 800,
      claims: [],
      outline: [
        {
          heading: 'Use your household reference',
          points: ['Explain how to use the reference with your records.'],
          blockTypes: [],
        },
      ],
      utilityPlan: { promiseId: promise.id, sourceSections: [0] },
      contentPackage: {
        version: 'content-package@2',
        promiseId: promise.id,
        topicInputHash: promise.inputHash,
        readerIntent: 'Use the complete household reference with your own records.',
        centralUtilityName: utilityName ?? topic.title.split(':')[0]!,
        articleSections: [
          {
            sectionIndex: 0,
            role: 'CENTRAL',
            explanationGoal: 'Explain how to use the complete reference with your records.',
          },
        ],
        creativeRepresentations: compatibleRepresentations(promise),
        ...(block ? { centralSource: { sectionIndex: 0, block: block as never } } : {}),
      },
      ...(calculations ? { calculationRequests: calculations } : {}),
    },
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: 'Use this household reference with your own records before deciding what action to take.',
    },
    { type: 'heading', level: 2, text: context.brief.outline[0]!.heading },
    {
      type: 'paragraph',
      text: 'Check the entries against your records and leave uncertain information open for review.',
    },
    ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
  ];
  return {
    context,
    promise,
    plan,
    article: {
      id: plan.owner.articleId,
      title: plan.topicTitle,
      content: { contentPlan: plan, blocks },
    },
  };
}
export const designCases = {
  checklist: () =>
    designedPackage(
      {
        title: '4 Household Record Checks',
        primaryKeyword: 'household checks',
        pinterestIntent: 'CHECKLIST',
      },
      {
        type: 'list',
        ordered: false,
        items: [
          'Check the next bill date in your records.',
          'Review the amount you have already assigned.',
          'Confirm which account will cover the bill.',
          'Mark any missing information for review.',
        ],
      },
    ),
  categories: () =>
    designedPackage(
      {
        title: '7 Household Cost Categories',
        primaryKeyword: 'household categories',
        pinterestIntent: 'CATEGORY_SET',
      },
      {
        type: 'list',
        ordered: false,
        items: [
          'Cleaning supplies',
          'Kitchen replacements',
          'Laundry supplies',
          'Garden materials',
          'Home office supplies',
          'Storage containers',
          'Routine repairs',
        ],
      },
    ),
  comparison: () =>
    designedPackage(
      {
        title: 'Paper vs Digital: Household Planning Comparison',
        primaryKeyword: 'household planning comparison',
        pinterestIntent: 'COMPARISON',
      },
      {
        type: 'table',
        columns: ['Dimension', 'Paper', 'Digital'],
        caption: 'Paper vs Digital',
        rows: [
          ['Entry', 'Write in your notebook', 'Type in your chosen note'],
          ['Correction', 'Cross out and write the change', 'Edit the text in your note'],
          ['Review', 'Read your written page', 'Open and read your note'],
        ],
      },
    ),
  worksheet: () =>
    designedPackage(
      {
        title: 'Household Project Budget Worksheet',
        primaryKeyword: 'household budget worksheet',
        pinterestIntent: 'WORKSHEET',
        notes: 'Exact fields required: Materials | Tools | Transport | Total limit',
      },
      {
        type: 'table',
        columns: ['Field', 'Your entry'],
        rows: [
          ['Materials', ''],
          ['Tools', ''],
          ['Transport', ''],
          ['Total limit', ''],
        ],
      },
    ),
  schedule: () =>
    designedPackage(
      {
        title: '4-Week Household Planning Schedule',
        primaryKeyword: 'household planning schedule',
        pinterestIntent: 'SCHEDULE',
      },
      {
        type: 'list',
        ordered: true,
        items: [
          'Week 1: List the household work you want to complete.',
          'Week 2: Gather the materials you already have available.',
          'Week 3: Choose a time for each planned task.',
          'Week 4: Review completed work and note unfinished tasks.',
        ],
      },
      undefined,
      '4-Week Household Schedule',
    ),
  steps: () =>
    designedPackage(
      {
        title: '3-Step Household Record Routine',
        primaryKeyword: 'household record routine',
        pinterestIntent: 'STEP_PROCESS',
      },
      {
        type: 'list',
        ordered: true,
        items: [
          'Gather the records you need to review.',
          'Check each record for missing information.',
          'Mark the records that need another review.',
        ],
      },
    ),
  reference: () =>
    designedPackage(
      {
        title: '3 Household Terms Reference',
        primaryKeyword: 'household terms',
        pinterestIntent: 'REFERENCE',
      },
      {
        type: 'table',
        columns: ['Term', 'Meaning'],
        rows: [
          ['Available money', 'Money you can assign to household costs'],
          ['Bill date', 'Date you intend to pay a bill'],
          ['Planned purchase', 'An item you have chosen to fund'],
        ],
      },
    ),
  tracker: () =>
    designedPackage(
      {
        title: '4-Week Household Spending Tracker',
        primaryKeyword: 'household spending tracker',
        pinterestIntent: 'TRACKER',
      },
      {
        type: 'table',
        columns: ['Week', 'Amount', 'Notes'],
        rows: Array.from({ length: 4 }, (_, i) => ['Week ' + (i + 1), '', '']),
      },
    ),
  decision: () =>
    designedPackage(
      {
        title: 'Keep, Donate, or Sell: A Household Decision Guide',
        primaryKeyword: 'household decision',
        pinterestIntent: 'DECISION_RULE',
        notes: 'Outcomes: Keep; Donate; Sell',
      },
      {
        type: 'table',
        columns: ['If', 'Choose'],
        caption: 'Use the first matching row.',
        rows: [
          ['You have a planned use for the item', 'Keep'],
          ['You do not need the item and prefer to give it away', 'Donate'],
          ['You do not need the item and prefer to offer it for sale', 'Sell'],
        ],
      },
    ),
  calculation: () =>
    designedPackage(
      {
        title: 'Household Savings Goal Calculation',
        primaryKeyword: 'savings goal calculation',
        pinterestIntent: 'CALCULATION',
      },
      undefined,
      [
        {
          kind: 'savings-goal',
          purpose: 'ILLUSTRATIVE_ASSUMPTION',
          sourceSection: 0,
          inputs: { goalDollars: 480, months: 6 },
        },
      ],
    ),
};
