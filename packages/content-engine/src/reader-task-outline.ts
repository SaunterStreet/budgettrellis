import { sourceStartsWithPreparation } from './utility-prose-task';
/** Fresh-brief planning only. Never applied while reading an existing seal.
 * Reader tasks are structural metadata; they add no source claims. */
import type { BriefOutput } from './index';
import type { ReaderPromise } from './reader-promise';
import { packageContractIssues } from './content-package';
import { ContentPlanError } from './plan-contract';
import { compileDecisionMap } from './decision-map';

/** Both normal and exceptional fresh planning use the same code-owned source
 * and task normalization. This never runs while reading a sealed plan. */
export function prepareFreshSourceBrief(brief: BriefOutput, promise: ReaderPromise): BriefOutput {
  const out = structuredClone(brief);
  if (
    !['reader-promise@6', 'reader-promise@7'].includes(promise.version) ||
    out.contentPackage?.authoringVersion !== 'article-skeleton@3'
  )
    return out;
  if (
    promise.version === 'reader-promise@7' &&
    promise.kind === 'DECISION_RULE' &&
    !out.utilityPlan?.missingReasons?.length
  ) {
    const pkg = out.contentPackage;
    if (!pkg.decisionMap)
      throw new ContentPlanError(
        'New decisions require a complete confirmed-input map before sealing.',
      );
    if (pkg.centralSource)
      throw new ContentPlanError(
        'The decision map owns its source; omit independently authored rows.',
      );
    pkg.centralSource = { sectionIndex: 1, block: compileDecisionMap(pkg.decisionMap) };
  }
  if (out.contentPackage?.articleWriting === 'WHOLE_ARTICLE') return out;
  return readerTaskOutline(out, promise);
}
const tasks: Partial<Record<ReaderPromise['kind'], [string, string, string]>> = {
  DECISION_RULE: [
    'Check the decision inputs',
    'Explain reading the ordered source rule once without assigning or redefining branches.',
    'Record your choice and unresolved inputs',
  ],
  COMPARISON: [
    'Prepare the choices you want to compare',
    'Explain reading the exact displayed comparison dimensions without adding option properties.',
    'Check the comparison against your records',
  ],
  CALCULATION: [
    'Check your calculation inputs',
    'Explain reading the named inputs and checked result qualitatively, without recomputing or adding arithmetic.',
    'Use the result in your own review',
  ],
  CATEGORY_SET: [
    'Gather your plan and cost records',
    'Explain matching the displayed names to reader-owned records without asserting category properties or listing the full set again.',
    'Apply the categories to your own plan',
  ],
  COUNTED_LIST: [
    'Prepare your choices and records',
    'Explain consulting the displayed suggestions without enumerating them again or inventing their properties.',
    'Apply the suggestions to your own situation',
  ],
  REFERENCE: [
    'Prepare the question you want to check',
    'Explain looking up a term in the displayed reference without reconstructing its definitions.',
    'Match the reference to your own records',
  ],
  CHECKLIST: [
    'Prepare the records for your checks',
    'Explain using the independent displayed checks without imposing an order or repeating the complete list.',
    'Record results and open questions',
  ],
  STEP_PROCESS: [
    'Prepare the inputs for the routine',
    'Explain following the displayed source order without retelling each step or adding a competing routine.',
    'Record actions and unresolved questions',
  ],
  SCHEDULE: [
    'Prepare the records for the schedule',
    'Explain using the exact displayed periods and actions without changing cadence or retelling the complete sequence.',
    'Record progress and open questions',
  ],
  CHALLENGE: [
    'Prepare the records for the challenge',
    'Explain following the exact displayed period actions without narrowing their scope or retelling every stage.',
    'Record completed actions and open questions',
  ],
  WORKSHEET: [
    'Gather the information you will enter',
    'Explain filling the exact displayed fields from reader-owned records without adding example values or restricting the reader’s personal copy.',
    'Check your entered information',
  ],
  TRACKER: [
    'Gather the information you will record',
    'Explain using the displayed periods and recording fields without inventing transaction cardinality or values.',
    'Review your recorded information',
  ],
};
export function readerTaskOutline(brief: BriefOutput, promise: ReaderPromise): BriefOutput {
  const out = structuredClone(brief),
    pkg = out.contentPackage;
  if (pkg?.narrativeComposition === 'evidence-first@1') {
    out.outline = [
      { heading: 'Understand the task', points: [], blockTypes: ['heading', 'paragraph'] },
      { heading: pkg.centralUtilityName, points: [], blockTypes: ['heading', 'paragraph'] },
      { heading: 'Apply it to your situation', points: [], blockTypes: ['heading', 'paragraph'] },
    ];
    pkg.articleSections = [
      {
        sectionIndex: 0,
        role: 'EXPLANATION',
        explanationGoal:
          'Explain the relevant researched distinction or mechanism that helps the reader understand this task. Use the ledger scope and conditions, rather than recap fields.',
      },
      {
        sectionIndex: 1,
        role: promise.kind === 'ARTIFACT_OPTIONAL' ? 'EXPLANATION' : 'CENTRAL',
        explanationGoal:
          'Explain how the reader uses and interprets the complete displayed utility in light of the relevant knowledge. Code inserts the source once; do not enumerate it again.',
      },
      {
        sectionIndex: 2,
        role: 'APPLICATION',
        explanationGoal:
          'Develop a distinct supported application or reader-owned qualitative situation, and a practical next action. Do not repeat the prior explanation or assume unspecified record capabilities.',
      },
    ];
    return out;
  }
  const design = tasks[promise.kind];
  if (
    pkg?.authoringVersion !== 'article-skeleton@3' ||
    !design ||
    out.utilityPlan?.missingReasons?.length ||
    (out.claims?.length ?? 0) ||
    pkg.secondarySources?.length ||
    (pkg.centralSource && out.calculationRequests?.length)
  )
    return out;
  // Fresh @6 code owns section roles and source placement before validating
  // that metadata. All source/promise checks still run on the finished brief.
  if (!['reader-promise@6', 'reader-promise@7'].includes(promise.version)) {
    const before = packageContractIssues(out, promise);
    if (before.length) throw new ContentPlanError(before.join(' '));
  }
  if (!pkg.centralSource && !out.calculationRequests?.length) return out;
  // Bind unchanged source material to the new code-owned central section.
  if (pkg.centralSource) pkg.centralSource.sectionIndex = 1;
  for (const calculation of out.calculationRequests ?? []) calculation.sourceSection = 1;
  out.utilityPlan!.sourceSections = [1];
  const title = promise.topicSnapshot.title;
  // Keep the complete semantic subject in the section for the promise gate.
  // An imperative title already names the task; another Use prefix is ungrammatical.
  const centralHeading =
    ['reader-promise@6', 'reader-promise@7'].includes(promise.version) &&
    /^(?:calculate|plan|use|create|build|track|record|check|review|keep|choose|sort|prepare|organize|compare)\b/i.test(
      title,
    )
      ? title
      : `Use ${title}`;
  const applicationHeadings: Record<string, string> = {
    COUNTED_LIST: 'Use the suggestions in your own task',
    CATEGORY_SET: 'Document your category choices',
    CHECKLIST: 'Keep the context of your checks',
    STEP_PROCESS: 'Record the result of your routine',
    SCHEDULE: 'Carry forward your completed plan',
    CHALLENGE: 'Record what you completed',
    WORKSHEET: 'Hand off your entered information',
    TRACKER: 'Keep context beside your recorded entry',
    COMPARISON: 'Record your own comparison preference',
    DECISION_RULE: 'Keep your confirmed input context',
    CALCULATION: 'Record your calculation context',
    REFERENCE: 'Note how you used a reference term',
  };
  const applicationHeading = [
    'plain-slot@4',
    'plain-slot@5',
    'plain-slot@6',
    'plain-slot@7',
    'plain-slot@9',
    'plain-slot@10',
    'plain-slot@11',
    'plain-slot@12',
    'plain-slot@13',
    'plain-slot@14',
    'plain-slot@15',
    'plain-slot@16',
    'plain-slot@17',
    'plain-slot@18',
    'plain-slot@19',
    'plain-slot@20',
    'plain-slot@21',
    'plain-slot@22',
    'plain-slot@23',
    'plain-slot@24',
    'plain-slot@25',
    'plain-slot@26',
    'plain-slot@27',
    'plain-slot@28',
    'plain-slot@29',
    'plain-slot@30',
    'plain-slot@31',
    'plain-slot@32',
    'plain-slot@33',
    'plain-slot@34',
    'plain-slot@35',
  ].includes(pkg.narrativeOutput ?? '')
    ? (applicationHeadings[promise.kind] ?? design[2])
    : design[2];
  const scopePreparation =
    [
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(pkg.narrativeOutput ?? '') &&
    sourceStartsWithPreparation(
      promise.kind,
      pkg.centralSource ? [pkg.centralSource.block] : [],
      [
        'plain-slot@19',
        'plain-slot@20',
        'plain-slot@21',
        'plain-slot@22',
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(pkg.narrativeOutput ?? ''),
      [
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(pkg.narrativeOutput ?? ''),
    );
  const preparationHeading = scopePreparation
    ? 'Choose the situation you want to review'
    : design[0];
  out.outline = [preparationHeading, centralHeading, applicationHeading].map((heading) => ({
    heading,
    points: [],
    blockTypes: ['heading', 'paragraph'],
  }));
  pkg.articleSections = [
    {
      sectionIndex: 0,
      role: 'EXPLANATION',
      explanationGoal: scopePreparation
        ? [
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(pkg.narrativeOutput ?? '')
          ? 'Explain the personal occasion for using the full routine. Preserve its complete coverage and leave gathering, reading and verification to the displayed action; do not select a narrower subset or perform that action here.'
          : 'Explain the personal scope or occasion for using the routine. Leave gathering or reading records to its displayed action; do not perform that action here.'
        : 'Explain gathering the reader-owned inputs or records actually needed by the displayed source. Do not walk through its members or invent requirements.',
    },
    { sectionIndex: 1, role: 'CENTRAL', explanationGoal: design[1] },
    {
      sectionIndex: 2,
      role: 'APPLICATION',
      explanationGoal: [
        'plain-slot@4',
        'plain-slot@5',
        'plain-slot@6',
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
        'plain-slot@10',
        'plain-slot@11',
        'plain-slot@12',
        'plain-slot@13',
        'plain-slot@14',
        'plain-slot@15',
        'plain-slot@16',
        'plain-slot@17',
        'plain-slot@18',
        'plain-slot@19',
        'plain-slot@20',
        'plain-slot@21',
        'plain-slot@22',
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(out.contentPackage?.narrativeOutput ?? '')
        ? 'Explain a distinct optional annotation, preference or handoff of completed information, guided by the code-owned reader operation. Do not repeat locating/checking another record, invent a definition, assume an unresolved entry or change a source cell.'
        : 'Help the reader act on the specific information they found: keep an unresolved entry open, verify a detail against its record, or use their completed personal copy for the task. Choose a concrete action supported by this source. Avoid article-purpose framing and do not repeat preparation or recite the object.',
    },
  ];
  const after = packageContractIssues(out, promise);
  if (after.length) throw new ContentPlanError(after.join(' '));
  return out;
}
