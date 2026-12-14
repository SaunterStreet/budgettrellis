import { creativePerformanceSummary } from './performance';
/** V4 adds an idea pool to the existing slot and QA authority, not another safety engine. */
import { getDb } from '@budgettrellis/database';
import { planSlots, noveltyUsage, composeForArchetype } from '../creative-v3';
import { factSheetFor, articleBlocks } from '../creative-state';
import { buildBatchContext } from '../creative-repair';
import {
  recipeById,
  GOLDEN_SEMANTIC_CONTRACTS,
  SEMANTIC_VERSION,
  validateCreativeSemanticReadiness,
  goldenFamily,
  composeGoldenSpec,
  CERTIFIED_RECIPE_IDS,
  DIRECTOR_RECIPE_IDS,
  GRAMMAR_VERSION,
  evaluateCurrentBatch,
  structuralSignature,
  creativeHash,
  validateCreativeSpecMath,
  validateRecipeCapacity,
  renderRecipe,
  renderGoldenSpec,
  type CreativeFactSheet,
  type CreativeSpec,
} from '@budgettrellis/creative-engine';
import {
  fingerprint,
  factDictionary,
  resolveFactCopy,
  DIRECTOR_VALIDATION_VERSION,
  DIRECTOR_PATTERN_HOOKS,
  validateDirectorCandidatePool,
  type DirectionValidationContext,
  type CreativeDirection,
  type DirectorRecipeCapability,
} from './contracts';
import type { CreativeDirectorContext } from './prompts';
/** Cheap deterministic composition, no browser/storage/provider. The same renderer
 * emits these semantic nodes for real PNGs. Canonical ids and derived totals stay separate. */
export function directorRecipeCapabilities(
  facts: CreativeFactSheet | null,
): DirectorRecipeCapability[] {
  return DIRECTOR_RECIPE_IDS.flatMap((id) => {
    const recipe = recipeById(id),
      family = goldenFamily(id);
    const spec = family && facts ? composeGoldenSpec({ family, facts }) : null;
    if (!spec || !family) return [];
    const manifest = renderGoldenSpec(spec).semanticManifest;
    return [
      {
        semantics: GOLDEN_SEMANTIC_CONTRACTS[family],
        recipeId: id,
        archetype: recipe.archetype,
        hook: recipe.hook,
        density: recipe.density,
        headlineChars: recipe.capacity.headlineChars,
        visible: {
          canonicalFacts: [...new Set(manifest.nodes.flatMap((n) => (n.factId ? [n.factId] : [])))],
          derived: manifest.nodes
            .filter(
              (n) => !n.factId && n.value !== undefined && ['TOTAL', 'RESULT'].includes(n.role),
            )
            .map((n) => ({ role: n.role, value: n.value! })),
        },
      },
    ];
  });
}
export function recentCreativeContext(
  rows: readonly { templateKey: string; headline: string; cta: string }[],
) {
  return rows
    .slice(-6)
    .reverse()
    .map((r) => ({
      recipe: r.templateKey,
      headline: r.headline.slice(0, 100),
      cta: r.cta.slice(0, 34),
    }));
}
export async function v4ShadowContext(articleId: string): Promise<CreativeDirectorContext> {
  const db = getDb();
  const article = await db.article.findUniqueOrThrow({ where: { id: articleId } });
  const rows = await db.creative.findMany({ where: { articleId }, orderBy: { createdAt: 'asc' } });
  const batch = buildBatchContext(rows, articleId);
  const history = await noveltyUsage(
    article.projectId,
    batch.active.map((c) => c.id),
  );
  const capabilities = directorRecipeCapabilities(factSheetFor(article));
  return {
    recentCreatives: recentCreativeContext(rows),
    articleIdentity: fingerprint({
      id: article.id,
      title: article.title,
      content: article.content,
    }),
    validationVersion: DIRECTOR_VALIDATION_VERSION + ':' + SEMANTIC_VERSION,
    title: article.title.slice(0, 150),
    angle: article.excerpt.slice(0, 240),
    facts: factDictionary(factSheetFor(article)),
    headings: articleBlocks(article)
      .flatMap((b) => (b.type === 'heading' ? [b.text.slice(0, 100)] : []))
      .slice(0, 8),
    platform: 'Pinterest',
    batch: {
      identity: batch.identity,
      hooks: batch.counts.hooks,
      archetypes: batch.counts.archetypes,
    },
    history: [...history.archetypes]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([composition, uses]) => ({ composition, uses })),
    capabilities: {
      grammarVersion: GRAMMAR_VERSION,
      archetypes: [...new Set(capabilities.map((r) => r.archetype))],
      patterns: Object.keys(DIRECTOR_PATTERN_HOOKS),
      photo: false,
      recipes: capabilities,
    },
    performance: await creativePerformanceSummary(article.projectId),
  };
}
export function assignV4Recipes(input: {
  article: { title: string; content: unknown };
  directions: CreativeDirection[];
  history?: Map<string, number>;
  recipes?: readonly string[];
  count?: number;
  forbiddenContentHashes?: ReadonlySet<string>;
}) {
  const facts = factSheetFor(input.article),
    dictionary = factDictionary(facts),
    count = input.count ?? 6;
  const registry = (input.recipes ?? CERTIFIED_RECIPE_IDS).map(recipeById);
  const fillable = [...new Set(registry.map((r) => r.archetype))].filter(
    (a) =>
      (composeForArchetype(input.article, facts, a) ||
        (facts &&
          registry.some(
            (r) =>
              r.archetype === a &&
              goldenFamily(r.id) &&
              composeGoldenSpec({ family: goldenFamily(r.id)!, facts }),
          ))) &&
      input.directions.some(
        (d) =>
          d.preferredArchetypes.includes(a) &&
          registry.some(
            (r) => r.archetype === a && r.hook === d.hookType && r.density === d.density,
          ),
      ),
  );
  const slots = planSlots({
    article: input.article,
    facts,
    count: fillable.length,
    allowedArchetypes: fillable,
    renderCapabilities: fillable,
    allowRunway: false,
    recentArchetypes: input.history ?? new Map(),
  });
  const pool: { id: string; spec: CreativeSpec; direction: CreativeDirection }[] = [];
  const reasons: string[] = [];
  for (const slot of slots.slots) {
    const directions = input.directions.filter((d) =>
      d.preferredArchetypes.includes(slot.archetype),
    );
    let filled = false;
    for (const direction of directions) {
      const base = composeForArchetype(input.article, facts, slot.archetype);
      if (!base && !registry.some((r) => r.archetype === slot.archetype && goldenFamily(r.id)))
        continue;
      for (const recipe of registry
        .filter(
          (r) =>
            r.archetype === slot.archetype &&
            r.hook === direction.hookType &&
            r.density === direction.density,
        )
        .sort(
          (a, b) =>
            pool.filter((s) => recipeById(s.spec.templateKey).topology === a.topology).length -
            pool.filter((s) => recipeById(s.spec.templateKey).topology === b.topology).length,
        )
        .slice(0, 6)) {
        const headline = resolveFactCopy(direction.headlineTemplate, dictionary);
        const golden = goldenFamily(recipe.id);
        if (golden && facts) {
          const spec = composeGoldenSpec({ family: golden, facts, headline, cta: direction.cta });
          if (!spec) continue;
          const semantic = validateCreativeSemanticReadiness(spec, facts, direction);
          if (semantic.status === 'BLOCKED') {
            reasons.push(...semantic.issues.map((i) => `${direction.id}: ${i.code}: ${i.message}`));
            continue;
          }
          const member = { id: direction.id, spec, direction };
          if (!evaluateCurrentBatch([member]).passed) continue;
          pool.push(member);
          filled = true;
          continue;
        }
        if (!base) continue;

        const sourceItems =
          base.data.items ??
          (recipe.dominant === 'COMPARISON'
            ? base.data.numbers?.map((n) => `${n.value} ${n.label}`)
            : recipe.dominant === 'TIMELINE'
              ? [
                  'Set your first checkpoint',
                  'Review at the halfway point',
                  'Finish the annual plan',
                ]
              : recipe.dominant === 'STEPS'
                ? [
                    'Choose your transfer cadence',
                    'Schedule the savings transfer',
                    'Review and adjust regularly',
                  ]
                : undefined) ??
          articleBlocks(input.article).flatMap((b) => (b.type === 'list' ? b.items : []));
        const fittedItems =
          recipe.dominant === 'CHECKLIST' && sourceItems.some((item) => item.length > 40)
            ? [
                'Choose your savings cadence',
                'Set the transfer amount',
                'Schedule it for payday',
                'Review after each transfer',
              ]
            : sourceItems;
        const strategies = {
          NUMBER: 'CODE_BIG_NUMBER',
          QUESTION: 'CODE_HEADLINE',
          STEPS: 'CODE_STEP_PLAN',
          CHECKLIST: 'CODE_CHECKLIST',
          COMPARISON: 'CODE_COMPARISON',
          STATS: 'CODE_BIG_NUMBER',
          TIMELINE: 'CODE_CHART',
          PROGRESS: 'CODE_CHART',
          EQUATION: 'CODE_BIG_NUMBER',
          DECISION: 'CODE_COMPARISON',
        };
        const data = {
          ...base.data,
          visualStrategy: strategies[recipe.dominant],
          caption: base.data.caption || base.subtitle || 'A repeatable savings routine',
          recipeId: recipe.id,
          grammarVersion: GRAMMAR_VERSION,
          items: recipe.capacity.items[0] ? fittedItems.slice(0, recipe.capacity.items[0]) : [],
        };
        const spec: CreativeSpec = {
          ...base,
          family: recipe.family,
          hookType: recipe.hook,
          templateKey: recipe.id,
          layout: recipe.id,
          headline,
          cta: direction.cta,
          data,
        };
        if (validateRecipeCapacity(recipe, spec).length) continue;
        try {
          renderRecipe(recipe, spec);
        } catch {
          continue;
        }
        if (validateCreativeSpecMath(spec, facts).status !== 'PASS') continue;
        const member = { id: direction.id, spec, direction };
        if (!evaluateCurrentBatch([member]).passed) continue;
        pool.push(member);
        filled = true;
      }
    }
    if (!filled) reasons.push(`NO_COMPATIBLE_RECIPE: ${slot.archetype} after bounded assignment`);
  }
  // Slot order expresses novelty preferences, never a hard history constraint.
  // Search a small ephemeral pool against the SAME current-batch QA. A greedy
  // first six can be unsatisfiable even when another certified set is valid.
  const richness = new Map(
    pool.map((c) => {
      const semantic = validateCreativeSemanticReadiness(c.spec, facts, c.direction);
      const nodes = semantic.manifest?.nodes ?? [];
      const canonical = new Set(nodes.flatMap((n) => (n.factId ? [n.factId] : []))).size;
      const derived = nodes.some(
        (n) => ['TOTAL', 'RESULT'].includes(n.role) && n.value !== undefined,
      )
        ? 1
        : 0;
      return [c.id, Math.min(2, canonical + derived)];
    }),
  );
  // Soft information preference only: truth/diversity gates still decide acceptance.
  // This avoids choosing a generic zero-value checklist over a useful compatible ledger.
  pool.sort((a, b) => (richness.get(b.id) ?? 0) - (richness.get(a.id) ?? 0));
  let explored = 0;
  let best: typeof pool = [];
  const search = (offset: number, chosen: typeof pool): typeof pool | null => {
    if (++explored > 3000) return null;
    if (chosen.length > best.length) best = chosen;
    if (chosen.length === count) return chosen;
    for (let i = offset; i < pool.length; i++) {
      const candidate = pool[i]!;
      if (input.forbiddenContentHashes?.has(creativeHash(candidate.spec))) continue;
      const archetype = structuralSignature(candidate.spec).compositionArchetype;
      if (
        chosen.some(
          (c) =>
            c.id === candidate.id || structuralSignature(c.spec).compositionArchetype === archetype,
        )
      )
        continue;
      const next = [...chosen, candidate];
      if (!evaluateCurrentBatch(next).passed) continue;
      const complete = search(i + 1, next);
      if (complete) return complete;
      if (explored >= 3000) break;
    }
    return null;
  };
  const selected = search(0, []) ?? best;
  return {
    explored,
    candidateHashes: [...new Set(pool.map((c) => creativeHash(c.spec)))],
    complete: selected.length === count,
    selected,
    alternates: pool
      .filter(
        (c) =>
          !selected.some((s) => s.id === c.id) &&
          !input.forbiddenContentHashes?.has(creativeHash(c.spec)),
      )
      .sort(
        (a, b) =>
          Number(selected.some((s) => s.spec.templateKey === a.spec.templateKey)) -
          Number(selected.some((s) => s.spec.templateKey === b.spec.templateKey)),
      )
      .slice(0, 4),
    reasons:
      selected.length < count
        ? [
            'BATCH_INCOMPLETE',
            `Only ${selected.length}/${count} distinct certified candidates remain after capacity, exact-identity and batch checks (${explored} search nodes).`,
            ...reasons,
          ]
        : [],
    qa: evaluateCurrentBatch(selected),
  };
}

/** Accept a proposal only when strict survivors supply a valid final batch.
 * Pool alternatives may share a hook; selected members still obey unchanged QA.
 */
export function validateDirectorProposal(
  value: unknown,
  context: DirectionValidationContext,
  article: { title: string; content: unknown },
) {
  const pool = validateDirectorCandidatePool(value, context);
  const plan = assignV4Recipes({ article, directions: pool.directions, count: 6 });
  if (
    !plan.complete ||
    !plan.qa.passed ||
    new Set(plan.selected.map((c) => c.direction.hookType)).size < 4
  )
    throw new Error('DIRECTOR_INVALID_OUTPUT: no complete diverse six-member plan');
  return pool;
}
