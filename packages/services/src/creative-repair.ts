import { directionSchema } from './v4/contracts';
import { repairObjective, validateRepairObjective, repairInformation } from './repair-objective';
import {
  recipeReworkAlternatives,
  goldenReworkCandidates,
  replacementDirection,
} from './v4/recipe-rework';
/** V3.1 deterministic planning. No DB, provider, browser or storage calls. */
import { createHash } from 'node:crypto';
import { tokenSimilarity } from '@budgettrellis/shared';
import {
  composeGoldenSpec,
  validateCreativeSemanticReadiness,
  goldenFamily,
  recipeById,
  validateRecipeCapacity,
  BATCH_CLASS_CAP,
  creativeHash,
  evaluateCurrentBatch,
  structuralSignature,
  validateCreativeSpecMath,
  V3_SIMILARITY_THRESHOLDS as limits,
  type BatchMember,
  type CreativeSpec,
  type HookType,
  type CreativeFactSheet,
} from '@budgettrellis/creative-engine';
import { currentCreativeBatch } from './creative-state';
import { composeForArchetype, fillableArchetypes } from './creative-v3';
import type { ReworkMode } from './creative-lifecycle';

export const REWORK_ATTEMPTS = 6;
export interface RepairRow {
  id: string;
  articleId: string | null;
  status: string;
  generationMeta: unknown;
  family: string;
  hookType: string;
  templateKey: string;
  layout: string;
  headline: string;
  subtitle: string;
  cta: string;
  data: unknown;
}
export interface BatchContext {
  articleId: string;
  batchSeq: number;
  batchId: string | null;
  identity: string;
  expectedCount: number;
  active: (BatchMember & {
    status: string;
    parentId: string | null;
    mathStatus: string;
    renderStatus: boolean;
    archetype: string;
    visualStrategy: string;
    visualMode: string;
    structuralSignature: ReturnType<typeof structuralSignature>;
  })[];
  counts: Record<
    'hooks' | 'families' | 'templates' | 'archetypes' | 'strategies',
    Record<string, number>
  >;
  qa: ReturnType<typeof evaluateCurrentBatch>;
  deficits: Record<string, number>;
  historicalNovelty: Record<string, number>;
}
const metaOf = (value: unknown) => (value ?? {}) as Record<string, unknown>;
const count = (values: string[]) =>
  values.reduce<Record<string, number>>((out, value) => {
    out[value] = (out[value] ?? 0) + 1;
    return out;
  }, {});
export function contextFromMembers(
  articleId: string,
  batchSeq: number,
  batchId: string | null,
  members: Omit<
    BatchContext['active'][number],
    'archetype' | 'visualStrategy' | 'visualMode' | 'structuralSignature'
  >[],
  historicalNovelty: Record<string, number> = {},
  expectedCount = members.length,
): BatchContext {
  const active = members.map((c) => ({
    ...c,
    structuralSignature: structuralSignature(c.spec),
    archetype: structuralSignature(c.spec).compositionArchetype,
    visualStrategy: String(
      c.spec.data.visualStrategy ?? metaOf(c.generationMeta)['visualStrategy'] ?? '',
    ),
    visualMode: String(c.spec.data.visualMode ?? metaOf(c.generationMeta)['visualMode'] ?? 'CODE'),
  }));
  const counts = {
    hooks: count(active.map((c) => c.spec.hookType)),
    families: count(active.map((c) => c.spec.family)),
    templates: count(active.map((c) => c.spec.templateKey)),
    archetypes: count(active.map((c) => structuralSignature(c.spec).compositionArchetype)),
    strategies: count(
      active.map((c) =>
        String(c.spec.data.visualStrategy ?? metaOf(c.generationMeta)['visualStrategy'] ?? ''),
      ),
    ),
  };
  const qa = evaluateCurrentBatch(active);
  const deficits: Record<string, number> = {};
  if (active.length !== expectedCount)
    deficits.BATCH_INCOMPLETE = Math.abs(expectedCount - active.length);
  for (const c of active) if (c.mathStatus === 'BLOCKED') deficits[`MATH:${c.id}`] = 1;
  for (const dimension of ['hooks', 'families', 'templates', 'strategies'] as const)
    for (const [key, n] of Object.entries(counts[dimension]))
      if (key && active.length >= 4 && n > BATCH_CLASS_CAP)
        deficits[`${dimension}:${key}`] = n - BATCH_CLASS_CAP;
  // One slot per archetype is the V3 planning invariant (QA caps remain unchanged).
  for (const [key, n] of Object.entries(counts.archetypes))
    if (n > 1) deficits[`archetypes:${key}`] = n - 1;
  for (const pair of qa.pairs) {
    const key = [pair.a, pair.b].sort().join(':');
    if (pair.structural >= limits.sameBatchStructuralBlock) deficits[`STRUCT:${key}`] = 1;
    if ((pair.perceptual ?? 0) >= limits.sameBatchPerceptualBlock) deficits[`VIS:${key}`] = 1;
  }
  // Remaining authoritative QA messages include semantic/CTA/variety rules.
  for (const v of qa.violations)
    if (
      v.startsWith('headlines too similar') ||
      v.startsWith('all creatives') ||
      v.startsWith('only ')
    )
      deficits[`QA:${v}`] = 1;
  const identity = createHash('sha256')
    .update(
      JSON.stringify([
        articleId,
        batchSeq,
        batchId,
        active
          .map((c) => [c.id, c.status, creativeHash(c.spec), c.generationMeta])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      ]),
    )
    .digest('hex');
  return {
    articleId,
    batchSeq,
    batchId,
    identity,
    active,
    counts,
    qa,
    deficits,
    historicalNovelty,
    expectedCount,
  };
}
export function buildBatchContext(
  rows: readonly RepairRow[],
  articleId: string,
  historicalNovelty: Record<string, number> = {},
): BatchContext {
  const { batchSeq, creatives } = currentCreativeBatch(rows, articleId);
  return contextFromMembers(
    articleId,
    batchSeq,
    String(metaOf(creatives[0]?.generationMeta)['batchId'] ?? '') || null,
    creatives.map((c) => {
      const meta = metaOf(c.generationMeta);
      return {
        id: c.id,
        status: c.status,
        parentId: String(meta['parentCreativeId'] ?? '') || null,
        mathStatus: String((meta['mathGuard'] as { status?: string })?.status ?? 'UNKNOWN'),
        renderStatus: (meta['renderQa'] as { passed?: boolean })?.passed === true,
        generationMeta: c.generationMeta,
        spec: {
          family: c.family as CreativeSpec['family'],
          hookType: c.hookType as HookType,
          templateKey: c.templateKey,
          layout: c.layout,
          headline: c.headline,
          subtitle: c.subtitle,
          cta: c.cta,
          data: (c.data ?? {}) as CreativeSpec['data'],
          palette: String(meta['palette'] ?? 'sage'),
        },
      };
    }),
    historicalNovelty,
    Math.max(
      creatives.length,
      rows.filter(
        (c) =>
          c.articleId === articleId &&
          Number(metaOf(c.generationMeta)['batchSeq'] ?? 0) === batchSeq &&
          !metaOf(c.generationMeta)['parentCreativeId'],
      ).length,
    ),
  );
}
export function violationScore(context: BatchContext): number {
  return Object.entries(context.deficits).reduce(
    (sum, [k, n]) =>
      sum +
      n *
        (k.startsWith('VIS:') ||
        k.startsWith('STRUCT:') ||
        k.startsWith('MATH:') ||
        k === 'BATCH_INCOMPLETE'
          ? 1000
          : k.startsWith('archetypes:')
            ? 500
            : k.startsWith('QA:')
              ? 100
              : 300),
    0,
  );
}
export interface ReworkConstraintPlan {
  creativeId: string;
  mode: ReworkMode;
  reasons: string[];
  forbiddenHooks: string[];
  preferredHooks: HookType[];
  forbiddenArchetypes: string[];
  preferredArchetypes: string[];
  forbiddenTemplates: string[];
}
const hooks: HookType[] = [
  'QUESTION',
  'LIST',
  'COMPARISON',
  'HOW_TO',
  'BENEFIT',
  'PROBLEM',
  'WARNING',
  'CURIOSITY',
  'NUMBER',
  'CHALLENGE',
];
export function reworkConstraintPlan(
  context: BatchContext,
  id: string,
  mode: ReworkMode,
): ReworkConstraintPlan {
  const parent = context.active.find((c) => c.id === id);
  if (!parent) throw new Error('STALE_STATE: parent is not an active batch member');
  return {
    creativeId: id,
    mode,
    reasons: Object.keys(context.deficits).filter(
      (k) =>
        k.includes(id) ||
        k.endsWith(':' + parent.spec.hookType) ||
        k.endsWith(':' + parent.spec.family) ||
        k.endsWith(':' + structuralSignature(parent.spec).compositionArchetype),
    ),
    forbiddenHooks:
      mode === 'HOOK'
        ? [
            ...new Set([
              parent.spec.hookType,
              ...Object.entries(context.counts.hooks)
                .filter(([, n]) => n >= BATCH_CLASS_CAP)
                .map(([h]) => h),
            ]),
          ]
        : [],
    preferredHooks: [...hooks].sort(
      (a, b) => (context.counts.hooks[a] ?? 0) - (context.counts.hooks[b] ?? 0),
    ),
    forbiddenArchetypes: Object.entries(context.counts.archetypes)
      .filter(([, n]) => n > 1)
      .map(([a]) => a),
    preferredArchetypes: Object.keys(mechanismHook).filter((a) => !context.counts.archetypes[a]),
    forbiddenTemplates: mode === 'HOOK' ? [parent.spec.templateKey] : [],
  };
}
const mechanismHook: Record<string, HookType> = {
  QUESTION_CARD: 'QUESTION',
  CHECKLIST: 'LIST',
  CADENCE_COMPARISON: 'COMPARISON',
  STEP_SEQUENCE: 'HOW_TO',
  CALENDAR: 'CHALLENGE',
  CHALLENGE_BOARD: 'CHALLENGE',
  PROGRESS_TRACKER: 'CHALLENGE',
  HERO_NUMBER: 'NUMBER',
  HERO_CARD_ROW: 'NUMBER',
  STAT_GRID: 'NUMBER',
  CALCULATOR_CARD: 'NUMBER',
  PAYCHECK_CARD: 'NUMBER',
  PROGRESS_METER: 'NUMBER',
  TIMELINE_BARS: 'NUMBER',
};
export function afterReplacement(
  context: BatchContext,
  id: string,
  spec: CreativeSpec,
  perceptual?: unknown,
): BatchContext {
  return contextFromMembers(
    context.articleId,
    context.batchSeq,
    context.batchId,
    context.active.map((c) =>
      c.id !== id
        ? c
        : {
            ...c,
            spec,
            mathStatus: 'PASS',
            renderStatus: !!perceptual,
            generationMeta: { visualStrategy: spec.data.visualStrategy, renderQa: { perceptual } },
          },
    ),
    context.historicalNovelty,
    context.expectedCount,
  );
}
export function validateReplacement(
  context: BatchContext,
  id: string,
  mode: ReworkMode,
  spec: CreativeSpec,
  facts: CreativeFactSheet | null,
  perceptual?: unknown,
) {
  const reasons: string[] = [];
  const parent = context.active.find((c) => c.id === id);
  if (!parent) return { ok: false, reasons: ['STALE_STATE: parent not active'], after: context };
  const plan = reworkConstraintPlan(context, id, mode),
    sig = structuralSignature(spec),
    oldSig = structuralSignature(parent.spec);
  if (spec.headline.length < 12 || spec.headline.length > 70) reasons.push('headline bounds');
  if (validateCreativeSpecMath(spec, facts).status !== 'PASS') reasons.push('MATH_BLOCKED');
  const candidateDirection = replacementDirection(
    metaOf(parent.generationMeta)['direction'],
    spec,
    mode,
  );
  if (
    goldenFamily(spec.templateKey) &&
    candidateDirection &&
    !directionSchema.safeParse(candidateDirection).success
  )
    reasons.push('INVALID_REPAIR_INTENT');
  const semantic = validateCreativeSemanticReadiness(spec, facts, candidateDirection);
  if (semantic.applicable && semantic.status === 'BLOCKED')
    reasons.push(...semantic.issues.map((i) => `${i.code}: ${i.message}`));
  if (goldenFamily(spec.templateKey))
    reasons.push(...validateRecipeCapacity(recipeById(spec.templateKey), spec));
  if (mode === 'HOOK') {
    if (plan.forbiddenHooks.includes(spec.hookType)) reasons.push('hook unchanged or exceeds cap');
    if (plan.forbiddenTemplates.includes(spec.templateKey))
      reasons.push('parent template forbidden');
    if (sig.signatureHash === oldSig.signatureHash) reasons.push('parent geometry unchanged');
    if (plan.forbiddenArchetypes.includes(sig.compositionArchetype))
      reasons.push('duplicated archetype forbidden');
    if (
      (goldenFamily(spec.templateKey)
        ? recipeById(spec.templateKey).hook
        : mechanismHook[sig.compositionArchetype]) !== spec.hookType
    )
      reasons.push('hook mechanism does not match resolved grammar');
    if (spec.hookType === 'QUESTION' && !/\?/.test(spec.headline))
      reasons.push('question hook must ask a question');
    if (
      spec.hookType === 'LIST' &&
      goldenFamily(spec.templateKey) !== 'RECEIPT_BREAKDOWN' &&
      !/\b(things|steps|checklist|before|check)\b/i.test(spec.headline)
    )
      reasons.push('list hook lacks actionable list framing');
  }
  if (
    mode === 'LAYOUT' &&
    (sig.signatureHash === oldSig.signatureHash ||
      sig.compositionArchetype === oldSig.compositionArchetype)
  )
    reasons.push('layout geometry/archetype unchanged');
  if (
    mode === 'COPY' &&
    (tokenSimilarity(
      spec.headline.toLowerCase().replace(/[^a-z0-9 ]/g, ''),
      parent.spec.headline.toLowerCase().replace(/[^a-z0-9 ]/g, ''),
    ) >= 0.95 ||
      sig.compositionArchetype !== oldSig.compositionArchetype ||
      spec.hookType !== parent.spec.hookType)
  )
    reasons.push('COPY must change wording and preserve hook/composition');
  if (
    mode === 'VISUAL' &&
    sig.signatureHash === oldSig.signatureHash &&
    spec.data.backgroundImage === parent.spec.data.backgroundImage
  )
    reasons.push('visual geometry/image unchanged; metadata is not a treatment');
  if (
    mode === 'VISUAL' &&
    String(spec.data.visualMode ?? 'CODE') ===
      String(
        parent.spec.data.visualMode ?? metaOf(parent.generationMeta)['visualMode'] ?? 'CODE',
      ) &&
    spec.data.visualStrategy === parent.spec.data.visualStrategy
  )
    reasons.push('visual treatment unchanged');
  if (mode === 'FULL_REWORK' && creativeHash(spec) === creativeHash(parent.spec))
    reasons.push('FULL_REWORK unchanged artifact');
  reasons.push(
    ...validateRepairObjective(repairObjective(mode, parent.generationMeta), parent.spec, spec),
  );
  const after = afterReplacement(context, id, spec, perceptual);
  for (const p of after.qa.pairs.filter((p) => p.a === id || p.b === id)) {
    if (p.structural >= limits.sameBatchStructuralBlock)
      reasons.push('candidate structurally duplicates current peer');
    if ((p.perceptual ?? 0) >= limits.sameBatchPerceptualBlock)
      reasons.push('candidate perceptually duplicates current peer');
    if (p.semantic >= limits.semanticBlock)
      reasons.push('candidate semantically duplicates current peer');
  }
  for (const [key, n] of Object.entries(after.deficits))
    if (n > (context.deficits[key] ?? 0)) reasons.push(`new/worse hard constraint: ${key}`);
  const beforeScore = violationScore(context),
    afterScore = violationScore(after);
  if ((mode === 'HOOK' || mode === 'FULL_REWORK') && beforeScore > 0 && afterScore >= beforeScore)
    reasons.push('replacement does not improve hard violations');
  if (mode === 'FULL_REWORK' && beforeScore === 0)
    reasons.push('FULL_REWORK requires a hard-violation improvement');
  if (
    mode === 'HOOK' &&
    (context.counts.hooks[parent.spec.hookType] ?? 0) > BATCH_CLASS_CAP &&
    (after.counts.hooks[parent.spec.hookType] ?? 0) >=
      (context.counts.hooks[parent.spec.hookType] ?? 0)
  )
    reasons.push('target hook excess not reduced');
  return { ok: reasons.length === 0, reasons, after };
}
export type RepairArticle = { title: string; slug?: string; excerpt?: string; content: unknown };
export function replacementCandidates(
  context: BatchContext,
  id: string,
  mode: ReworkMode,
  article: RepairArticle,
  facts: CreativeFactSheet | null,
  recipeIds?: readonly string[],
) {
  const parent = context.active.find((c) => c.id === id);
  if (!parent) return [];
  const candidates: CreativeSpec[] = [];
  const direction = directionSchema.safeParse(metaOf(parent.generationMeta)['direction']);
  const copyCta = (proposed: string) => {
    const valid = (text: string) => text.length >= 5 && text.length <= 34;
    return valid(proposed)
      ? proposed
      : direction.success && valid(direction.data.cta)
        ? direction.data.cta
        : parent.spec.cta;
  };
  if (mode === 'COPY') {
    if (parent.spec.data.golden && facts) {
      const family = goldenFamily(parent.spec.templateKey)!;
      const alternative = composeGoldenSpec({
        family,
        facts,
        context: parent.spec.data.golden.context,
      });
      if (alternative)
        candidates.push({
          ...parent.spec,
          headline: alternative.headline,
          cta: copyCta(alternative.cta),
        });
    } else {
      const alternative = composeForArchetype(
        article,
        facts,
        structuralSignature(parent.spec).compositionArchetype,
      );
      if (alternative)
        candidates.push({
          ...parent.spec,
          headline: alternative.headline,
          cta: copyCta(alternative.cta),
        });
    }
  } else {
    for (const archetype of fillableArchetypes(article, facts, { includePhoto: false })) {
      const spec = composeForArchetype(article, facts, archetype);
      if (!spec) continue;
      spec.hookType = mechanismHook[archetype] ?? spec.hookType;
      spec.data = {
        ...spec.data,
        visualMode: 'CODE',
        visualStrategy:
          archetype === 'CHECKLIST'
            ? 'CODE_CHECKLIST'
            : archetype === 'CADENCE_COMPARISON'
              ? 'CODE_COMPARISON'
              : archetype === 'STEP_SEQUENCE'
                ? 'CODE_STEP_PLAN'
                : archetype === 'QUESTION_CARD'
                  ? 'CODE_HEADLINE'
                  : [
                        'CALENDAR',
                        'CHALLENGE_BOARD',
                        'PROGRESS_TRACKER',
                        'PROGRESS_METER',
                        'TIMELINE_BARS',
                      ].includes(archetype)
                    ? 'CODE_CHART'
                    : 'CODE_BIG_NUMBER',
      };
      if (mode === 'LAYOUT' || mode === 'VISUAL') {
        spec.headline = parent.spec.headline;
        spec.subtitle = parent.spec.subtitle;
        spec.cta = parent.spec.cta;
        spec.hookType = parent.spec.hookType;
      }
      candidates.push(spec);
    }
  }
  if (parent.spec.data.grammarVersion === 'layout-grammar@v4' && mode !== 'COPY') {
    const adapted = parent.spec.data.golden
      ? goldenReworkCandidates(
          parent.spec,
          mode,
          facts,
          recipeIds,
          repairObjective(mode, parent.generationMeta).reasonCodes,
        )
      : recipeReworkAlternatives(candidates, recipeIds);
    candidates.splice(0, candidates.length, ...adapted);
  }
  return candidates
    .map((spec) => ({ spec, validation: validateReplacement(context, id, mode, spec, facts) }))
    .sort(
      (a, b) =>
        Number(b.validation.ok) - Number(a.validation.ok) ||
        violationScore(a.validation.after) - violationScore(b.validation.after) ||
        (repairObjective(mode, parent.generationMeta).reasonCodes.some(
          (r) => r === 'LOW_INFORMATION_VALUE' || r === 'TOO_SPARSE',
        )
          ? repairInformation(b.spec).length - repairInformation(a.spec).length
          : 0) ||
        (context.counts.archetypes[structuralSignature(a.spec).compositionArchetype] ?? 0) -
          (context.counts.archetypes[structuralSignature(b.spec).compositionArchetype] ?? 0) ||
        (context.counts.hooks[a.spec.hookType] ?? 0) -
          (context.counts.hooks[b.spec.hookType] ?? 0) ||
        (context.counts.templates[a.spec.templateKey] ?? 0) -
          (context.counts.templates[b.spec.templateKey] ?? 0) ||
        (context.historicalNovelty[structuralSignature(a.spec).compositionArchetype] ?? 0) -
          (context.historicalNovelty[structuralSignature(b.spec).compositionArchetype] ?? 0) ||
        a.spec.templateKey.localeCompare(b.spec.templateKey),
    );
}
export interface BatchRepairPlan {
  passed: boolean;
  satisfied: boolean;
  batchSeq: number;
  batchId: string | null;
  identity: string;
  current: BatchContext['counts'];
  violations: string[];
  deficits: Record<string, number>;
  keep: string[];
  repairs: (ReworkConstraintPlan & {
    spec: CreativeSpec;
    selectedHook: string;
    selectedArchetype: string;
  })[];
  expected: BatchContext['counts'];
  expectedViolations: string[];
  explored: number;
  limitations: string[];
}
/** Breadth by replacement count: minimum among the bounded deterministic CODE pool. */
export function planBatchRepair(
  context: BatchContext,
  article: RepairArticle,
  facts: CreativeFactSheet | null,
): BatchRepairPlan {
  let explored = 0;
  const limit = 3000;
  type Step = BatchRepairPlan['repairs'][number];
  let solution: { context: BatchContext; steps: Step[] } | null = null;
  const search = (ctx: BatchContext, steps: Step[], remaining: number): boolean => {
    if (!Object.keys(ctx.deficits).length && ctx.qa.passed) {
      solution = { context: ctx, steps };
      return true;
    }
    if (ctx.deficits.BATCH_INCOMPLETE || !remaining || explored >= limit) return false;
    const targets = [...ctx.active]
      .filter((c) => !steps.some((s) => s.creativeId === c.id))
      .sort(
        (a, b) =>
          reworkConstraintPlan(context, b.id, 'HOOK').reasons.length -
            reworkConstraintPlan(context, a.id, 'HOOK').reasons.length || a.id.localeCompare(b.id),
      );
    for (const parent of targets)
      for (const candidate of replacementCandidates(ctx, parent.id, 'HOOK', article, facts)
        .filter((c) => c.validation.ok)
        .slice(0, REWORK_ATTEMPTS)) {
        if (++explored > limit) return false;
        const step = {
          ...reworkConstraintPlan(ctx, parent.id, 'HOOK'),
          spec: candidate.spec,
          selectedHook: candidate.spec.hookType,
          selectedArchetype: structuralSignature(candidate.spec).compositionArchetype,
        };
        if (search(candidate.validation.after, [...steps, step], remaining - 1)) return true;
      }
    return false;
  };
  for (let n = 0; n <= Math.min(3, context.active.length) && explored < limit; n++)
    if (search(context, [], n)) break;
  const found = solution as { context: BatchContext; steps: Step[] } | null;
  return {
    passed: context.qa.passed,
    satisfied: !!found,
    batchSeq: context.batchSeq,
    batchId: context.batchId,
    identity: context.identity,
    current: context.counts,
    violations: context.qa.violations,
    deficits: context.deficits,
    keep: context.active
      .filter((c) => !found?.steps.some((s) => s.creativeId === c.id))
      .map((c) => c.id),
    repairs: found?.steps ?? [],
    expected: found?.context.counts ?? context.counts,
    expectedViolations: found?.context.qa.violations ?? context.qa.violations,
    explored,
    limitations: [
      'Preview predicts math/SEM/STRUCT/caps; actual render/VIS must pass before commit.',
      ...(found
        ? []
        : [
            'REWORK_UNSATISFIED: bounded CODE pool (3 replacements / 3000 search nodes) found no complete solution.',
          ]),
    ],
  };
}
