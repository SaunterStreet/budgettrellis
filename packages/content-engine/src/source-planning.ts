import { usesBoundedComparison } from './comparison-bounds';
import { financialMeaningIssues } from './financial-state';
import { practicalInstructionIssues } from './practical-source-quality';
export { usesBoundedComparison } from './comparison-bounds';
/** Fresh simple utilities need source copy, not model-authored lifecycle or
 * placement metadata. The ordinary brief/plan validator still owns acceptance. */
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { briefOutputSchema } from './contracts';
import { contentPackageSchema, compatibleRepresentations } from './content-package';
import type { BriefVariables } from './prompts';
import { exactTopicMembers, type ReaderPromise } from './reader-promise';
import { practicalSourceRowLimit } from './package-source-schema';
import {
  semanticMemberContextSchema,
  semanticContextSchema,
  renderSemanticMemberContext,
  compileSemanticContextTable,
} from './semantic-context';
export { semanticMemberContextSchema, renderSemanticMemberContext } from './semantic-context';

export const sourcePlanningOutputSchema = z
  .object({
    centralUtilityName: z.string().min(5).max(60),
    centralSource: contentPackageSchema.shape.centralSource.unwrap().shape.block.optional(),
    decisionMap: contentPackageSchema.shape.decisionMap,
    calculationRequests: briefOutputSchema.shape.calculationRequests,
    memberContext: z
      .array(
        z
          .object({
            member: z.string().min(1).max(74),
            detail: z.string().min(12).max(140),
          })
          .strict(),
      )
      .min(2)
      .max(18)
      .optional(),
    missingReasons: z.array(z.string().min(10).max(400)).max(4).optional(),
  })
  .strict();

/** Historical response schemas remain intact; only fresh opt-in source
 * designs may supply compiler-owned personal operations. */
export const semanticSourcePlanningOutputSchema = sourcePlanningOutputSchema.extend({
  memberContext: z.array(semanticMemberContextSchema).min(2).max(18).optional(),
});

const practicalOutlineSchema = z
  .array(
    z
      .object({
        heading: z.string().min(3).max(120),
        points: z.array(z.string().min(1).max(600)).max(20).optional().default([]),
      })
      .strict(),
  )
  .min(3)
  .max(6);
export const practicalSourcePlanningOutputSchema = sourcePlanningOutputSchema
  .omit({ memberContext: true })
  .extend({
    centralUtilityName: z.string().min(5).max(120),
    outline: practicalOutlineSchema.optional(),
    secondarySources: z
      .array(
        z
          .object({
            name: z.string().min(5).max(120),
            block: contentPackageSchema.shape.centralSource.unwrap().shape.block,
          })
          .strict(),
      )
      .max(3)
      .optional(),
  });

export function usesSourcePlanning(vars: BriefVariables): boolean {
  return (
    vars.authoringVersion === 'article-skeleton@3' &&
    vars.readerPromise?.version === 'reader-promise@7' &&
    (vars.practicalAuthoring || vars.factLedger
      ? vars.readerPromise.kind !== 'AMBIGUOUS'
      : !['ARTIFACT_OPTIONAL', 'AMBIGUOUS'].includes(vars.readerPromise.kind))
  );
}

export function sourcePlanningSchema(
  full: Record<string, unknown>,
  p: ReaderPromise,
  explicitDefaultDimensions = false,
  semanticClaims = false,
): Record<string, unknown> {
  const properties = full.properties as Record<string, Record<string, unknown>>;
  const pkg = properties.contentPackage!.properties as Record<string, Record<string, unknown>>;
  const out: Record<string, unknown> = {
    centralUtilityName: pkg.centralUtilityName,
    missingReasons: {
      type: 'array',
      items: { type: 'string', minLength: 10, maxLength: 400 },
      maxItems: 4,
    },
  };
  if (p.kind === 'DECISION_RULE') out.decisionMap = pkg.decisionMap;
  else if (p.kind === 'CALCULATION') out.calculationRequests = properties.calculationRequests;
  else if (p.kind !== 'ARTIFACT_OPTIONAL') {
    out.centralSource = structuredClone(
      (pkg.centralSource!.properties as Record<string, unknown>).block,
    );
    if (['COUNTED_LIST', 'CATEGORY_SET'].includes(p.kind) && (p.cardinality ?? 0) <= 18) {
      out.memberContext = semanticClaims
        ? {
            type: 'array',
            minItems: p.cardinality ?? 2,
            maxItems: p.cardinality ?? 18,
            items: zodToJsonSchema(semanticMemberContextSchema, { $refStrategy: 'none' }),
          }
        : {
            type: 'array',
            minItems: p.cardinality ?? 2,
            maxItems: p.cardinality ?? 18,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['member', 'detail'],
              properties: {
                member: { type: 'string', minLength: 1, maxLength: 74 },
                detail: { type: 'string', minLength: 12, maxLength: 140 },
              },
            },
          };
    }
    if (usesBoundedComparison(p)) {
      const bound = (value: unknown) => {
        if (!value || typeof value !== 'object') return;
        const obj = value as Record<string, unknown>;
        const props = obj.properties as Record<string, Record<string, unknown>> | undefined;
        if (props?.rows) {
          const fixed = explicitDefaultDimensions && p.origin !== 'TOPIC_PACKAGE';
          props.rows.minItems = fixed ? 3 : 2;
          props.rows.maxItems = fixed ? 3 : 4;
        }
        Object.values(obj).forEach((v) => (Array.isArray(v) ? v.forEach(bound) : bound(v)));
      };
      bound(out.centralSource);
    }
  }
  return {
    type: 'object',
    properties: out,
    required: ['centralUtilityName'],
    additionalProperties: false,
  };
}

/** Copy an explicitly supplied literal operator set before sealing. No model
 * rewriting or inference is involved; unsupported kinds keep normal design. */
export function operatorOwnedSource(vars: BriefVariables) {
  if (!vars.practicalAuthoring || vars.readerPromise?.origin !== 'TOPIC_PACKAGE') return undefined;
  const members = exactTopicMembers(vars.notes ?? '');
  if (!members.length) return undefined;
  const kind = vars.readerPromise.kind;
  if (kind === 'WORKSHEET')
    return {
      type: 'table' as const,
      columns: ['Field', 'Your entry'],
      rows: members.map((member) => [member, '']),
    };
  if (['COUNTED_LIST', 'CATEGORY_SET', 'CHECKLIST', 'STEP_PROCESS'].includes(kind))
    return { type: 'list' as const, ordered: kind === 'STEP_PROCESS', items: members };
  return undefined;
}

export function assembleSourceBrief(data: unknown, vars: BriefVariables): unknown {
  const semantic = vars.semanticClaims === 'semantic-claims@1';
  // An outline is guidance, not an immutable source object. A malformed
  // optional outline must not consume a paid repair for a valid useful source.
  if (vars.practicalAuthoring && data && typeof data === 'object' && !Array.isArray(data)) {
    const input = data as Record<string, unknown>;
    const owned = operatorOwnedSource(vars);
    const outline = practicalOutlineSchema.safeParse(input.outline);
    data = {
      ...input,
      ...(owned ? { centralSource: owned } : {}),
      ...(outline.success ? { outline: outline.data } : {}),
    };
    if (!outline.success) delete (data as Record<string, unknown>).outline;
  }
  const checked = (
    vars.practicalAuthoring
      ? practicalSourcePlanningOutputSchema
      : semantic
        ? semanticSourcePlanningOutputSchema
        : sourcePlanningOutputSchema
  ).safeParse(data);
  if (!checked.success) {
    const literals = checked.error.issues.flatMap((issue) => {
      const value = issue.path.reduce<unknown>(
        (node, key) =>
          node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined,
        data,
      );
      return typeof value === 'string'
        ? [{ path: issue.path, literal: value, characters: value.length }]
        : [];
    });
    throw Error(
      checked.error.message +
        (literals.length
          ? ` Rejected exact input copy: ${JSON.stringify(literals)}. Supply a complete replacement within the stated source contract; no shortening after sealing.`
          : ''),
    );
  }
  const s = checked.data,
    p = vars.readerPromise!;
  const rowLimit = vars.practicalAuthoring ? practicalSourceRowLimit(p) : undefined;
  if (rowLimit && s.centralSource) {
    const size =
      s.centralSource.type === 'list' ? s.centralSource.items.length : s.centralSource.rows.length;
    if (size > rowLimit)
      throw Error(
        `An open-ended ${p.kind} design must use at most ${rowLimit} complete useful entries within existing full-object presentation capacity. Return a complete replacement before sealing; never drop an explicitly promised member or count.`,
      );
  }
  if (vars.factLedger && 'memberContext' in s && s.memberContext)
    throw Error(
      'Evidence planning uses its reviewed ledger; no invented supporting-context table.',
    );
  const memberContext = 'memberContext' in s ? s.memberContext : undefined;
  const contextCopy = memberContext?.map((entry) =>
    'detail' in entry
      ? entry.detail
      : renderSemanticMemberContext(
          entry,
          s.centralSource?.type === 'list' ? s.centralSource.items : [],
          p,
        ),
  );
  if (memberContext) {
    if (
      !['COUNTED_LIST', 'CATEGORY_SET'].includes(p.kind) ||
      s.centralSource?.type !== 'list' ||
      s.missingReasons?.length
    )
      throw Error('Member context requires its complete named central source');
    if (
      memberContext.length !== s.centralSource.items.length ||
      memberContext.some(
        (entry, i) =>
          entry.member !==
          (s.centralSource?.type === 'list' ? s.centralSource.items[i] : undefined),
      )
    )
      throw Error(
        'Member context must bind every exact central member in its original order; no missing, renamed, foreign or invented member',
      );
  }
  if (
    !vars.practicalAuthoring &&
    usesBoundedComparison(p) &&
    s.centralSource?.type === 'table' &&
    s.centralSource.rows.length !== 3
  )
    throw Error(
      'An open-ended fresh comparison needs three complete useful dimensions. Author a complete replacement object; never trim a sealed or explicitly required source.',
    );
  if (
    (p.kind === 'DECISION_RULE' && (s.centralSource || s.calculationRequests)) ||
    (p.kind === 'CALCULATION' && (s.centralSource || s.decisionMap)) ||
    (!['DECISION_RULE', 'CALCULATION'].includes(p.kind) && (s.decisionMap || s.calculationRequests))
  )
    throw Error('Source-only planning cannot add an object from another utility family.');
  if (
    s.missingReasons?.length &&
    (s.centralSource || s.decisionMap || s.calculationRequests?.length)
  )
    throw Error(
      'An unavailable source must report its reason without supplying a contradictory object.',
    );
  const semanticContext =
    semantic && memberContext
      ? semanticContextSchema.parse({
          version: 'semantic-context@1',
          inputs: { topicTitle: p.topicSnapshot.title, notes: p.topicSnapshot.notes },
          entries: memberContext,
        })
      : undefined;
  const semanticTable = semanticContext
    ? compileSemanticContextTable(
        semanticContext,
        s.centralSource?.type === 'list' ? s.centralSource.items : [],
        p.kind,
      )
    : undefined;
  const secondarySources = 'secondarySources' in s ? (s.secondarySources ?? []) : [];
  if (vars.practicalAuthoring) {
    const sources = [
      ...(s.centralSource ? [s.centralSource] : []),
      ...secondarySources.map((s) => s.block),
    ];
    const issues = [
      ...financialMeaningIssues(sources),
      ...practicalInstructionIssues(s.centralSource, p.kind),
    ];
    if (
      p.kind === 'DECISION_RULE' &&
      (!('decisionMap' in s) ||
        s.decisionMap?.version !== 'decision-map@2' ||
        !s.decisionMap.unknownOutcome)
    )
      issues.push(
        'A fresh decision needs an explicit complete source-owned outcome for unknown inputs.',
      );
    if (issues.length)
      throw Error(
        `Incomplete or inconsistent source utility before sealing: ${issues.join('; ')}. Return a complete replacement on the same promise.`,
      );
  }
  const outline =
    vars.practicalAuthoring && 'outline' in s && s.outline
      ? s.outline.map((section) => ({ ...section, blockTypes: ['heading', 'paragraph'] }))
      : [
          {
            heading: memberContext
              ? 'Read the suggested scope and uses'
              : 'Prepare your information',
            points: [],
            blockTypes: ['heading', 'paragraph'],
          },
          { heading: p.topicSnapshot.title, points: [], blockTypes: ['heading', 'paragraph'] },
          {
            heading: 'Apply it to your own records',
            points: [],
            blockTypes: ['heading', 'paragraph'],
          },
        ];
  const secondaryStart = outline.length;
  for (const source of secondarySources)
    outline.push({
      heading: source.name,
      points: ['Explain how this supporting object helps the same reader task.'],
      blockTypes: ['heading', 'paragraph'],
    });
  // The source response has no identity, roles or section indices to forge.
  // All values here are copied from the request or describe code-owned tasks.
  return {
    angle: `Use ${s.centralUtilityName} for the reader task: ${p.topicSnapshot.title}.`,
    keywords: [vars.primaryKeyword, ...vars.secondaryKeywords],
    wordTarget: 800,
    claims: [],
    outline,
    utilityPlan: {
      promiseId: p.id,
      sourceSections: s.missingReasons?.length || p.kind === 'ARTIFACT_OPTIONAL' ? [] : [1],
      ...(s.missingReasons?.length ? { missingReasons: s.missingReasons } : {}),
    },
    contentPackage: {
      version: 'content-package@2',
      ...(vars.practicalAuthoring
        ? { articleWriting: 'WHOLE_ARTICLE' }
        : {
            narrativeOutput: 'plain-slot@35',
            narrativeComposition: 'coherent-draft@1',
          }),
      promiseId: p.id,
      topicInputHash: p.inputHash,
      readerIntent: `Use ${s.centralUtilityName} to address ${p.topicSnapshot.title}.`,
      centralUtilityName: s.centralUtilityName,
      ...(s.centralSource ? { centralSource: { sectionIndex: 1, block: s.centralSource } } : {}),
      ...(s.decisionMap ? { decisionMap: s.decisionMap } : {}),
      ...(semanticContext ? { semanticContext } : {}),
      ...(memberContext
        ? {
            secondarySources: [
              {
                sectionIndex: 0,
                block: semanticTable ?? {
                  type: 'table',
                  columns: [
                    'Member',
                    p.kind === 'CATEGORY_SET' ? 'Example costs' : 'Suggested use',
                  ],
                  rows: memberContext.map((entry, i) => [entry.member, contextCopy![i]!]),
                  caption: 'Optional examples and uses for the complete named set.',
                },
              },
            ],
          }
        : {}),
      ...(secondarySources.length
        ? {
            secondarySources: secondarySources.map((source, index) => ({
              sectionIndex: secondaryStart + index,
              block: source.block,
            })),
          }
        : {}),
      articleSections: vars.practicalAuthoring
        ? outline.map((section, index) => ({
            sectionIndex: index,
            role:
              index === 1 && p.kind !== 'ARTIFACT_OPTIONAL'
                ? 'CENTRAL'
                : index >= secondaryStart
                  ? 'SECONDARY'
                  : index === 0
                    ? 'EXPLANATION'
                    : 'APPLICATION',
            explanationGoal:
              section.points.join(' ') ||
              'Explain how the reader uses this object in the same practical task.',
          }))
        : [
            {
              sectionIndex: 0,
              role: memberContext ? 'SECONDARY' : 'EXPLANATION',
              explanationGoal:
                'Prepare the reader-owned information needed by the exact displayed object.',
            },
            {
              sectionIndex: 1,
              role: p.kind === 'ARTIFACT_OPTIONAL' ? 'EXPLANATION' : 'CENTRAL',
              explanationGoal:
                'Read the complete source object as displayed without repeating its members in prose.',
            },
            {
              sectionIndex: 2,
              role: 'APPLICATION',
              explanationGoal:
                'Apply the displayed object using reader-owned records and keep unknown details open for checking.',
            },
          ],
      creativeRepresentations: compatibleRepresentations(p),
    },
    ...(s.calculationRequests
      ? {
          calculationRequests: vars.practicalAuthoring
            ? s.calculationRequests.map((request) => ({ ...request, sourceSection: 1 }))
            : s.calculationRequests,
        }
      : {}),
  };
}
