import { narrativePresentationContract } from '../../../content-engine/src/narrative-presentation-contract';
import { verifyArticleCalculation } from '../../../content-engine/src/qa';
import { assessPlanPromise } from '../../../content-engine/src/reader-promise';
import { artifactStandaloneIssues } from './standalone';
import {
  articlePlanIssues,
  readContentPlan,
  planHash,
} from '../../../content-engine/src/content-plan';
import {
  canonicalSourceOperations,
  sourceOperationCheck,
  validateSourceOperation,
  type SourceOperation,
} from '../../../content-engine/src/source-operations';
/** Article-bound useful objects; presentation and promotional copy are not identity. */
import { equivalentLiveArtifact } from './equivalence';
import { extractExpandedArtifacts } from './expansion';
import { createHash } from 'node:crypto';
import { buildFactSheet, type CreativeFactSheet } from '../facts';
export const ARTIFACT_VERSION = 'article-artifact@1' as const;
export interface ArtifactArticle {
  id: string;
  title: string;
  content: { blocks: readonly Record<string, unknown>[]; contentPlan?: unknown };
}
export const artifactHash = (x: unknown) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
/** JSONB preserves values and array order, but does not preserve object key order.
 * Keep versioned identity hashes unchanged; compare persisted content canonically.
 */
/** First words that mark a list item as an action the viewer performs.
 * Compared as whole words so prefixes like "settle" never pass as "set". */
const ACTION_VERBS = new Set([
  'mark',
  'group',
  'list',
  'open',
  'set',
  'assign',
  'pay',
  'schedule',
  'move',
  'transfer',
  'log',
  'review',
  'write',
  'subtract',
  'repeat',
  'track',
  'choose',
  'check',
  'keep',
  'compare',
  'add',
  'remove',
  'avoid',
  'consider',
  'start',
  'adjust',
  'record',
  'confirm',
  'calculate',
  'prioritize',
  'build',
  'decide',
  'put',
  'save',
  'cover',
  'divide',
  'split',
  'share',
  'distribute',
  'use',
  'create',
  'make',
  'draw',
  'label',
  'name',
  'identify',
  'estimate',
  'plan',
  'fund',
  'fill',
  'complete',
  'update',
  'automate',
  'separate',
  'allocate',
  'budget',
  'monitor',
  'reduce',
  'cut',
  'increase',
  'boost',
  'switch',
  'replace',
  'swap',
  'refine',
  'improve',
  'simplify',
  'streamline',
  'batch',
  'negotiate',
  'cancel',
  'pause',
  'downgrade',
  'refinance',
  'consolidate',
  'sell',
  'return',
  'donate',
  'repair',
  'maintain',
  'prepare',
  'practice',
  'implement',
  'apply',
  'adopt',
  'establish',
  'develop',
  'begin',
  'launch',
  'initiate',
  'commit',
  'dedicate',
  'reserve',
  'earmark',
  'protect',
  'insure',
  'guard',
  'shield',
  'buffer',
  'cushion',
  'anticipate',
  'forecast',
  'project',
  'invest',
  'contribute',
  'deposit',
  'accumulate',
  'grow',
  'compound',
  'multiply',
  'earn',
  'generate',
  'produce',
  'yield',
  'harvest',
  'reap',
  'collect',
  'gather',
  'amass',
  'stockpile',
  'store',
  'stash',
  'tuck',
]);
const actionLed = (item: string) => {
  const trimmed = item.trim();
  // "Group A:", "Step 2:", "Week 3:" are named labels, not imperative verbs.
  if (/^\S+\s+[A-Z0-9][.:]?\s*:/.test(trimmed)) return false;
  const first =
    trimmed
      .split(/\s+/)[0]
      ?.toLowerCase()
      .replace(/[^a-z]/g, '') ?? '';
  return ACTION_VERBS.has(first);
};
/** "Choose repair when the item is …" — an ordered list is a CONDITION set for
 * one outcome when EVERY item follows this shape with the same outcome. Such
 * lists are decision evidence, never sequential steps. */
const CONDITION_OUTCOME_ITEM =
  /^(?:choose|pick|select|go with|opt for|keep|try)\s+([a-z][a-z\s'-]{1,22}?)\s+when\s+(.{8,180})$/i;
export function conditionOutcomeList(items: readonly unknown[]): {
  outcome: string;
  outcomeLabel: string;
  conditions: string[];
} | null {
  const parsed = items
    .map((x) => String(x ?? '').trim())
    .map((s) => s.match(CONDITION_OUTCOME_ITEM))
    .filter((m): m is RegExpMatchArray => m !== null);
  if (parsed.length < 2 || parsed.length !== items.length) return null;
  const outcome = parsed[0]![1]!.trim().toLowerCase();
  if (!parsed.every((m) => m[1]!.trim().toLowerCase() === outcome)) return null;
  const label = outcome.charAt(0).toUpperCase() + outcome.slice(1);
  return {
    outcome,
    outcomeLabel: label,
    conditions: parsed.map((m) => {
      const c = m[2]!.trim().replace(/\s+/g, ' ');
      return c.charAt(0).toUpperCase() + c.slice(1);
    }),
  };
}
/** Presentation copy that could carry a numeric claim. Only such artifacts
 * require a checked fact sheet; digit-free text cannot misstate an amount. */
export const artifactClaimsNumbers = (artifact: VisualArtifact): boolean => {
  const p = artifact.payload;
  const copy = [
    ...(p.items ?? []).flatMap((i) => [i.label, i.detail]),
    ...(p.checklist?.items ?? []).flatMap((i) => [i.label, i.detail]),
    ...(p.process?.steps ?? []).flatMap((i) => [i.label, i.detail]),
    ...(p.worksheet?.fields ?? []).flatMap((i) => [i.label, i.hint]),
    ...(p.schedule?.entries ?? []).flatMap((e) => [e.trigger, e.action]),
    // Tracker periods are structural day/week indices, not financial claims.
    ...(p.tracker?.entries ?? []).flatMap((e) => [e.label, e.blankLabel]),
    ...(p.decision
      ? [
          p.decision.question,
          ...p.decision.conditions,
          p.decision.yes,
          p.decision.no,
          ...(p.decision.noConditions ?? []),
        ]
      : []),
    ...(p.challenge
      ? [
          String(p.challenge.days),
          String(p.challenge.dailyDollars),
          String(p.challenge.totalDollars),
        ]
      : []),
    ...(p.columns ?? []),
    ...(p.rows ?? []).flat(),
  ].join(' ');
  return /\d|\{fact:/.test(copy);
};
const artifactContentJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
export interface VisualArtifact {
  version: typeof ARTIFACT_VERSION | 'article-artifact@2';
  id: string;
  kind:
    | 'CALCULATION'
    | 'COMPARISON'
    | 'CHECKLIST'
    | 'TRACKER'
    | 'SCHEDULE'
    | 'PROCESS'
    | 'WORKSHEET'
    | 'ACTION_CHECKLIST'
    | 'DECISION';
  purpose: string;
  articleIdentity: string;
  sources: { blockIndex: number; hash: string }[];
  /** Identity of useful operation, not goal amount, headline or presentation. */
  distinctnessKey: string;
  payload: {
    /** Re-extraction certifies this marker only for future source packages. */
    sourceDesign?: 'PACKAGE';
    sourceDesignVersion?: 'package-design@3' | 'package-design@4';
    articleWriting?: 'WHOLE_ARTICLE';
    decisionInstructions?: string;
    actionOrder?: 'UNORDERED' | 'ORDERED';
    utilityRole?: 'QUESTION_FILTER' | 'CATEGORY_SET';
    checkedCalculation?: {
      kind: 'savings-goal' | 'percent';
      inputs: Record<string, number>;
      expect: Record<string, number>;
    };
    calculationLabels?: { value: string; total: string; percent: string };
    reference?: { entries: { term: string; meaning: string }[] };
    record?: { columns: string[]; rows: string[][] };
    branches?: { condition: string; outcome: string }[];
    tracker?: {
      periodLabel: string;
      entries: { period: string; label: string; blankLabel: string }[];
    };
    schedule?: { entries: { trigger: string; action: string; sourceText: string }[] };
    process?: { steps: { label: string; detail: string }[] };
    worksheet?: { fields: { label: string; hint: string }[] };
    checklist?: { items: { label: string; detail: string }[] };
    decision?: {
      question: string;
      conditions: string[];
      yes: string;
      no: string;
      /** Verbatim conditions for the "no" side when the source states them
       * explicitly (paired Choose-X-when lists). Never invented. */
      noConditions?: string[];
    };
    facts?: CreativeFactSheet;
    challenge?: { days: number; dailyDollars: number; totalDollars: number };
    expenseLabel?: string;
    sourceOperation?: SourceOperation;
    sourceOperationError?: string;
    planSource?: {
      planId: string;
      objectIds: string[];
      articleId: string;
      revisionIdentity: string;
    };
    columns?: string[];
    alternativeNames?: string[];
    rows?: string[][];
    items?: { label: string; detail: string }[];
  };
  continuation: {
    kind: 'CALCULATOR' | 'INSTRUCTIONS' | 'EXPLANATION';
    blockIndices: number[];
    label: string;
  };
}
export function extractVisualArtifacts(
  article: ArtifactArticle,
  options: {
    sourceOperations?: boolean;
    fromPlanObjects?: boolean;
    designedPackage?: boolean;
    designedKind?: import('../../../content-engine/src/reader-promise').ReaderPromiseKind;
    retainedSourceIndices?: number[];
    promisedSourceIndices?: number[];
    /** Explicit new package companions; historical extraction stays unchanged. */
    secondarySourceIndices?: number[];
  } = {},
): VisualArtifact[] {
  if (article.content.contentPlan !== undefined) {
    if (articlePlanIssues(article).length) return [];
    const plan = readContentPlan(article.content.contentPlan);
    const sourceArticle: ArtifactArticle = {
      id: article.id,
      title: plan.topicTitle,
      content: { blocks: JSON.parse(artifactContentJson(plan.objects.map((o) => o.block))) },
    };
    const positions = plan.objects.map((o) =>
      article.content.blocks.findIndex((b) => b.sourceObjectId === o.id),
    );
    return extractVisualArtifacts(sourceArticle, {
      sourceOperations: true,
      fromPlanObjects: true,
      designedPackage: plan.briefSnapshot.contentPackage?.version === 'content-package@2',
      designedKind: plan.readerPromise?.kind,
      ...(plan.briefSnapshot.contentPackage?.articleWriting === 'WHOLE_ARTICLE'
        ? {
            secondarySourceIndices: plan.objects.flatMap((o, index) =>
              plan.briefSnapshot.contentPackage!.secondarySources?.some(
                (s) =>
                  o.sourceSections.length === 1 &&
                  o.sourceSections[0] === s.sectionIndex &&
                  planHash(o.block) === planHash(s.block),
              )
                ? [index]
                : [],
            ),
          }
        : {}),
      ...(plan.readerPromise
        ? {
            promisedSourceIndices: assessPlanPromise(plan).objectIds.map((id) =>
              plan.objects.findIndex((o) => o.id === id),
            ),
          }
        : {}),
      retainedSourceIndices: (plan.briefSnapshot.retainedSources ?? []).map((r) =>
        plan.objects.findIndex((o) => planHash(o.block) === r.blockHash),
      ),
    }).map((candidate) => {
      const objectIds = candidate.sources.map((s) => plan.objects[s.blockIndex]!.id);
      // An artifact that binds only part of the plan's certified objects is a
      // useful preview, not the whole routine; its stated purpose must not
      // promise completeness the pin does not deliver.
      const complete =
        objectIds.length === plan.objects.length ||
        (plan.briefSnapshot.contentPackage?.articleWriting === 'WHOLE_ARTICLE' &&
          objectIds.length === 1 &&
          plan.briefSnapshot.contentPackage.secondarySources?.some((source) => {
            const object = plan.objects.find((o) => o.id === objectIds[0])!;
            return (
              object.sourceSections.length === 1 &&
              object.sourceSections[0] === source.sectionIndex &&
              planHash(object.block) === planHash(source.block)
            );
          })) ||
        Boolean(
          plan.readerPromise &&
          assessPlanPromise(plan).objectIds.some((id) => objectIds.includes(id)),
        );
      const core = {
        ...candidate,
        purpose:
          complete ||
          candidate.kind !== 'ACTION_CHECKLIST' ||
          candidate.payload.utilityRole === 'QUESTION_FILTER'
            ? candidate.purpose
            : 'Start the article’s routine with these steps',
        articleIdentity: planHash(article),
        sources: candidate.sources.map((s) => ({
          blockIndex: positions[s.blockIndex]!,
          hash: planHash(article.content.blocks[positions[s.blockIndex]!]!),
        })),
        continuation: {
          ...candidate.continuation,
          blockIndices: candidate.continuation.blockIndices.map((i) => positions[i]!),
        },
        payload: {
          ...candidate.payload,
          ...(plan.briefSnapshot.contentPackage?.version === 'content-package@2'
            ? {
                sourceDesign: 'PACKAGE' as const,
                ...(plan.briefSnapshot.contentPackage.articleWriting === 'WHOLE_ARTICLE'
                  ? { articleWriting: 'WHOLE_ARTICLE' as const }
                  : {}),
                ...(narrativePresentationContract(plan.briefSnapshot.contentPackage.narrativeOutput)
                  .sourceDesignVersion
                  ? {
                      sourceDesignVersion: narrativePresentationContract(
                        plan.briefSnapshot.contentPackage.narrativeOutput,
                      ).sourceDesignVersion!,
                    }
                  : {}),
              }
            : {}),
          planSource: {
            planId: plan.id,
            objectIds,
            articleId: article.id,
            revisionIdentity: planHash(article),
          },
        },
      };
      return { ...core, id: planHash(core).slice(0, 24) };
    });
  }
  const blocks = article.content.blocks;
  if (blocks.length > 128 || JSON.stringify(article).length > 64_000) return [];
  const articleIdentity = artifactHash(article);
  const result: VisualArtifact[] = [];
  const operations = options.sourceOperations ? canonicalSourceOperations(article) : [];
  function add(
    kind: VisualArtifact['kind'],
    purpose: string,
    indices: number[],
    payload: VisualArtifact['payload'],
    distinctnessKey: string,
    continuation: VisualArtifact['continuation'],
  ) {
    const sources = [...new Set([...indices, ...continuation.blockIndices])]
      .sort((a, b) => a - b)
      .map((blockIndex) => ({ blockIndex, hash: artifactHash(blocks[blockIndex]) }));
    const core = {
      version: ARTIFACT_VERSION,
      kind,
      purpose,
      articleIdentity,
      sources,
      payload,
      distinctnessKey,
      continuation,
    };
    result.push({ ...core, id: artifactHash(core).slice(0, 24) });
  }
  const calculator = blocks.findIndex(
    (b) => b.type === 'calculator' && b.calculatorId === 'savings-goal',
  );
  for (const [i, b] of blocks.entries()) {
    if (
      options.fromPlanObjects &&
      options.designedPackage &&
      ((['CHECKLIST', 'STEP_PROCESS'].includes(options.designedKind ?? '') &&
        !options.secondarySourceIndices?.includes(i)) ||
        (options.secondarySourceIndices?.includes(i) &&
          b.type === 'list' &&
          Array.isArray(b.items) &&
          b.items.every((s) => typeof s === 'string' && actionLed(s)))) &&
      b.type === 'list' &&
      Array.isArray(b.items) &&
      b.items.length >= 2 &&
      b.items.length <= 8
    ) {
      const items = (b.items as string[]).map((s) => ({ label: s, detail: '' }));
      add(
        'ACTION_CHECKLIST',
        'Use the complete source-defined actions',
        [i],
        {
          items,
          actionOrder: options.secondarySourceIndices?.includes(i)
            ? b.ordered
              ? 'ORDERED'
              : 'UNORDERED'
            : options.designedKind === 'CHECKLIST'
              ? 'UNORDERED'
              : 'ORDERED',
        },
        'source-actions:' + artifactHash(b.items).slice(0, 16),
        {
          kind: 'EXPLANATION',
          blockIndices: [i],
          label: 'Read how to apply these source-defined actions',
        },
      );
      continue;
    }
    if (
      options.designedPackage &&
      options.fromPlanObjects &&
      b.type === 'example' &&
      b.check &&
      verifyArticleCalculation(b.check as Parameters<typeof verifyArticleCalculation>[0], []) &&
      ['savings-goal', 'percent'].includes(String((b.check as { kind: string }).kind)) &&
      ((b.check as { operation?: { cadence?: string } }).operation?.cadence ?? 'MONTHLY') ===
        'MONTHLY'
    ) {
      const checkedCalculation = b.check as NonNullable<
        VisualArtifact['payload']['checkedCalculation']
      >;
      add(
        'CALCULATION',
        'Use the exact checked source calculation',
        [i],
        {
          checkedCalculation,
          ...(checkedCalculation.kind === 'percent'
            ? (() => {
                const parts =
                  String(b.body)
                    .match(
                      /Illustrative assumptions, not typical or recommended figures: (.+)\./,
                    )?.[1]
                    ?.split('; ') ?? [];
                const parsed = parts.map((x) => /^(.*?) = (-?\d+(?:\.\d+)?)$/.exec(x));
                // The canonical serializer orders the two exact percent keys
                // as total, value. Equal numeric operands still have distinct roles.
                const totals =
                  parsed[0] &&
                  Number(parsed[0][2]) === checkedCalculation.inputs.total &&
                  parsed[0][1] !== 'total'
                    ? [parsed[0][1]!]
                    : [];
                const labels =
                  parsed[1] &&
                  Number(parsed[1][2]) === checkedCalculation.inputs.value &&
                  parsed[1][1] !== 'value'
                    ? [parsed[1][1]!]
                    : [];
                const resultLabel = String(b.result ?? '').match(/^([^:]+):/)?.[1];
                return labels.length === 1 &&
                  totals.length === 1 &&
                  labels[0] !== totals[0] &&
                  resultLabel &&
                  resultLabel !== 'percentage'
                  ? {
                      calculationLabels: {
                        value: labels[0]!,
                        total: totals[0]!,
                        percent: resultLabel,
                      },
                    }
                  : {};
              })()
            : {}),
        },
        'checked-calculation:' + artifactHash(checkedCalculation).slice(0, 16),
        {
          kind: 'EXPLANATION',
          blockIndices: [i],
          label: 'Read how to adapt the illustrative assumptions in the article',
        },
      );
      continue;
    }

    if (
      options.designedPackage &&
      b.type === 'table' &&
      Array.isArray(b.columns) &&
      Array.isArray(b.rows)
    ) {
      const columns = b.columns as string[],
        rows = b.rows as string[][];
      const continuation = {
        kind: 'EXPLANATION' as const,
        blockIndices: [i],
        label: 'Read how to use this reference in the article',
      };
      if (
        columns.length === 2 &&
        columns[0]?.toLowerCase() === 'term' &&
        columns[1]?.toLowerCase() === 'meaning' &&
        rows.every((r) => r.length === 2 && r.every((c) => c.trim()))
      ) {
        const entries = rows.map((r) => ({ term: r[0]!, meaning: r[1]! }));
        add(
          'CHECKLIST',
          'Use the source-defined terms and meanings',
          [i],
          {
            reference: { entries },
            columns,
            rows,
            items: entries.map((e) => ({ label: e.term, detail: e.meaning })),
          },
          'reference:' + artifactHash(rows).slice(0, 16),
          continuation,
        );
        continue;
      }
      if (
        columns.length >= 2 &&
        /^(day|week|month|period)$/i.test(columns[0] ?? '') &&
        rows.every((r) => r.length === columns.length && r.slice(1).every((c) => c === ''))
      ) {
        add(
          'TRACKER',
          'Record your own entries in the source-defined fields',
          [i],
          { record: { columns, rows }, columns, rows },
          'record:' + artifactHash([columns, rows]).slice(0, 16),
          continuation,
        );
        continue;
      }
      if (
        columns.join('|').toLowerCase() === 'if|choose' &&
        rows.length >= 2 &&
        rows.every((r) => r.length === 2 && r.every((c) => c.trim()))
      ) {
        add(
          'DECISION',
          'Choose using the complete source-defined branches',
          [i],
          {
            branches: rows.map((r) => ({ condition: r[0]!, outcome: r[1]! })),
            columns,
            rows,
            ...(typeof b.caption === 'string' &&
            ['Use the first matching row.', 'First match; else unresolved.'].includes(b.caption)
              ? { decisionInstructions: b.caption }
              : {}),
          },
          'branches:' + artifactHash(rows).slice(0, 16),
          continuation,
        );
        continue;
      }
    }

    const check = b.check as
      | {
          kind?: string;
          inputs?: { goalDollars?: number; months?: number; days?: number; dailyDollars?: number };
          expect?: { monthlyDollars?: number; totalDollars?: number };
        }
      | undefined;
    if (
      b.type === 'example' &&
      check?.kind === 'challenge-total' &&
      options.fromPlanObjects &&
      Number.isFinite(check.inputs?.days) &&
      Number.isFinite(check.inputs?.dailyDollars)
    ) {
      const days = check.inputs!.days as number,
        daily = check.inputs!.dailyDollars as number,
        total = Math.round(days * daily * 100) / 100;
      if (
        days >= 1 &&
        days <= 366 &&
        daily > 0 &&
        total > 0 &&
        (check.expect?.totalDollars === undefined ||
          Math.abs(check.expect.totalDollars - total) < 0.005)
      )
        add(
          'CALCULATION',
          typeof b.title === 'string' ? b.title : 'Total the challenge',
          [i],
          { challenge: { days, dailyDollars: daily, totalDollars: total } },
          'challenge-total',
          {
            kind: 'EXPLANATION',
            blockIndices: [i],
            label: 'Read the article context for this challenge math',
          },
        );
    }
    if (
      b.type === 'example' &&
      check?.kind === 'savings-goal' &&
      (calculator >= 0 || options.sourceOperations)
    ) {
      const goal = check.inputs?.goalDollars,
        months = check.inputs?.months;
      if (
        typeof goal !== 'number' ||
        !Number.isFinite(goal) ||
        goal <= 0 ||
        typeof months !== 'number' ||
        !Number.isInteger(months) ||
        months < 1 ||
        months > 24
      )
        continue;
      const monthly = Math.round((goal / months) * 100) / 100;
      if (monthly <= 0) continue;
      if (
        check.expect?.monthlyDollars !== undefined &&
        Math.abs(check.expect.monthlyDollars - monthly) > 0.001
      )
        continue;
      const facts = buildFactSheet({
        title: article.title,
        blocks: [
          {
            type: 'example',
            check: { kind: 'savings-goal', inputs: { goalDollars: goal, months } },
          },
        ],
      });
      if (!facts || facts.goalDollars !== goal || facts.months !== months) continue;
      const matches = blocks.flatMap((t, j) =>
        t.type === 'table'
          ? [t.columns, ...(Array.isArray(t.rows) ? t.rows : [])].flatMap((row) =>
              Array.isArray(row) &&
              row.length === 3 &&
              typeof row[0] === 'string' &&
              row[0].length <= 40 &&
              Number(String(row[1]).replace(/[$,]/g, '')) === goal &&
              Number(String(row[2]).replace(/[$,]/g, '')) === monthly
                ? [{ j, label: row[0] }]
                : [],
            )
          : [],
      );
      const named = matches[0];
      const operation = operations.find((op) => op.source.blockIndex === i);
      // Interpretation lattice (plan-source path only, where objects are
      // certified and named by construction): the same verified object is
      // honestly TWO reader utilities — the equation and the fill-in plan.
      // Both are canonical extraction output (provenance-identical), so
      // selection can fall back when one useful value is live-occupied.
      if (options.fromPlanObjects) {
        const label =
          typeof b.title === 'string' && b.title.trim()
            ? b.title.trim()
            : ((named?.label as string | undefined) ?? 'The expense');
        const worksheetMonthly =
          operation?.cadence === 'MONTHLY'
            ? operation.result
            : Math.round((goal / months) * 100) / 100;
        add(
          'WORKSHEET',
          'Plan your own cost, deadline and monthly set-aside',
          [i],
          {
            planSource: undefined,
            worksheet: {
              fields: [
                { label: 'Expense', hint: label },
                { label: 'Total cost', hint: '$' + goal.toLocaleString('en-US') },
                { label: 'Months left', hint: String(months) },
                {
                  label: 'Monthly set-aside',
                  hint: '$' + worksheetMonthly.toLocaleString('en-US'),
                },
              ],
            },
          },
          'worksheet-plan:' + artifactHash([label, goal, months]).slice(0, 16),
          {
            kind: 'INSTRUCTIONS',
            blockIndices: [i],
            label: 'Read how to choose cost and deadline in the article',
          },
        );
      }
      const operationError = options.sourceOperations ? sourceOperationCheck(b).error : undefined;
      const calcContinuation =
        calculator >= 0
          ? {
              kind: 'CALCULATOR' as const,
              blockIndices: [calculator],
              label: 'Use the calculator for your own cost and deadline',
            }
          : {
              kind: 'EXPLANATION' as const,
              blockIndices: [i],
              label: 'See the full worked example and explanation in the article',
            };
      add(
        'CALCULATION',
        typeof b.title === 'string' ? b.title : 'Calculate a regular contribution',
        [i, ...(named ? [named.j] : [])],
        {
          facts,
          ...(named
            ? { expenseLabel: named.label }
            : operation?.cadence === 'MONTHLY'
              ? { expenseLabel: 'Savings goal' }
              : {}),
          ...(operation ? { sourceOperation: operation } : {}),
          ...(operationError ? { sourceOperationError: operationError } : {}),
        },
        'cost-divided-by-months',
        calcContinuation,
      );
    }
    if (
      b.type === 'table' &&
      Array.isArray(b.columns) &&
      b.columns.length === 3 &&
      b.columns.every((x) => typeof x === 'string' && !/\$|\d/.test(x)) &&
      Array.isArray(b.rows) &&
      b.rows.length >= 2 &&
      // A sealed captioned comparison is self-contained. Let the plan-source
      // extractor below handle it; the legacy neighboring-prose branch must
      // not continue past it merely because the canonical source has no prose.
      !(options.fromPlanObjects && typeof b.caption === 'string' && b.caption.includes(' vs ')) &&
      b.rows.every(
        (r) =>
          Array.isArray(r) &&
          r.length === 3 &&
          r.every((x) => typeof x === 'string' && !/\$|\d/.test(x)),
      )
    ) {
      let headingIndex = -1;
      for (let j = 0; j < i; j++) {
        const block = blocks[j]!;
        if (block.type === 'heading' && typeof block.text === 'string') headingIndex = j;
      }
      const headingParts =
        headingIndex >= 0
          ? String(blocks[headingIndex]!.text).split(':')[0]!.split(' vs ')
          : undefined;
      const heading =
        headingParts?.length === 2 &&
        headingParts.every((x) => x.trim().length > 0 && x.length <= 40)
          ? headingParts.map((x) => x.trim())
          : undefined;
      const explanatory = [i - 1, i + 1].filter(
        (j) =>
          j >= 0 && j < blocks.length && ['paragraph', 'callout'].includes(String(blocks[j]!.type)),
      );
      if (!explanatory.length) continue;
      const normalizeChoice = (value: string) =>
        value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
      if (
        normalizeChoice(String(b.columns[1])) === normalizeChoice(String(b.columns[2])) ||
        (b.rows as string[][]).every((row) => normalizeChoice(row[1]!) === normalizeChoice(row[2]!))
      )
        continue;
      add(
        'COMPARISON',
        'Choose between two article-defined alternatives',
        heading ? [headingIndex, i] : [i],
        {
          columns: b.columns as string[],
          rows: b.rows as string[][],
          ...(heading ? { alternativeNames: heading } : {}),
        },
        'alternatives:' + artifactHash(b.columns).slice(0, 16),
        {
          kind: 'EXPLANATION',
          blockIndices: explanatory,
          label: 'Read the article context for these two choices',
        },
      );
    }
    if (
      b.type === 'list' &&
      Array.isArray(b.items) &&
      b.items.length >= 3 &&
      b.items.length <= 12 &&
      b.items.every((x) => typeof x === 'string' && x.includes(':') && !/\$|\d/.test(x))
    ) {
      const items = (b.items as string[]).map((s) => ({
        label: s.slice(0, s.indexOf(':')).trim(),
        detail: s.slice(s.indexOf(':') + 1).trim(),
      }));
      const next = blocks[i + 1];
      // A missing explanatory neighbor only disqualifies legacy prose articles;
      // plan-source category lists remain bound to their own certified block.
      const continuationIndices =
        next && next.type === 'paragraph' && typeof next.text === 'string'
          ? [i + 1]
          : options.fromPlanObjects
            ? [i]
            : [];
      if (continuationIndices.length)
        add(
          'CHECKLIST',
          'Choose article-specific categories',
          [i],
          { items },
          'categories:' + artifactHash(items.map((x) => x.label)).slice(0, 16),
          {
            kind: 'INSTRUCTIONS',
            blockIndices: continuationIndices,
            label: 'Read the article notes accompanying these categories',
          },
        );
    }
    // Plan-source tracker: a period-led list ("Day 1: ...", "Week 2: ...")
    // is a canonical repeating check-in structure, not a checklist.
    if (options.fromPlanObjects && b.type === 'list' && Array.isArray(b.items)) {
      const periodItems = (b.items as string[]).filter((x) =>
        (options.designedPackage
          ? /^(?:day|week|month)\s+\d+\s*[:.]\s*\S/i
          : /^(?:day|week)\s+\d+\s*[:.]\s*\S/i
        ).test(String(x).trim()),
      );
      if (periodItems.length >= 3 && periodItems.length === b.items.length) {
        const parsed = periodItems.map((item) => {
          const m = String(item)
            .trim()
            .match(
              options.designedPackage
                ? /^(day|week|month)\s+(\d+)\s*[:.]\s*(.+)$/i
                : /^(day|week)\s+(\d+)\s*[:.]\s*(.+)$/i,
            )!;
          return {
            unit: m[1]!.toLowerCase(),
            period: m[2]!,
            label: m[3]!.trim().replace(/\s+/g, ' '),
          };
        });
        const units = new Set(parsed.map((e) => e.unit));
        const periods = parsed.map((e) => Number(e.period));
        if (
          units.size === 1 &&
          new Set(periods).size === periods.length &&
          parsed.length >= 3 &&
          parsed.length <= 8
        ) {
          const entries = parsed
            .sort((a, z) => Number(a.period) - Number(z.period))
            .map((e) => ({ period: e.period, label: e.label, blankLabel: 'Done' }));
          add(
            'ACTION_CHECKLIST',
            'Follow the daily actions in order',
            [i],
            {
              items: entries.map((e) => ({
                label:
                  parsed[0]!.unit.charAt(0).toUpperCase() +
                  parsed[0]!.unit.slice(1) +
                  ' ' +
                  e.period,
                detail: e.label,
              })),
            },
            'tracker-actions:' + artifactHash(entries.map((e) => e.period + e.label)).slice(0, 16),
            {
              kind: 'INSTRUCTIONS',
              blockIndices: [i],
              label: 'Read the full plan and exceptions in the article',
            },
          );
          add(
            'TRACKER',
            'Follow the day-by-day challenge',
            [i],
            {
              tracker: {
                periodLabel: parsed[0]!.unit.toUpperCase(),
                entries,
              },
            },
            'challenge-tracker:' +
              artifactHash(entries.map((e) => e.period + e.label)).slice(0, 16),
            {
              kind: 'INSTRUCTIONS',
              blockIndices: [i],
              label: 'Read the full plan and exceptions in the article',
            },
          );
        }
      }
    }
    // Plan-source decision: a sealed If/Choose table with exactly two
    // outcomes becomes the canonical binary decision (conditions verbatim).
    if (
      options.fromPlanObjects &&
      b.type === 'table' &&
      Array.isArray(b.columns) &&
      Array.isArray(b.rows) &&
      String(b.columns[0] ?? '').toLowerCase() === 'if' &&
      String(b.columns[1] ?? '').toLowerCase() === 'choose'
    ) {
      const rows = (b.rows as unknown[])
        .map((row) => (Array.isArray(row) ? row.map(String) : null))
        .filter((row): row is string[] => row !== null && row.length === 2 && row[0]!.length >= 6);
      const outcomes = new Map<string, string[]>();
      for (const row of rows) {
        const key = row[1]!.trim().toLowerCase();
        outcomes.set(key, [...(outcomes.get(key) ?? []), row[0]!.trim()]);
      }
      if (rows.length >= 2 && outcomes.size === 2) {
        const entries = [...outcomes.entries()];
        const firstOutcome = entries[0]![0]!;
        const firstConditions = entries[0]![1]!;
        const secondOutcome = entries[1]![0]!;
        const question =
          typeof b.caption === 'string' && b.caption.trim().length >= 6
            ? b.caption.trim().replace(/\?$/, '?')
            : 'Which choice applies?';
        add(
          'DECISION',
          question,
          [i],
          {
            decision: {
              question,
              conditions: firstConditions.map(
                (c: string) => c.charAt(0).toUpperCase() + c.slice(1),
              ),
              noConditions: entries[1]![1]!.map(
                (c: string) => c.charAt(0).toUpperCase() + c.slice(1),
              ),
              yes: firstOutcome.charAt(0).toUpperCase() + firstOutcome.slice(1),
              no: secondOutcome.charAt(0).toUpperCase() + secondOutcome.slice(1),
            },
          },
          'decision-rules:' + artifactHash(rows).slice(0, 16),
          {
            kind: 'EXPLANATION',
            blockIndices: [i],
            label: 'Read the full decision guidance in the article',
          },
        );
      }
    }
    // Plan-source comparison: a sealed dimension+two-alternatives table with
    // a "X vs Y" caption becomes the canonical comparison payload.
    if (
      options.fromPlanObjects &&
      b.type === 'table' &&
      Array.isArray(b.columns) &&
      Array.isArray(b.rows) &&
      b.columns.length === 3 &&
      typeof b.caption === 'string' &&
      b.caption.includes(' vs ')
    ) {
      const rows = (b.rows as unknown[])
        .map((row) => (Array.isArray(row) ? row.map(String) : null))
        .filter(
          (row): row is string[] =>
            row !== null && row.length === 3 && row.every((c) => c.length > 0 && !/\$|\d/.test(c)),
        );
      if (rows.length >= 1) {
        const [dimension, left, right] = b.columns as string[];
        add(
          'COMPARISON',
          `${left} vs ${right}`,
          [i],
          {
            columns: [dimension ?? 'Dimension', left!, right!],
            alternativeNames: [left!, right!],
            rows,
          },
          'comparison:' + artifactHash([left, right, rows]).slice(0, 16),
          {
            kind: 'EXPLANATION',
            blockIndices: [i],
            label: 'Read the full comparison context in the article',
          },
        );
      }
    }
    // Plan-source worksheet: a copyable table template whose rows are field
    // names with blank fill-in cells.
    if (
      options.fromPlanObjects &&
      b.type === 'table' &&
      Array.isArray(b.columns) &&
      Array.isArray(b.rows)
    ) {
      const fields = (b.rows as unknown[])
        .map((row) => (Array.isArray(row) ? row.map(String) : null))
        .filter((row): row is string[] => row !== null && row.length === 2 && row[1] === '')
        .map((row) => ({ label: row[0]!.trim(), hint: '' }));
      const uniqueLabels = new Set(fields.map((f) => f.label));
      if (
        fields.length === b.rows.length &&
        fields.every((f) => f.label.length >= 2) &&
        fields.length >= 2 &&
        fields.length <= 6 &&
        uniqueLabels.size === fields.length
      )
        add(
          'WORKSHEET',
          'Fill in your own copy',
          [i],
          { worksheet: { fields } },
          'table-template:' + artifactHash(fields.map((f) => f.label)).slice(0, 16),
          {
            kind: 'INSTRUCTIONS',
            blockIndices: [i],
            label: 'Read how to use each column in the article',
          },
        );
    }
    // Plan-source decision lists: paired "Choose <outcome> when …" lists are
    // the canonical condition→outcome shape. BOTH sides must exist verbatim in
    // the source — a one-sided conditions list is never a sequential checklist,
    // and no condition is ever invented to balance the card.
    if (options.fromPlanObjects && b.type === 'list' && Array.isArray(b.items)) {
      const first = conditionOutcomeList(b.items);
      if (first) {
        const partner = [i + 1, i + 2, i + 3]
          .map((j) => ({
            blockIndex: j,
            parsed:
              blocks[j]?.type === 'list' && Array.isArray(blocks[j]?.items)
                ? conditionOutcomeList(blocks[j]!.items as unknown[])
                : null,
          }))
          .find(
            (c) =>
              c.parsed !== null &&
              c.parsed.outcome.trim().toLowerCase() !== first.outcome.trim().toLowerCase(),
          );
        if (partner?.parsed) {
          const questionBase = article.title.split(/[:?]/)[0]?.trim() ?? '';
          const question =
            questionBase.length >= 8 && questionBase.length <= 60
              ? questionBase.replace(/\?*$/, '?')
              : `${first.outcomeLabel} or ${partner.parsed.outcomeLabel}?`;
          const conditions = first.conditions;
          const noConditions = partner.parsed.conditions;
          add(
            'DECISION',
            question,
            [i, partner.blockIndex],
            {
              decision: {
                question,
                conditions,
                yes: first.outcomeLabel,
                no: partner.parsed.outcomeLabel,
                noConditions,
              },
            },
            'decision-pairs:' +
              artifactHash([
                first.outcome,
                partner.parsed.outcome,
                ...conditions,
                ...noConditions,
              ]).slice(0, 16),
            {
              kind: 'EXPLANATION',
              blockIndices: [i, partner.blockIndex],
              label: 'Read the full decision guidance in the article',
            },
          );
        }
        // One-sided (no partner): the interpretation is rejected — the list
        // yields no artifact rather than a fabricated or half-sided card.
      }
    }
    // Explicit source ordinals are structural, not unchecked financial
    // quantities. Preserve their exact sequence and the entire action body.
    if (
      options.promisedSourceIndices?.includes(i) &&
      b.type === 'list' &&
      b.ordered === true &&
      Array.isArray(b.items) &&
      b.items.length >= 2 &&
      b.items.length <= 8
    ) {
      const steps = (b.items as string[]).map((item) =>
        /^Step\s+(\d+)\s*[:.]\s*(.+)$/i.exec(item.trim()),
      );
      if (
        steps.every(
          (m, index) =>
            m && Number(m[1]) === index + 1 && actionLed(m[2]!) && !/[\d$%€£=]/.test(m[2]!),
        )
      ) {
        add(
          'ACTION_CHECKLIST',
          'Complete the source-defined steps in order',
          [i],
          { items: steps.map((m) => ({ label: m![2]!, detail: '' })) },
          'source-ordinal-steps:' + artifactHash(b.items).slice(0, 16),
          {
            kind: 'EXPLANATION',
            blockIndices: [i],
            label: 'Read the explanation of these source steps',
          },
        );
      }
    }
    // Plan-source action lists — ordered actionable steps without the
    // strict colon format. Only during certified plan-object extraction
    // (fromPlanObjects, set by the content-plan recursion); legacy prose
    // articles keep using the expansion recognizers for list-shaped
    // opportunities, whose continuation contract differs.
    if (
      options.fromPlanObjects &&
      b.type === 'list' &&
      b.ordered === true &&
      Array.isArray(b.items) &&
      b.items.length >= 2 &&
      b.items.length <= 8 &&
      !conditionOutcomeList(b.items) &&
      b.items.every(
        (x) =>
          typeof x === 'string' &&
          // The planning catalog certifies instruction points as digit-free;
          // re-assert here so extraction can never smuggle an unchecked number.
          !/[\d$%€£=]/.test(x) &&
          x.trim().length > 15 &&
          x.trim().length < 200,
      ) &&
      (b.items as string[]).filter(actionLed).length >= Math.ceil(b.items.length * 0.5)
    ) {
      const items = (b.items as string[]).map((s) => {
        const colonIdx = s.indexOf(':');
        if (colonIdx > 0 && colonIdx < 50)
          return { label: s.slice(0, colonIdx).trim(), detail: s.slice(colonIdx + 1).trim() };
        // Verb-led sentence: bold the opening action phrase, keep the remainder as
        // the detail line. Label is always a prefix of the source item — never invented copy.
        const words = s.split(/\s+/);
        const labelWords = words.length <= 7 ? words : words.slice(0, 6);
        return {
          label: labelWords.join(' ').replace(/[.,;:]+$/, ''),
          detail: words.slice(labelWords.length).join(' ').trim(),
        };
      });
      // Find continuation: any paragraph or heading within 2 blocks after
      const continuation = [i + 1, i + 2]
        .filter(
          (j) =>
            j >= 0 &&
            j < blocks.length &&
            ['paragraph', 'heading', 'callout'].includes(String(blocks[j]!.type)),
        )
        .slice(0, 1);
      add(
        'ACTION_CHECKLIST',
        'Complete the article\u2019s recommended steps in order',
        [i],
        { items },
        'action-steps:' + artifactHash(items.map((x) => x.label)).slice(0, 16),
        {
          kind: 'INSTRUCTIONS',
          blockIndices: continuation.length ? continuation : [i],
          label: 'Read the full explanation of each step in the article',
        },
      );
    }
  }
  if (options.fromPlanObjects) {
    for (const index of options.secondarySourceIndices ?? []) {
      const block = blocks[index];
      if (
        block?.type !== 'list' ||
        block.ordered ||
        !Array.isArray(block.items) ||
        block.items.length < 3 ||
        block.items.length > 12 ||
        block.items.some(
          (s) => typeof s !== 'string' || s.length > 74 || /[?\d$%]/.test(s) || actionLed(s),
        )
      )
        continue;
      add(
        'CHECKLIST',
        'Use the complete companion reference',
        [index],
        { utilityRole: 'CATEGORY_SET', items: block.items.map((label) => ({ label, detail: '' })) },
        'secondary-reference:' + artifactHash(block.items).slice(0, 16),
        {
          kind: 'EXPLANATION',
          blockIndices: [index],
          label: 'Read how to use this reference in the article',
        },
      );
    }
    const categoryIndices: number[] = [];
    const categories: { label: string; detail: string }[] = [];
    for (const i of [
      ...new Set([
        ...(options.retainedSourceIndices ?? []),
        ...(options.promisedSourceIndices ?? []),
      ]),
    ]) {
      const b = blocks[i];
      if (!b || b.type !== 'list' || !Array.isArray(b.items)) continue;
      const texts = b.items as string[];
      if (
        texts.length >= 2 &&
        texts.length <= 5 &&
        texts.every((s) => /^.{6,100}\?\s+If yes,\s+\S/.test(s))
      ) {
        add(
          'ACTION_CHECKLIST',
          'Apply the source’s spending questions',
          [i],
          {
            utilityRole: 'QUESTION_FILTER',
            items: texts.map((s) => {
              const n = s.indexOf('?') + 1;
              return { label: s.slice(0, n), detail: s.slice(n).trim() };
            }),
          },
          'question-filter:' + artifactHash(texts).slice(0, 16),
          {
            kind: 'EXPLANATION',
            blockIndices: [i],
            label: 'Read the article’s explanation of these questions',
          },
        );
        continue;
      }
      const parsed = texts.map((s) => {
        const end = s.search(/\s+—\s+|\.\s+/);
        return end > 3
          ? { label: s.slice(0, end), detail: s.slice(end) }
          : options.promisedSourceIndices?.includes(i)
            ? { label: s, detail: '' }
            : null;
      });
      if (
        texts.length >= 2 &&
        parsed.every((p) => p && p.label.length <= 74 && !/[?\d$%]/.test(p.label))
      ) {
        categoryIndices.push(i);
        categories.push(...(parsed as { label: string; detail: string }[]));
      }
    }
    const categoryCeiling =
      options.designedPackage &&
      ['COUNTED_LIST', 'CATEGORY_SET'].includes(options.designedKind ?? '')
        ? 18
        : 12;
    if (categories.length >= 3 && categories.length <= categoryCeiling)
      add(
        'CHECKLIST',
        'Choose source-defined expense categories',
        categoryIndices,
        { utilityRole: 'CATEGORY_SET', items: categories },
        'categories:' + artifactHash(categories.map((c) => c.label)).slice(0, 16),
        {
          kind: 'EXPLANATION',
          blockIndices: categoryIndices,
          label: 'Read the article’s notes for these categories',
        },
      );
  }
  return [...result, ...extractExpandedArtifacts(article)].slice(0, 12);
}
/** Re-extraction prevents stale revisions, invented values and fabricated destination promises. */
export function validateArtifact(artifact: VisualArtifact, article: ArtifactArticle): string[] {
  if (article.content.contentPlan !== undefined || artifact.payload.planSource) {
    if (artifact.articleIdentity !== planHash(article)) return ['STALE_ARTICLE'];
    if (articlePlanIssues(article).length || !artifact.payload.planSource)
      return ['UNBOUND_CONTENT_PLAN'];
    return extractVisualArtifacts(article).some(
      (a) => artifactContentJson(a) === artifactContentJson(artifact),
    )
      ? artifactStandaloneIssues(artifact)
      : ['UNBOUND_CONTENT_PLAN'];
  }
  if (artifact.articleIdentity !== artifactHash(article)) return ['STALE_ARTICLE'];
  if (artifact.payload.sourceOperationError) return [artifact.payload.sourceOperationError];
  if (artifact.payload.sourceOperation) {
    const reasons = validateSourceOperation(artifact.payload.sourceOperation, article);
    if (reasons.length) return reasons;
  }
  if (
    !extractVisualArtifacts(article, {
      sourceOperations: Boolean(artifact.payload.sourceOperation),
    }).some((a) => artifactContentJson(a) === artifactContentJson(artifact))
  )
    return ['UNBOUND_ARTIFACT_OR_CONTINUATION'];
  return artifactStandaloneIssues(artifact);
}
export interface ArtifactCandidateEvidence {
  id: string;
  artifact: VisualArtifact;
  presentation: string;
  hardReasons: string[];
  renderPassed: boolean;
  readableAt236: boolean;
  /** Editorial evidence is independent of deterministic safety. Never implies human approval. */
  review: {
    standaloneValue: boolean;
    visualThesis: boolean;
    saveValue: boolean;
    explanation: string;
  };
  duplicateOfLive?: string;
}
/** One classification per rejection reason string; the pipeline's terminal
 * state and fallback decisions are derived from these, never guessed. */
export type RejectionClass =
  | 'TRUTH_PROVENANCE'
  | 'HISTORY_DUPLICATE'
  | 'PRESENTATION_UNSUPPORTED'
  | 'VISUAL_QA'
  | 'STRUCTURAL_QA'
  | 'INFORMATION_VALUE'
  | 'CONTINUATION'
  | 'RENDERER'
  | 'CERTIFICATION_GAP'
  | 'CAPACITY'
  | 'UNCLASSIFIED';

export function classifyRejection(reason: string): RejectionClass {
  if (
    /^LIVE_SEMANTIC_DUPLICATE|^LIVE_ARTIFACT_OCCUPIED|^LIVE_DUPLICATE$|^SAME_UNDERLYING_ARTIFACT/.test(
      reason,
    )
  )
    return 'HISTORY_DUPLICATE';
  if (
    /^STALE|^UNBOUND_|^CHANGED|^MISSING_SOURCE_OBJECT|^MISSING_CURRENT_ARTICLE|PROTECTED_FACT_CONFLICT|^MATH_BLOCKED|SEMANTIC/i.test(
      reason,
    )
  )
    return 'TRUTH_PROVENANCE';
  if (/^NO_CHECKED_FACT_CONTEXT|^UNNAMED_SOURCE_OPERATION|^PRESENTATION_NOT_CERTIFIED/.test(reason))
    return 'CERTIFICATION_GAP';
  if (
    /^PRESENTATION_OPERATION_UNSUPPORTED|^ARTIFACT_CAPACITY|^ARTIFACT_PRESENTATION_CAPACITY|^ARTIFACT_SOURCE_COPY_CHANGED/.test(
      reason,
    )
  )
    return 'PRESENTATION_UNSUPPORTED';
  if (
    /^RENDER_BLOCKED|^FEED_UNREADABLE|^feed-|^ARTIFACT_CANVAS_BALANCE|^tiny-text|^clipped|^text-collision/.test(
      reason,
    )
  )
    return 'VISUAL_QA';
  if (/^SAME_BATCH|^repeated-identical|^BOUNDED_SELECTION_FULL|^LIVE_CONTEXT_CAPACITY/.test(reason))
    return 'STRUCTURAL_QA';
  if (
    /information-value|^INSUFFICIENT_STANDALONE_VALUE|^PRESENTATION_DOES_NOT_HELP|reason-to-click/.test(
      reason,
    )
  )
    return 'INFORMATION_VALUE';
  if (/CONTINUATION|semantic-readiness|^UNRESOLVED_ARTICLE_CONTEXT$/.test(reason))
    return 'CONTINUATION';
  if (/^RENDER_FAILED|^Chromium|^STALE_STATE/.test(reason)) return 'RENDERER';
  return 'UNCLASSIFIED';
}

export type TerminalState =
  | 'SUCCESS'
  | 'HISTORY_OCCUPIED'
  | 'RECOVERABLE_ZERO'
  | 'CONTENT_UTILITY_INSUFFICIENT'
  | 'HARD_BLOCK'
  | 'ARTIFACT_POOR';

/** Terminal state from the full rejection evidence — a zero is never opaque. */
export function terminalStateOf(input: {
  selected: number;
  candidateCount: number;
  utilityCount: number;
  pinterestOriented: boolean;
  rejectionClasses: RejectionClass[];
}): TerminalState {
  if (input.selected > 0) return 'SUCCESS';
  if (!input.pinterestOriented && input.utilityCount === 0) return 'ARTIFACT_POOR';
  if (input.utilityCount === 0) return 'CONTENT_UTILITY_INSUFFICIENT';
  if (input.candidateCount === 0) return 'CONTENT_UTILITY_INSUFFICIENT';
  const classes = new Set(input.rejectionClasses);
  const nonHistory = [...classes].filter((c) => c !== 'HISTORY_DUPLICATE');
  if (classes.size === 1 && classes.has('HISTORY_DUPLICATE')) return 'HISTORY_OCCUPIED';
  if (nonHistory.every((c) => c === 'TRUTH_PROVENANCE')) return 'HARD_BLOCK';
  return 'RECOVERABLE_ZERO';
}

/** Creative readiness: does this plan contain real material worth attempting?
 * READY is a precondition statement, never a guarantee that history or visual
 * QA will accept a specific render. */
export function creativeReadiness(plan: unknown): {
  ready: boolean;
  utilities: { object: string; family: string }[];
} {
  const objects =
    (plan as { objects?: { id: string; block: Record<string, unknown> }[] } | null)?.objects ?? [];
  const utilities: { object: string; family: string }[] = [];
  for (const o of objects) {
    const b = o.block;
    if (b.type === 'example' && typeof b.check === 'object' && b.check !== null)
      utilities.push({ object: o.id, family: 'CALCULATION' });
    if (b.type === 'table' && Array.isArray(b.rows))
      utilities.push({ object: o.id, family: 'WORKSHEET' });
    if (b.type === 'list' && Array.isArray(b.items) && (b.items as unknown[]).length >= 2)
      utilities.push({
        object: o.id,
        family: (b.items as string[]).every((x) => /^(?:day|week)\s+\d+/i.test(String(x)))
          ? 'TRACKER'
          : 'ACTION_CHECKLIST',
      });
  }
  return { ready: utilities.length > 0, utilities };
}

export function selectArtifactCandidates(
  candidates: readonly ArtifactCandidateEvidence[],
  maxFinals = 3,
) {
  if (!Number.isInteger(maxFinals) || maxFinals < 1 || maxFinals > 3 || candidates.length > 24)
    throw new Error('ARTIFACT_SEARCH_BOUND');
  const selected: ArtifactCandidateEvidence[] = [],
    rejected: { id: string; reasons: string[] }[] = [];
  for (const c of candidates) {
    const reasons = [...c.hardReasons];
    if (!c.renderPassed) reasons.push('RENDER_BLOCKED');
    if (!c.readableAt236) reasons.push('FEED_UNREADABLE');
    if (!c.review.standaloneValue || !c.review.saveValue)
      reasons.push('INSUFFICIENT_STANDALONE_VALUE');
    if (!c.review.visualThesis) reasons.push('PRESENTATION_DOES_NOT_HELP');
    if (c.duplicateOfLive) reasons.push('LIVE_DUPLICATE');
    if (
      selected.some((old) =>
        equivalentLiveArtifact(
          c.artifact,
          c.artifact.articleIdentity,
          old.artifact,
          old.artifact.articleIdentity,
        ),
      )
    )
      reasons.push('SAME_UNDERLYING_ARTIFACT');
    if (selected.length >= maxFinals) reasons.push('BOUNDED_SELECTION_FULL');
    if (reasons.length) rejected.push({ id: c.id, reasons: [...new Set(reasons)] });
    else {
      selected.push(c);
    }
  }
  return {
    outcome: selected.length ? 'RECOMMENDED_FOR_HUMAN_REVIEW' : 'NO_QUALIFIED_OUTPUT',
    considered: candidates.length,
    selected,
    rejected,
    approved: false as const,
  };
}
