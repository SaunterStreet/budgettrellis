import { directionSchema, type CreativeDirection } from './contracts';
/** Recipe adaptation only; V3.1 remains the replacement validator and committer. */
import {
  CERTIFIED_RECIPE_IDS,
  goldenFamily,
  composeGoldenSpec,
  recipeById,
  structuralSignature,
  renderGoldenSpec,
  GOLDEN_SEMANTIC_CONTRACTS,
  validateRecipeCapacity,
  type CreativeSpec,
} from '@budgettrellis/creative-engine';
export function recipeReworkAlternatives(
  specs: readonly CreativeSpec[],
  recipeIds: readonly string[] = CERTIFIED_RECIPE_IDS,
): CreativeSpec[] {
  const recipes = recipeIds.map(recipeById);
  return specs.flatMap((spec) =>
    recipes
      .filter(
        (r) =>
          r.archetype === structuralSignature(spec).compositionArchetype &&
          r.hook === spec.hookType,
      )
      .slice(0, 6)
      .flatMap((r) => {
        const candidate: CreativeSpec = {
          ...spec,
          templateKey: r.id,
          layout: r.id,
          family: r.family,
          data: {
            ...spec.data,
            recipeId: r.id,
            grammarVersion: r.grammarVersion,
            caption: spec.data.caption || spec.subtitle,
            items: r.capacity.items[0] ? spec.data.items : [],
          },
        };
        return validateRecipeCapacity(r, candidate).length ? [] : [candidate];
      }),
  );
}

/** Candidate composition adapter only. V3.1 still scores, renders and accepts.
 * A V4 parent cannot silently fall through to an unreviewed legacy composition. */
export function goldenReworkCandidates(
  parent: CreativeSpec,
  mode: import('../creative-lifecycle').ReworkMode,
  facts: import('@budgettrellis/creative-engine').CreativeFactSheet | null,
  recipeIds: readonly string[] = CERTIFIED_RECIPE_IDS,
  targets: readonly string[] = [],
): CreativeSpec[] {
  if (!facts) return [];
  return recipeIds.slice(0, 100).flatMap((id) => {
    const family = goldenFamily(id);
    if (!family) return [];
    const recipe = recipeById(id);
    if ((mode === 'LAYOUT' || mode === 'VISUAL') && recipe.hook !== parent.hookType) return [];
    const spec = composeGoldenSpec({
      family,
      facts,
      ...(mode === 'LAYOUT' || mode === 'VISUAL'
        ? {
            headline: parent.headline,
            ...(!targets.includes('CTA_TOO_WEAK') ? { cta: parent.cta } : {}),
          }
        : {}),
      context: parent.data.golden?.context ?? 'savings',
    });
    return spec ? [spec] : [];
  });
}

/** A changed mechanism needs a new truthful promise, not the parent's incompatible
 * intent pasted over another recipe. COPY/LAYOUT preserve the existing promise. */
export function replacementDirection(
  old: unknown,
  spec: CreativeSpec,
  mode: import('../creative-lifecycle').ReworkMode,
): unknown {
  const family = goldenFamily(spec.templateKey),
    parsed = directionSchema.safeParse(old);
  if (!family || !parsed.success) return old;
  const recipe = recipeById(spec.templateKey),
    base = parsed.data;
  if (mode !== 'HOOK' && mode !== 'FULL_REWORK')
    return {
      ...base,
      cta: spec.cta,
      preferredArchetypes: [recipe.archetype],
      density: recipe.density,
    };
  const contract = GOLDEN_SEMANTIC_CONTRACTS[family]!;
  const manifest = renderGoldenSpec(spec).semanticManifest;
  const factIds = [...new Set(manifest.nodes.flatMap((n) => (n.factId ? [n.factId] : [])))];
  const kind = contract.kinds[0]!;
  const pattern: Record<string, CreativeDirection['informationPattern']> = {
    EDITORIAL: 'editorial',
    PROCESS: 'sequence',
    REFERENCE: 'reference',
    COMPARISON: 'comparison',
    DECISION: 'decision',
    PROGRESS: 'progress',
    BREAKDOWN: 'breakdown',
    EQUATION: 'equation',
    CHECKLIST: 'checklist',
  };
  return {
    ...base,
    id: 'repair_' + family.toLowerCase(),
    hookType: spec.hookType,
    creativeIntent: 'Present a grounded ' + kind.toLowerCase() + ' for the article saving goal',
    informationPattern: pattern[kind],
    headlineTemplate: spec.headline,
    cta: spec.cta,
    supportingFactIds: factIds.length ? factIds : contract.requiredFacts.slice(0, 4),
    promise: {
      kind,
      cadence: contract.cadences[0],
      factIds,
      ...(kind === 'PROGRESS' ? { progress: 'ILLUSTRATIVE' } : {}),
    },
    preferredArchetypes: [recipe.archetype],
    density: recipe.density,
  };
}
