import { calculationWritingView, hasDistinctCalculationInputs } from './calculation-writing-view';
import { decisionCriterionWritingView } from './decision-criterion-writing-view';
import { partReaderTask, readerParagraphTask } from './plain-reader-copy-prompt';
import { sourceStartsWithPreparation } from './utility-prose-task';
import {
  sourceUseContext,
  trackerContextOperation,
  worksheetContextOperation,
} from './narrative-use-context';
/** Versioned, code-owned document structure. The model can supply plain
 * paragraphs for named slots; it never supplies headings or source objects. */
import { z } from 'zod';
import { readContentPlan, type ContentPlan } from './content-plan';
import { assertPromiseFulfilled } from './reader-promise';
import { ContentPlanError, planHash } from './plan-contract';
import { blocksToPlainText, type Block } from './blocks';
import { MIN_ARTICLE_WORDS } from './article-length';
import { compileEvidenceSkeleton, EVIDENCE_REVIEW_CONTRACT } from './evidence-skeleton';
import {
  centralOpening,
  centralReadingIntroduction,
  decisionReadingProtocol,
} from './narrative-guidance';

export interface NarrativeSlot {
  id: string;
  /** Fresh short prose units are joined by code into their parent paragraph. */
  paragraphSlotId?: string;
  prosePart?: 'MAIN' | 'CONTEXT';
  sectionIndex: number | null;
  purpose: string;
  /** Planning intent guides the task but grants no factual authority. */
  planningTask?: string;
  neighboringObjectIds: string[];
  /** Exact retained action, never an inferred stage or rewritten source. */
  periodSource?: { objectId: string; entry: string };
  /** Reading semantics supplied by code, never a model-authored branch rule. */
  readerProtocol?: string;
  /** One retained entry for a distinct explanation task. Positional selection
   * is structural, never a utility rank or permission to omit other members. */
  sourceFocus?: { objectId: string; entry: string; use?: 'OPTIONAL_EXAMPLE' };
  sourceUseContext?: ReturnType<typeof sourceUseContext>;
  readerOperation?: string;
  readerPhase?: 'OPENING' | 'BEFORE_OBJECT' | 'AFTER_OBJECT' | 'EDITORIAL';
  minimumWords?: number;
  maximumWords?: number;
  /** Allocation target only; assembled publication length remains the gate. */
  targetWords?: number;
  minParagraphs: number;
  maxParagraphs: number;
  maxCharacters: number;
}
export const NARRATIVE_SOURCE_REVIEW_CONTRACT = {
  promptVersion: 'article-source-review@4',
  representationVersion: 'narrative-representation@3',
  requestThinkingBudget: 0,
  maxSlotAttempts: 3,
} as const;
export const SEMANTIC_SOURCE_REVIEW_CONTRACT = {
  ...NARRATIVE_SOURCE_REVIEW_CONTRACT,
  promptVersion: 'article-semantic-review@1',
  representationVersion: 'semantic-sentences@1',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_CONTRACT = {
  ...NARRATIVE_SOURCE_REVIEW_CONTRACT,
  promptVersion: 'article-source-review@5',
  representationVersion: 'narrative-representation@4',
  narrativeOutput: 'plain-slot@1',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_2_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_CONTRACT,
  narrativeOutput: 'plain-slot@2',
  writerPromptVersion: 'article-narrative-plain-slot@2',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_3_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_2_CONTRACT,
  narrativeOutput: 'plain-slot@3',
  writerPromptVersion: 'article-narrative-plain-slot@3',
  promptVersion: 'article-source-review@6',
  representationVersion: 'narrative-representation@5',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_4_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_3_CONTRACT,
  narrativeOutput: 'plain-slot@4',
  writerPromptVersion: 'article-narrative-plain-slot@4',
  promptVersion: 'article-source-review@7',
  representationVersion: 'narrative-representation@6',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_5_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_4_CONTRACT,
  narrativeOutput: 'plain-slot@5',
  writerPromptVersion: 'article-narrative-plain-slot@5',
  promptVersion: 'article-source-review@8',
  representationVersion: 'narrative-representation@7',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_6_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_5_CONTRACT,
  narrativeOutput: 'plain-slot@6',
  writerPromptVersion: 'article-narrative-plain-slot@6',
  promptVersion: 'article-source-review@9',
  representationVersion: 'narrative-representation@8',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_7_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_6_CONTRACT,
  narrativeOutput: 'plain-slot@7',
  writerPromptVersion: 'article-narrative-plain-slot@7',
  promptVersion: 'article-source-review@10',
  representationVersion: 'narrative-representation@9',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_8_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_7_CONTRACT,
  narrativeOutput: 'plain-slot@8',
  writerPromptVersion: 'article-narrative-plain-slot@8',
  promptVersion: 'article-source-review@11',
  representationVersion: 'narrative-representation@10',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_9_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_8_CONTRACT,
  narrativeOutput: 'plain-slot@9',
  writerPromptVersion: 'article-narrative-plain-slot@9',
  promptVersion: 'article-source-review@12',
  representationVersion: 'narrative-representation@11',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_9_CONTRACT,
  narrativeOutput: 'plain-slot@10',
  writerPromptVersion: 'article-narrative-plain-slot@10',
  promptVersion: 'article-source-review@13',
  representationVersion: 'narrative-representation@12',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_11_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT,
  narrativeOutput: 'plain-slot@11',
  writerPromptVersion: 'article-narrative-plain-slot@11',
  promptVersion: 'article-source-review@14',
  representationVersion: 'narrative-representation@13',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_12_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT,
  narrativeOutput: 'plain-slot@12',
  writerPromptVersion: 'article-narrative-plain-slot@12',
  promptVersion: 'article-source-review@14',
  representationVersion: 'narrative-representation@14',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_13_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT,
  narrativeOutput: 'plain-slot@13',
  requestThinkingBudget: 1024,
  writerPromptVersion: 'article-narrative-plain-slot@13',
  promptVersion: 'article-source-review@15',
  representationVersion: 'narrative-representation@15',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_14_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_13_CONTRACT,
  narrativeOutput: 'plain-slot@14',
  requestThinkingBudget: 0,
  writerPromptVersion: 'article-narrative-plain-slot@14',
  promptVersion: 'article-source-review@16',
  representationVersion: 'narrative-representation@16',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_15_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_14_CONTRACT,
  narrativeOutput: 'plain-slot@15',
  writerPromptVersion: 'article-narrative-plain-slot@15',
  promptVersion: 'article-source-review@17',
  representationVersion: 'narrative-representation@17',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_16_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_15_CONTRACT,
  narrativeOutput: 'plain-slot@16',
  writerPromptVersion: 'article-narrative-plain-slot@16',
  promptVersion: 'article-source-review@18',
  representationVersion: 'narrative-representation@18',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_17_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_16_CONTRACT,
  narrativeOutput: 'plain-slot@17',
  writerPromptVersion: 'article-narrative-plain-slot@17',
  promptVersion: 'article-source-review@19',
  representationVersion: 'narrative-representation@19',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_18_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_17_CONTRACT,
  narrativeOutput: 'plain-slot@18',
  writerPromptVersion: 'article-narrative-plain-slot@18',
  promptVersion: 'article-source-review@20',
  representationVersion: 'narrative-representation@20',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_19_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_18_CONTRACT,
  narrativeOutput: 'plain-slot@19',
  writerPromptVersion: 'article-narrative-plain-slot@19',
  promptVersion: 'article-source-review@21',
  representationVersion: 'narrative-representation@21',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_20_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_19_CONTRACT,
  narrativeOutput: 'plain-slot@20',
  writerPromptVersion: 'article-narrative-plain-slot@20',
  promptVersion: 'article-source-review@22',
  representationVersion: 'narrative-representation@22',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_21_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_20_CONTRACT,
  narrativeOutput: 'plain-slot@21',
  writerPromptVersion: 'article-narrative-plain-slot@21',
  promptVersion: 'article-source-review@23',
  representationVersion: 'narrative-representation@23',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_22_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_21_CONTRACT,
  narrativeOutput: 'plain-slot@22',
  writerPromptVersion: 'article-narrative-plain-slot@22',
  promptVersion: 'article-source-review@24',
  representationVersion: 'narrative-representation@24',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_23_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_22_CONTRACT,
  narrativeOutput: 'plain-slot@23',
  writerPromptVersion: 'article-narrative-plain-slot@23',
  promptVersion: 'article-source-review@25',
  representationVersion: 'narrative-representation@25',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_24_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_23_CONTRACT,
  narrativeOutput: 'plain-slot@24',
  writerPromptVersion: 'article-narrative-plain-slot@24',
  promptVersion: 'article-source-review@26',
  representationVersion: 'narrative-representation@26',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_25_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_24_CONTRACT,
  narrativeOutput: 'plain-slot@25',
  writerPromptVersion: 'article-narrative-plain-slot@25',
  promptVersion: 'article-source-review@27',
  representationVersion: 'narrative-representation@27',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_26_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_25_CONTRACT,
  narrativeOutput: 'plain-slot@26',
  writerPromptVersion: 'article-narrative-plain-slot@26',
  promptVersion: 'article-source-review@28',
  representationVersion: 'narrative-representation@28',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_27_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_26_CONTRACT,
  narrativeOutput: 'plain-slot@27',
  writerPromptVersion: 'article-narrative-plain-slot@27',
  promptVersion: 'article-source-review@29',
  representationVersion: 'narrative-representation@29',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_28_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_27_CONTRACT,
  narrativeOutput: 'plain-slot@28',
  writerPromptVersion: 'article-narrative-plain-slot@28',
  promptVersion: 'article-source-review@30',
  representationVersion: 'narrative-representation@30',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_29_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_28_CONTRACT,
  narrativeOutput: 'plain-slot@29',
  writerPromptVersion: 'article-narrative-plain-slot@29',
  promptVersion: 'article-source-review@31',
  representationVersion: 'narrative-representation@31',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_30_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_29_CONTRACT,
  narrativeOutput: 'plain-slot@30',
  writerPromptVersion: 'article-narrative-plain-slot@30',
  promptVersion: 'article-source-review@32',
  representationVersion: 'narrative-representation@32',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_31_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_30_CONTRACT,
  narrativeOutput: 'plain-slot@31',
  writerPromptVersion: 'article-narrative-plain-slot@31',
  promptVersion: 'article-source-review@33',
  representationVersion: 'narrative-representation@33',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_32_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_31_CONTRACT,
  narrativeOutput: 'plain-slot@32',
  writerPromptVersion: 'article-narrative-plain-slot@32',
  promptVersion: 'article-source-review@34',
  representationVersion: 'narrative-representation@34',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_33_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_32_CONTRACT,
  narrativeOutput: 'plain-slot@33',
  writerPromptVersion: 'article-narrative-plain-slot@33',
  promptVersion: 'article-source-review@35',
  representationVersion: 'narrative-representation@35',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_34_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_33_CONTRACT,
  narrativeOutput: 'plain-slot@34',
  writerPromptVersion: 'article-narrative-plain-slot@34',
  promptVersion: 'article-source-review@36',
  representationVersion: 'narrative-representation@36',
} as const;
export const PLAIN_SLOT_SOURCE_REVIEW_35_CONTRACT = {
  ...PLAIN_SLOT_SOURCE_REVIEW_34_CONTRACT,
  narrativeOutput: 'plain-slot@35',
  writerPromptVersion: 'article-narrative-plain-slot@35',
  promptVersion: 'article-source-review@37',
  representationVersion: 'narrative-representation@37',
} as const;
const APPLICATION_OPERATIONS: Record<string, string> = {
  COUNTED_LIST:
    'Prepare a handoff of one completed source record for the named task: add its context or a question the recipient needs, rather than searching for that record again.',
  CATEGORY_SET:
    'Annotate one expense you assigned to a source category with your own reason or context. Do not invent a category definition, decide that an entry belongs elsewhere, or repeat locating receipts.',
  CHECKLIST:
    'Record the context of one completed check, such as what you checked or who confirmed it, as a reader-owned note. Do not require another check or assume an unresolved result.',
  STEP_PROCESS:
    'Record the result of one completed action and the reader-owned context needed to use that result later. Do not perform the complete routine again.',
  SCHEDULE:
    'Prepare a handoff or contextual note on the completed period result. Do not assume a missing input or repeat the preparation search.',
  CHALLENGE:
    'Record the context of a completed action or a reader-chosen next question. Do not add an irreversible action or invent classification rules.',
  WORKSHEET:
    'Prepare a handoff of completed entries, adding reader-owned context for what one entry actually covers. If needed use a separate personal note; do not invent a form field.',
  TRACKER:
    'Add context to one recorded entry in a separate reader-owned note if the tracker lacks a notes field. Do not repeat gathering the record or invent a field.',
  COMPARISON:
    'Document which displayed dimension matters to your own preference and why. Do not select an option for the reader, require either record to exist, or invent a feature.',
  DECISION_RULE:
    'Record your confirmed input context and how you reached your own recorded choice. Do not restate mappings, assume a choice was reached, or predict which input will change.',
  CALCULATION:
    'Record the reader-owned input and result context beside a personal calculation, such as the chosen purpose or date. Do not rank which input is likely to change or repeat locating records.',
  REFERENCE:
    'Annotate how you used one term on a personal entry, preserving its exact definition and your own context. Do not reproduce the full reference or assume availability from an intention.',
};
export interface ArticleSkeleton {
  reviewContract?:
    | typeof EVIDENCE_REVIEW_CONTRACT
    | typeof SEMANTIC_SOURCE_REVIEW_CONTRACT
    | typeof NARRATIVE_SOURCE_REVIEW_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_2_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_3_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_4_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_5_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_6_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_7_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_8_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_9_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_11_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_12_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_13_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_14_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_15_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_16_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_17_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_18_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_19_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_20_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_21_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_22_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_23_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_24_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_25_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_26_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_27_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_28_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_29_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_30_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_31_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_32_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_33_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_34_CONTRACT
    | typeof PLAIN_SLOT_SOURCE_REVIEW_35_CONTRACT;
  version: 'article-skeleton@1' | 'article-skeleton@2' | 'article-skeleton@3';
  id: string;
  planId: string;
  planIdentity: string;
  title: string;
  slots: NarrativeSlot[];
  minimumWords?: number;
  /** Exact code-owned introduction regenerated from the sealed utility. */
  opening?: string;
  sections: {
    index: number;
    heading: string;
    slotId: string;
    proseSlotIds?: string[];
    readerIntroduction?: string;
    objects: ContentPlan['objects'];
  }[];
}
export type NarrativeContent = Record<string, string[]>;

/** Matching-only paragraph view uses the same code-owned grouping as final
 * assembly. Stored paid prose units remain byte-for-byte unchanged. */
export function paragraphNarrativeView(
  slots: readonly NarrativeSlot[],
  narrative: NarrativeContent,
): NarrativeContent {
  const grouped: NarrativeContent = {};
  for (const slot of slots) {
    const copy = narrative[slot.id];
    if (!copy) continue;
    const id = slot.paragraphSlotId ?? slot.id;
    if (slot.paragraphSlotId)
      grouped[id] = [(grouped[id]?.[0] ? grouped[id]![0] + ' ' : '') + copy.join(' ')];
    else grouped[id] = copy;
  }
  return grouped;
}

/** Match an explicit period identity; never fuzzy-match a title into a source. */
export function sectionPeriodSource(plan: ContentPlan, heading: string) {
  const modern = ['article-skeleton@2', 'article-skeleton@3'].includes(
    plan.briefSnapshot.contentPackage?.authoringVersion ?? '',
  );
  const period = (
    modern ? /\b(day|week|month|phase|step)\s+(\d+)\b/i : /^(day|week|month|phase|step)\s+(\d+)\b/i
  ).exec(heading.trim());
  if (!period || !['SCHEDULE', 'CHALLENGE'].includes(plan.readerPromise?.kind ?? '')) return;
  const matches = plan.objects.flatMap((object) => {
    const entries =
      object.block.type === 'list'
        ? object.block.items
        : object.block.type === 'table'
          ? object.block.rows.map((row) => row.join(' | '))
          : [];
    return entries
      .filter((entry) => {
        const label = /^(day|week|month|phase|step)\s+(\d+)\b/i.exec(entry.trim());
        return (
          label &&
          label[1]!.toLowerCase() === period[1]!.toLowerCase() &&
          Number(label[2]) === Number(period[2])
        );
      })
      .map((entry) => ({ objectId: object.id, entry }));
  });
  if (matches.length !== 1)
    throw new ContentPlanError('Period section must bind to exactly one retained source action.');
  return matches[0];
}

export function compileArticleSkeleton(plan: ContentPlan): ArticleSkeleton {
  readContentPlan(plan);
  assertPromiseFulfilled(plan);
  if (plan.briefSnapshot.contentPackage?.narrativeComposition === 'evidence-first@1')
    return compileEvidenceSkeleton(plan);
  if (
    plan.briefSnapshot.contentPackage?.narrativeComposition &&
    (plan.briefSnapshot.contentPackage.authoringVersion !== 'article-skeleton@3' ||
      plan.briefSnapshot.contentPackage.narrativeOutput !== 'plain-slot@35')
  )
    throw new ContentPlanError(
      'Coherent drafting requires the sealed source-bound paragraph contract.',
    );
  const introduction = centralReadingIntroduction(plan);
  const sections = plan.briefSnapshot.outline.map((section, index) => ({
    index,
    heading: section.heading,
    slotId: `section-${index}`,
    ...(index === 1 && introduction ? { readerIntroduction: introduction } : {}),
    // Canonical order and placement come from the sealed plan. An object
    // with several provenance sections appears once in its first section.
    objects: structuredClone(plan.objects.filter((o) => o.sourceSections[0] === index)),
  }));
  if (sections.flatMap((s) => s.objects).length !== plan.objects.length)
    throw new ContentPlanError('Skeleton cannot place every sealed object in its own section.');
  const modern = ['article-skeleton@2', 'article-skeleton@3'].includes(
    plan.briefSnapshot.contentPackage?.authoringVersion ?? '',
  );
  const slots: NarrativeSlot[] = [
    {
      id: 'opening',
      sectionIndex: null,
      purpose:
        [
          'plain-slot@3',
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
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
        plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
          ? 'Situate the reader’s editorial reflection or choice, without gathering records, imposing a utility or previewing every section.'
          : plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3' &&
              plan.readerPromise?.kind !== 'ARTIFACT_OPTIONAL'
            ? ['reader-promise@6', 'reader-promise@7'].includes(plan.readerPromise?.version ?? '')
              ? 'Start with the reader’s concrete task or choice and a source-supported situation in which they would use the displayed object, without walking through members or listing records to gather. Address the reader directly; do not explain what this article or utility answers. Later sections own preparation and application. Do not anticipate those paragraphs or invent benefits.'
              : 'Orient the reader to the actual question answered by the displayed utility. Identify its practical use briefly, without walking through members or listing records to gather. The preparation section owns gathering records; later sections own interpretation and application. Do not anticipate those paragraphs or invent benefits.'
            : 'Answer the reader task briefly and identify the records or choices to bring.',
      neighboringObjectIds: [],
      minParagraphs: 1,
      maxParagraphs: 1,
      maxCharacters: 600,
    },
    ...sections
      .filter(
        (s) =>
          !s.readerIntroduction ||
          [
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
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? ''),
      )
      .map((s): NarrativeSlot => {
        const periodSource = sectionPeriodSource(plan, s.heading);
        const explanation =
          plan.briefSnapshot.contentPackage?.articleSections.find((r) => r.sectionIndex === s.index)
            ?.explanationGoal ?? s.heading;
        const sourceFocus = (() => {
          if (
            ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
              plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
            ) &&
            s.index === 0 &&
            sourceStartsWithPreparation(
              plan.readerPromise?.kind ?? '',
              plan.objects.map((o) => o.block),
              true,
              true,
            )
          )
            return;
          if (
            ![
              'plain-slot@3',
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ||
            !(
              [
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
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? [0, 1, 2]
                : [0, 2]
            ).includes(s.index)
          )
            return;
          if (
            [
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            plan.readerPromise?.kind === 'REFERENCE' &&
            !(
              [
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
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
              (s.index === 2 ||
                (s.index === 1 &&
                  [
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
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')))
            )
          )
            return;
          if (
            [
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            plan.readerPromise?.kind === 'DECISION_RULE'
          )
            return decisionCriterionWritingView(plan, s.index).sourceFocus;
          if (
            [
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            plan.readerPromise?.kind === 'CALCULATION' &&
            hasDistinctCalculationInputs(plan)
          )
            return calculationWritingView(plan, s.index).sourceFocus;
          const object = plan.objects[0];
          if (
            [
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            s.index === 2 &&
            plan.readerPromise?.kind === 'WORKSHEET'
          )
            return;
          if (!object) return;
          const b = object.block;
          const entries =
            b.type === 'list'
              ? b.items
              : b.type === 'table'
                ? plan.readerPromise?.kind === 'TRACKER'
                  ? b.columns.slice(1)
                  : plan.readerPromise?.kind === 'DECISION_RULE'
                    ? []
                    : b.rows.map((r) => r.filter(Boolean).join(' — '))
                : [];
          // A money form needs preparation of its actual cost/amount input,
          // rather than quota prose about locating a name-only first field.
          // This is a deterministic literal role, not a model importance rank.
          const moneyLabel =
            [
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            s.index === 0 &&
            ['WORKSHEET', 'TRACKER'].includes(plan.readerPromise?.kind ?? '')
              ? (() => {
                  const context = sourceUseContext(plan);
                  return 'fieldRoles' in context
                    ? context.fieldRoles.find((f) => f.role === 'MONEY_ENTRY')?.label
                    : undefined;
                })()
              : undefined;
          const moneyEntry =
            moneyLabel && b.type === 'table'
              ? plan.readerPromise?.kind === 'TRACKER'
                ? moneyLabel
                : b.rows
                    .find((row) => row[0] === moneyLabel)
                    ?.filter(Boolean)
                    .join(' — ')
              : undefined;
          const trackerExplanation =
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
            plan.readerPromise?.kind === 'TRACKER' &&
            s.index === 1 &&
            b.type === 'table'
              ? b.columns
                  .slice(1)
                  .find(
                    (label) =>
                      !/\b(?:cost|price|amount|balance|total)\b|^(?:notes?|context|comments?|memo)$/i.test(
                        label.trim(),
                      ),
                  )
              : undefined;
          const entry =
            trackerExplanation ||
            moneyEntry ||
            (s.index === 0
              ? entries[0]
              : (s.index === 1 ||
                    (s.index === 2 &&
                      [
                        'plain-slot@30',
                        'plain-slot@31',
                        'plain-slot@32',
                        'plain-slot@33',
                        'plain-slot@34',
                        'plain-slot@35',
                      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                      ['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? ''))) &&
                  [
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
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? entries[Math.floor((entries.length - 1) / 2)]
                : entries.at(-1));
          return entry ? { objectId: object.id, entry } : undefined;
        })();
        return {
          id: s.slotId,
          sectionIndex: s.index,
          purpose: periodSource
            ? 'Explain applying only this section’s exact retained period action. Preserve its stage and constraints; do not borrow another period’s task. The canonical schedule already displays the complete sequence.'
            : s.objects.length
              ? 'Introduce how to use the complete source displayed after your first paragraph. Explain preparation, interpretation, application or a source-supported limitation. Do not enumerate, paraphrase or walk through its complete members or arithmetic.'
              : [
                    'plain-slot@3',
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
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                  plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
                ? 'Serve this exact editorial heading with a distinct reader-controlled task; its planning goal grants no factual authority and no supplied utility. Do not repeat neighboring paragraphs.'
                : plan.briefSnapshot.contentPackage?.narrativeOutput
                  ? s.index === 0
                    ? 'Prepare one concrete source input through an optional reader-owned record; explain where to locate it and what detail to inspect. Do not enumerate the complete object or perform the routine.'
                    : 'After using the object, explain one distinct practical follow-up on the reader’s result. Preserve their completed information and address a concrete detail without repeating preparation or reading instructions.'
                  : modern
                    ? 'Serve this heading with a distinct reader-controlled preparation, interpretation or application task supported by the displayed source. An explanation goal or heading is not factual evidence: do not justify an unverified premise or add branch, eligibility, causal or legal rules.'
                    : `Serve the section heading. This planning note is subordinate to that heading and the canonical source: ${explanation}`,
          ...(plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3'
            ? { planningTask: explanation }
            : {}),
          ...(periodSource ? { periodSource } : {}),
          ...(sourceFocus
            ? {
                sourceFocus:
                  [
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
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                  ['REFERENCE', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '')
                    ? { ...sourceFocus, use: 'OPTIONAL_EXAMPLE' as const }
                    : sourceFocus,
              }
            : {}),
          ...([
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
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
          s.index === 2 &&
          APPLICATION_OPERATIONS[plan.readerPromise?.kind ?? '']
            ? {
                readerOperation:
                  [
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
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                  plan.readerPromise?.kind === 'WORKSHEET'
                    ? worksheetContextOperation(plan)
                    : [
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
                        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                        plan.readerPromise?.kind === 'REFERENCE'
                      ? 'Apply only this exact local definition to a concrete completed personal entry or question. Explain the relevant situation using conditional personal facts; do not invent a different definition or simply prescribe copying and annotating a term.'
                      : [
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
                          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
                          plan.readerPromise?.kind === 'TRACKER'
                        ? trackerContextOperation(plan)
                        : APPLICATION_OPERATIONS[plan.readerPromise!.kind],
              }
            : {}),
          ...(plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3' &&
          plan.readerPromise?.kind === 'DECISION_RULE' &&
          s.objects.some((o) => o.block.type === 'table')
            ? {
                readerProtocol: decisionReadingProtocol(plan),
              }
            : {}),
          neighboringObjectIds: s.objects.map((o) => o.id),
          minParagraphs: 1,
          maxParagraphs: modern ? 2 : 3,
          maxCharacters: modern ? 1100 : 1800,
        };
      }),
  ];
  if (
    [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
    sections.length === 3
  ) {
    const codeBlocks: Block[] = sections.flatMap((s) => [
      { type: 'heading', level: 2, text: s.heading } as Block,
      ...(s.readerIntroduction ? [{ type: 'paragraph', text: s.readerIntroduction } as Block] : []),
      ...s.objects.map((o) => o.block),
      ...(slots.find((slot) => slot.id === s.slotId)?.readerProtocol
        ? [
            {
              type: 'paragraph',
              text: slots.find((slot) => slot.id === s.slotId)!.readerProtocol!,
            } as Block,
          ]
        : []),
    ]);
    const codeWords = blocksToPlainText(codeBlocks).split(/\s+/).filter(Boolean).length;
    const generatedSections = slots.filter((s) => s.sectionIndex != null);
    const allocationOnly = [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    if (allocationOnly) slots[0]!.targetWords = 50;
    else {
      slots[0]!.minimumWords = 45;
      slots[0]!.maximumWords = 65;
    }
    const perSection = Math.max(
      85,
      Math.ceil((MIN_ARTICLE_WORDS + 20 - codeWords - 45) / generatedSections.length),
    );
    for (const slot of generatedSections) {
      if (allocationOnly) {
        slot.targetWords = perSection + 10;
        if (plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@12')
          slot.minimumWords = perSection;
      } else {
        slot.minimumWords = perSection;
        slot.maximumWords = perSection + 25;
      }
    }
  }
  if (
    [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  ) {
    slots[0]!.targetWords = 50;
    slots[0]!.sourceUseContext = sourceUseContext(plan);
    for (const slot of slots.filter((s) => s.sectionIndex != null)) slot.targetWords ??= 90;
  }
  if (
    [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  ) {
    for (const slot of slots) {
      slot.readerPhase =
        slot.sectionIndex == null
          ? 'OPENING'
          : plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
            ? 'EDITORIAL'
            : slot.sectionIndex === 0
              ? 'BEFORE_OBJECT'
              : 'AFTER_OBJECT';
      slot.sourceUseContext = sourceUseContext(plan);
    }
  }
  if (
    [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
    ![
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  ) {
    const generated = slots.filter((slot) => slot.sectionIndex != null);
    const codeBlocks: Block[] = plan.objects.map((o) => o.block);
    for (const section of sections) {
      codeBlocks.push({ type: 'heading', level: 2, text: section.heading });
      if (section.readerIntroduction)
        codeBlocks.push({ type: 'paragraph', text: section.readerIntroduction });
    }
    const codeWords = blocksToPlainText(codeBlocks).split(/\s+/).filter(Boolean).length;
    const openingWords = [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
      ? 20
      : 30;
    const perParagraph = Math.max(
      85,
      Math.ceil((MIN_ARTICLE_WORDS + 25 - codeWords - openingWords) / generated.length),
    );
    const shortSlots = slots.flatMap((slot) => {
      if (slot.sectionIndex == null)
        return [
          {
            ...slot,
            ...([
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
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
              ? {}
              : { minimumWords: openingWords }),
            targetWords: openingWords === 20 ? 40 : 55,
          },
        ];
      const contextWords = Math.max(30, Math.ceil(perParagraph * 0.38));
      const mainWords = perParagraph - contextWords;
      const parts = (
        [
          ['MAIN', mainWords],
          ['CONTEXT', contextWords],
        ] as const
      ).map(([prosePart, minimumWords]) => ({
        ...slot,
        id: slot.id + '.' + prosePart.toLowerCase(),
        paragraphSlotId: slot.id,
        prosePart,
        ...([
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
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? { readerOperation: partReaderTask(plan, slot.sectionIndex, prosePart) }
          : {}),
        ...([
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
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? {}
          : { minimumWords }),
        targetWords: Math.ceil(minimumWords * 1.3),
        maxCharacters: [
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
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? Math.min(1100, Math.max(650, minimumWords * 13))
          : Math.max(450, minimumWords * 9),
      }));
      const section = sections.find(
        (section) => section.index === slot.sectionIndex,
      )! as ArticleSkeleton['sections'][number];
      section.proseSlotIds = parts.map((part) => part.id);
      return parts;
    });
    slots.splice(0, slots.length, ...shortSlots);
  }
  const opening = centralOpening(plan);
  if (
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  ) {
    const generated = slots.filter((slot) => slot.sectionIndex != null);
    const codeBlocks: Block[] = plan.objects.map((o) => o.block);
    if (opening) codeBlocks.push({ type: 'paragraph', text: opening });
    for (const section of sections) {
      codeBlocks.push({ type: 'heading', level: 2, text: section.heading });
      if (section.readerIntroduction)
        codeBlocks.push({ type: 'paragraph', text: section.readerIntroduction });
    }
    const codeWords = blocksToPlainText(codeBlocks).split(/\s+/).filter(Boolean).length;
    const allocation = Math.max(
      90,
      Math.ceil((MIN_ARTICLE_WORDS + 45 - codeWords - (opening ? 0 : 35)) / generated.length),
    );
    for (const slot of slots) {
      slot.readerOperation = readerParagraphTask(plan, slot.sectionIndex);
      slot.minParagraphs = slot.maxParagraphs = 1;
      slot.maxCharacters = slot.sectionIndex == null ? 500 : 1600;
      slot.targetWords = slot.sectionIndex == null ? 40 : allocation;
    }
  }
  if (opening)
    slots.splice(
      slots.findIndex((slot) => slot.id === 'opening'),
      1,
    );
  const core = {
    ...(opening ? { opening } : {}),
    version: plan.briefSnapshot.contentPackage?.authoringVersion ?? 'article-skeleton@1',
    ...(plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3'
      ? {
          reviewContract:
            plan.briefSnapshot.contentPackage?.narrativeComposition === 'semantic-claims@1'
              ? SEMANTIC_SOURCE_REVIEW_CONTRACT
              : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@35'
                ? PLAIN_SLOT_SOURCE_REVIEW_35_CONTRACT
                : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@34'
                  ? PLAIN_SLOT_SOURCE_REVIEW_34_CONTRACT
                  : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@33'
                    ? PLAIN_SLOT_SOURCE_REVIEW_33_CONTRACT
                    : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@32'
                      ? PLAIN_SLOT_SOURCE_REVIEW_32_CONTRACT
                      : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@31'
                        ? PLAIN_SLOT_SOURCE_REVIEW_31_CONTRACT
                        : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@30'
                          ? PLAIN_SLOT_SOURCE_REVIEW_30_CONTRACT
                          : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@29'
                            ? PLAIN_SLOT_SOURCE_REVIEW_29_CONTRACT
                            : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@28'
                              ? PLAIN_SLOT_SOURCE_REVIEW_28_CONTRACT
                              : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                  'plain-slot@27'
                                ? PLAIN_SLOT_SOURCE_REVIEW_27_CONTRACT
                                : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                    'plain-slot@26'
                                  ? PLAIN_SLOT_SOURCE_REVIEW_26_CONTRACT
                                  : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                      'plain-slot@25'
                                    ? PLAIN_SLOT_SOURCE_REVIEW_25_CONTRACT
                                    : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                        'plain-slot@24'
                                      ? PLAIN_SLOT_SOURCE_REVIEW_24_CONTRACT
                                      : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                          'plain-slot@23'
                                        ? PLAIN_SLOT_SOURCE_REVIEW_23_CONTRACT
                                        : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                            'plain-slot@22'
                                          ? PLAIN_SLOT_SOURCE_REVIEW_22_CONTRACT
                                          : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                              'plain-slot@21'
                                            ? PLAIN_SLOT_SOURCE_REVIEW_21_CONTRACT
                                            : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                                'plain-slot@20'
                                              ? PLAIN_SLOT_SOURCE_REVIEW_20_CONTRACT
                                              : plan.briefSnapshot.contentPackage
                                                    ?.narrativeOutput === 'plain-slot@19'
                                                ? PLAIN_SLOT_SOURCE_REVIEW_19_CONTRACT
                                                : plan.briefSnapshot.contentPackage
                                                      ?.narrativeOutput === 'plain-slot@18'
                                                  ? PLAIN_SLOT_SOURCE_REVIEW_18_CONTRACT
                                                  : plan.briefSnapshot.contentPackage
                                                        ?.narrativeOutput === 'plain-slot@17'
                                                    ? PLAIN_SLOT_SOURCE_REVIEW_17_CONTRACT
                                                    : plan.briefSnapshot.contentPackage
                                                          ?.narrativeOutput === 'plain-slot@16'
                                                      ? PLAIN_SLOT_SOURCE_REVIEW_16_CONTRACT
                                                      : plan.briefSnapshot.contentPackage
                                                            ?.narrativeOutput === 'plain-slot@15'
                                                        ? PLAIN_SLOT_SOURCE_REVIEW_15_CONTRACT
                                                        : plan.briefSnapshot.contentPackage
                                                              ?.narrativeOutput === 'plain-slot@14'
                                                          ? PLAIN_SLOT_SOURCE_REVIEW_14_CONTRACT
                                                          : plan.briefSnapshot.contentPackage
                                                                ?.narrativeOutput ===
                                                              'plain-slot@13'
                                                            ? PLAIN_SLOT_SOURCE_REVIEW_13_CONTRACT
                                                            : plan.briefSnapshot.contentPackage
                                                                  ?.narrativeOutput ===
                                                                'plain-slot@12'
                                                              ? PLAIN_SLOT_SOURCE_REVIEW_12_CONTRACT
                                                              : plan.briefSnapshot.contentPackage
                                                                    ?.narrativeOutput ===
                                                                  'plain-slot@11'
                                                                ? PLAIN_SLOT_SOURCE_REVIEW_11_CONTRACT
                                                                : plan.briefSnapshot.contentPackage
                                                                      ?.narrativeOutput ===
                                                                    'plain-slot@10'
                                                                  ? PLAIN_SLOT_SOURCE_REVIEW_10_CONTRACT
                                                                  : plan.briefSnapshot
                                                                        .contentPackage
                                                                        ?.narrativeOutput ===
                                                                      'plain-slot@9'
                                                                    ? PLAIN_SLOT_SOURCE_REVIEW_9_CONTRACT
                                                                    : plan.briefSnapshot
                                                                          .contentPackage
                                                                          ?.narrativeOutput ===
                                                                        'plain-slot@8'
                                                                      ? PLAIN_SLOT_SOURCE_REVIEW_8_CONTRACT
                                                                      : [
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
                                                                          ].includes(
                                                                            plan.briefSnapshot
                                                                              .contentPackage
                                                                              ?.narrativeOutput ??
                                                                              '',
                                                                          )
                                                                        ? PLAIN_SLOT_SOURCE_REVIEW_7_CONTRACT
                                                                        : [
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
                                                                            ].includes(
                                                                              plan.briefSnapshot
                                                                                .contentPackage
                                                                                ?.narrativeOutput ??
                                                                                '',
                                                                            )
                                                                          ? PLAIN_SLOT_SOURCE_REVIEW_6_CONTRACT
                                                                          : plan.briefSnapshot
                                                                                .contentPackage
                                                                                ?.narrativeOutput ===
                                                                              'plain-slot@5'
                                                                            ? PLAIN_SLOT_SOURCE_REVIEW_5_CONTRACT
                                                                            : plan.briefSnapshot
                                                                                  .contentPackage
                                                                                  ?.narrativeOutput ===
                                                                                'plain-slot@4'
                                                                              ? PLAIN_SLOT_SOURCE_REVIEW_4_CONTRACT
                                                                              : plan.briefSnapshot
                                                                                    .contentPackage
                                                                                    ?.narrativeOutput ===
                                                                                  'plain-slot@3'
                                                                                ? PLAIN_SLOT_SOURCE_REVIEW_3_CONTRACT
                                                                                : plan.briefSnapshot
                                                                                      .contentPackage
                                                                                      ?.narrativeOutput ===
                                                                                    'plain-slot@2'
                                                                                  ? PLAIN_SLOT_SOURCE_REVIEW_2_CONTRACT
                                                                                  : plan
                                                                                        .briefSnapshot
                                                                                        .contentPackage
                                                                                        ?.narrativeOutput ===
                                                                                      'plain-slot@1'
                                                                                    ? PLAIN_SLOT_SOURCE_REVIEW_CONTRACT
                                                                                    : NARRATIVE_SOURCE_REVIEW_CONTRACT,
        }
      : {}),
    ...(['reader-promise@6', 'reader-promise@7'].includes(plan.readerPromise?.version ?? '') &&
    plan.briefSnapshot.contentPackage?.authoringVersion === 'article-skeleton@3' &&
    (plan.briefSnapshot.outline.length === 3 ||
      [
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
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? ''))
      ? { minimumWords: MIN_ARTICLE_WORDS }
      : {}),
    planId: plan.id,
    planIdentity: planHash(plan),
    title: plan.topicTitle,
    slots,
    sections,
  };
  return { ...core, id: planHash(core) };
}

/** A small provider schema with no block discriminators or document keys. */
export function narrativeBatchSchema(requested: readonly NarrativeSlot[]) {
  if (!requested.length) throw new ContentPlanError('An empty narrative request is invalid.');
  const ids = requested.map((s) => s.id) as [string, ...string[]];
  return z
    .object({
      slots: z
        .array(
          z
            .object({
              id: z.enum(ids),
              paragraphs: z.array(z.string().min(40).max(1800)).min(1).max(3),
            })
            .strict(),
        )
        .min(1)
        .max(requested.length),
    })
    .strict();
}

export function slotTextIssues(slot: NarrativeSlot, paragraphs: readonly string[]): string[] {
  const issues: string[] = [];
  if (
    slot.minimumWords != null &&
    paragraphs.join(' ').split(/\s+/).filter(Boolean).length < slot.minimumWords
  )
    issues.push(
      `Slot needs at least ${slot.minimumWords} useful words within its character budget; explain one concrete detail without recapping or inventing claims.`,
    );
  if (
    slot.maximumWords != null &&
    paragraphs.join(' ').split(/\s+/).filter(Boolean).length > slot.maximumWords
  )
    issues.push(
      `Slot accepts at most ${slot.maximumWords} words; rewrite only this paragraph within its exact length and purpose.`,
    );
  if (paragraphs.length < slot.minParagraphs || paragraphs.length > slot.maxParagraphs)
    issues.push('Slot paragraph count is outside its bounded contract.');
  if (paragraphs.reduce((n, p) => n + p.length, 0) > slot.maxCharacters)
    issues.push('Slot exceeds its complete-copy character budget.');
  if (paragraphs.some((p) => /\d/.test(p)))
    issues.push(
      'Narrative slots reserve numerical facts and structural counts to code-owned source objects and headings. Explain qualitatively.',
    );
  if (
    paragraphs.some(
      (p) =>
        p.trim().length < 40 ||
        /[\r\n]|<\/?[a-z][^>]*>|\[[^\]]*\]\([^)]*\)|^(?:#{1,6}|[-*+] |\d+[.)] )/i.test(p),
    )
  )
    issues.push('Slots accept plain narrative paragraphs, not document markup or internal links.');
  return issues;
}

export function assembleArticleSkeleton(
  skeleton: ArticleSkeleton,
  plan: ContentPlan,
  narrative: NarrativeContent,
): Block[] {
  if (planHash(skeleton) !== planHash(compileArticleSkeleton(plan)))
    throw new ContentPlanError('Skeleton changed, belongs to another plan, or is stale.');
  const expected = new Set(skeleton.slots.map((s) => s.id));
  if (
    Object.keys(narrative).length !== expected.size ||
    Object.keys(narrative).some((id) => !expected.has(id))
  )
    throw new ContentPlanError('Narrative must fulfill exactly the code-owned slot set.');
  for (const slot of skeleton.slots) {
    const paragraphs = narrative[slot.id];
    if (!paragraphs || slotTextIssues(slot, paragraphs).length)
      throw new ContentPlanError(`Invalid narrative slot ${slot.id}.`);
  }
  const paragraph = (text: string): Block => ({ type: 'paragraph', text });
  const result: Block[] = skeleton.opening
    ? [paragraph(skeleton.opening)]
    : narrative.opening!.map(paragraph);
  for (const section of skeleton.sections) {
    if (
      [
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
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
      section.readerIntroduction
    ) {
      result.push(
        { type: 'heading', level: 2, text: section.heading },
        paragraph(section.readerIntroduction),
        ...section.objects.map((o): Block => ({
          ...structuredClone(o.block),
          sourceObjectId: o.id,
        })),
        ...narrative[section.slotId]!.map(paragraph),
      );
      continue;
    }
    const prose = section.readerIntroduction
      ? [section.readerIntroduction]
      : section.proseSlotIds
        ? [section.proseSlotIds.flatMap((id) => narrative[id]!).join(' ')]
        : narrative[section.slotId]!;
    result.push({ type: 'heading', level: 2, text: section.heading }, paragraph(prose[0]!));
    const protocol = skeleton.slots.find(
      (s) => s.id === section.slotId || s.paragraphSlotId === section.slotId,
    )?.readerProtocol;
    if (protocol) result.push(paragraph(protocol));
    result.push(
      ...section.objects.map((o): Block => ({ ...structuredClone(o.block), sourceObjectId: o.id })),
      ...prose.slice(1).map(paragraph),
    );
  }
  return result;
}
