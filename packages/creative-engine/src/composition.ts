import { ARTIFACT_TEMPLATE, renderArtifactSource } from './artifact/spec';
import { validateArtifact, type ArtifactArticle, type VisualArtifact } from './artifact/model';
import type { CreativeSpec } from './types';
import { recipeById, materialRegions, recipeGeometrySimilarity, type Region } from './v4/grammar';
import { renderConceptSpec } from './v4/concept/renderer';

/** Wrapped so signature derivation failures read as structure errors. */
function renderConceptSpecForSignature(spec: Parameters<typeof structuralSignature>[0]) {
  return renderConceptSpec(spec as never);
}
/**
 * V3 composition taxonomy (business loop → creative engine V3).
 *
 * An archetype exists ONLY if it maps to a genuinely distinct RENDERING
 * GRAMMAR — a structural contract (dominant object, information topology,
 * number placement, headline zone, reading flow, image usage, region
 * pattern). Two names that render the same geometry are NOT two archetypes;
 * conversely one old family may span several archetypes.
 *
 * The structural signature (Part 3) is derived from the RESOLVED spec
 * (template layout + data shape) and drives same-batch structural
 * similarity; the perceptual layer (renderer) covers actual pixels.
 */

// ---------------------------------------------------------------------------
// Grammar + registry
// ---------------------------------------------------------------------------

export interface CompositionGrammar {
  /** What the eye lands on first. */
  dominantObject:
    | 'number'
    | 'question'
    | 'list'
    | 'photo'
    | 'table'
    | 'ledger'
    | 'chart'
    | 'contrast'
    | 'illustration'
    | 'statement';
  /** How regions are organized on the canvas. */
  topology:
    | 'single-hero'
    | 'hero-card-row'
    | 'split-2'
    | 'grid'
    | 'rows'
    | 'path'
    | 'stack'
    | 'overlay'
    | 'meter';
  /** Where the key financial number lives. */
  numberPlacement:
    | 'center-dominant'
    | 'card-row'
    | 'inline'
    | 'scale-pans'
    | 'equation'
    | 'table-cells'
    | 'bar-end'
    | 'none';
  headlineZone: 'top' | 'center' | 'overlay-top' | 'left-panel';
  readingFlow: 'top-down' | 'left-right' | 'center-out' | 'zigzag' | 'ascending';
  imageUsage: 'none' | 'background' | 'half' | 'scene';
}

export interface CompositionDefinition {
  archetype: string;
  grammar: CompositionGrammar;
  /** Layouts (template key suffixes) that render this grammar. */
  layouts: string[];
  description: string;
}

export const COMPOSITIONS: CompositionDefinition[] = [
  {
    archetype: 'HERO_NUMBER',
    grammar: {
      dominantObject: 'number',
      topology: 'single-hero',
      numberPlacement: 'center-dominant',
      headlineZone: 'top',
      readingFlow: 'center-out',
      imageUsage: 'none',
    },
    layouts: ['giant-number'],
    description: 'One dominant number, minimal regions',
  },
  {
    archetype: 'HERO_CARD_ROW',
    grammar: {
      dominantObject: 'number',
      topology: 'hero-card-row',
      numberPlacement: 'card-row',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['hero-timeline'],
    description: 'Hero value + a row of cadence cards under it',
  },
  {
    archetype: 'PAYCHECK_CARD',
    grammar: {
      dominantObject: 'number',
      topology: 'single-hero',
      numberPlacement: 'center-dominant',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['paycheck-hero'],
    description: 'Identity question + one payday number + supporting chips',
  },
  {
    archetype: 'STAT_GRID',
    grammar: {
      dominantObject: 'number',
      topology: 'grid',
      numberPlacement: 'card-row',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['stat-grid', 'split-stat', 'icon-grid'],
    description: 'Equal-weight stat cards, no single hero',
  },
  {
    archetype: 'CALCULATOR_CARD',
    grammar: {
      dominantObject: 'number',
      topology: 'single-hero',
      numberPlacement: 'equation',
      headlineZone: 'center',
      readingFlow: 'center-out',
      imageUsage: 'none',
    },
    layouts: ['equation'],
    description: 'Arithmetic statement as the composition',
  },
  {
    archetype: 'QUESTION_CARD',
    grammar: {
      dominantObject: 'question',
      topology: 'single-hero',
      numberPlacement: 'inline',
      headlineZone: 'center',
      readingFlow: 'center-out',
      imageUsage: 'none',
    },
    layouts: ['question-card', 'open-loop'],
    description: 'The question IS the design',
  },
  {
    archetype: 'QUOTE_EDITORIAL',
    grammar: {
      dominantObject: 'statement',
      topology: 'single-hero',
      numberPlacement: 'none',
      headlineZone: 'center',
      readingFlow: 'center-out',
      imageUsage: 'none',
    },
    layouts: ['centered', 'split-left', 'magazine'],
    description: 'Typographic statement, intentional whitespace',
  },
  {
    archetype: 'CHECKLIST',
    grammar: {
      dominantObject: 'list',
      topology: 'rows',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['checkbox-card', 'utility-card', 'full-bleed', 'counted-rows'],
    description: 'Row-based list (checklist or counted rows)',
  },
  {
    archetype: 'STACKED_CARDS',
    grammar: {
      dominantObject: 'list',
      topology: 'stack',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['card-stack'],
    description: 'Stacked summary cards',
  },
  {
    archetype: 'STEP_SEQUENCE',
    grammar: {
      dominantObject: 'list',
      topology: 'path',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'zigzag',
      imageUsage: 'none',
    },
    layouts: ['numbered-path', 'zigzag', 'ladder'],
    description: 'Ordered steps along a path',
  },
  {
    archetype: 'MISTAKE_LIST',
    grammar: {
      dominantObject: 'contrast',
      topology: 'rows',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['crossed-rows', 'strike-list'],
    description: 'Crossed-out mistakes vs fixes',
  },
  {
    archetype: 'BEFORE_AFTER',
    grammar: {
      dominantObject: 'contrast',
      topology: 'split-2',
      numberPlacement: 'scale-pans',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['split', 'versus', 'balance', 'stacked'],
    description: 'Two-state contrast (before/after, versus)',
  },
  {
    archetype: 'CADENCE_COMPARISON',
    grammar: {
      dominantObject: 'table',
      topology: 'grid',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['cadence-table'],
    description: 'Choose-your-cadence comparison table',
  },
  {
    archetype: 'TABLE',
    grammar: {
      dominantObject: 'table',
      topology: 'rows',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['milestones', 'minimal'],
    description: 'Plain data table rows',
  },
  {
    archetype: 'TIMELINE_BARS',
    grammar: {
      dominantObject: 'chart',
      topology: 'rows',
      numberPlacement: 'bar-end',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['milestone-bars'],
    description: 'Horizontal progression bars',
  },
  {
    archetype: 'PROGRESS_METER',
    grammar: {
      dominantObject: 'chart',
      topology: 'meter',
      numberPlacement: 'bar-end',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['progress-meter'],
    description: 'One large fill meter with markers',
  },
  {
    archetype: 'PROGRESS_TRACKER',
    grammar: {
      dominantObject: 'chart',
      topology: 'path',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['tracker'],
    description: 'Checkpoint tracker along a line',
  },
  {
    archetype: 'CALENDAR',
    grammar: {
      dominantObject: 'table',
      topology: 'grid',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['calendar'],
    description: 'Month-labelled calendar grid (filled sequentially)',
  },
  {
    archetype: 'CHALLENGE_BOARD',
    grammar: {
      dominantObject: 'chart',
      topology: 'grid',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['challenge-card'],
    description: 'Challenge tile board with streak cells',
  },
  {
    archetype: 'PHOTO_COVER',
    grammar: {
      dominantObject: 'photo',
      topology: 'overlay',
      numberPlacement: 'inline',
      headlineZone: 'overlay-top',
      readingFlow: 'top-down',
      imageUsage: 'background',
    },
    layouts: ['photo-cover'],
    description: 'Full-bleed photo + typographic overlay',
  },
  {
    archetype: 'PHOTO_SPLIT',
    grammar: {
      dominantObject: 'photo',
      topology: 'split-2',
      numberPlacement: 'inline',
      headlineZone: 'left-panel',
      readingFlow: 'left-right',
      imageUsage: 'half',
    },
    layouts: ['photo-split'],
    description: 'Photo half + content panel half',
  },
  {
    archetype: 'PHOTO_SCENE',
    grammar: {
      dominantObject: 'illustration',
      topology: 'overlay',
      numberPlacement: 'inline',
      headlineZone: 'overlay-top',
      readingFlow: 'top-down',
      imageUsage: 'scene',
    },
    layouts: ['photo-scene'],
    description: 'Illustrated/photo scene with overlay text',
  },
  {
    archetype: 'DEBT_PRIORITY_STACK',
    grammar: {
      dominantObject: 'table',
      topology: 'rows',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['priority-stack'],
    description: 'Ranked debt rows with priority badges',
  },
  {
    archetype: 'DEBT_PAYMENT_SPLIT',
    grammar: {
      dominantObject: 'number',
      topology: 'split-2',
      numberPlacement: 'equation',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['payment-split'],
    description: 'Minimum + extra = total payment equation',
  },
  {
    archetype: 'DEBT_PAYOFF_ROADMAP',
    grammar: {
      dominantObject: 'chart',
      topology: 'path',
      numberPlacement: 'bar-end',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['payoff-roadmap'],
    description: 'Exact amortization milestone rail',
  },
  {
    archetype: 'DEBT_APR_REFERENCE',
    grammar: {
      dominantObject: 'ledger',
      topology: 'grid',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'none',
    },
    layouts: ['apr-reference'],
    description: 'Balance/APR/minimum reference ledger',
  },
  {
    archetype: 'DEBT_STRATEGY_CHOICE',
    grammar: {
      dominantObject: 'contrast',
      topology: 'split-2',
      numberPlacement: 'none',
      headlineZone: 'center',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['strategy-choice'],
    description: 'Avalanche vs snowball branch columns',
  },
  {
    archetype: 'PHOTO_INFO_FLOW',
    grammar: {
      dominantObject: 'chart',
      topology: 'rows',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'background',
    },
    layouts: ['photo-info-flow'],
    description: 'Photo anchor + >=3 deterministic process nodes (MACHINE_VALID, V4.2)',
  },
  {
    archetype: 'PHOTO_INFO_LEDGER',
    grammar: {
      dominantObject: 'ledger',
      topology: 'rows',
      numberPlacement: 'table-cells',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'background',
    },
    layouts: ['photo-info-ledger'],
    description: 'Photo anchor + deterministic ledger rows + total (MACHINE_VALID, V4.2)',
  },
  {
    archetype: 'PHOTO_INFO_COMPARISON',
    grammar: {
      dominantObject: 'contrast',
      topology: 'split-2',
      numberPlacement: 'equation',
      headlineZone: 'top',
      readingFlow: 'left-right',
      imageUsage: 'background',
    },
    description: 'Photo anchor + two populated deterministic branches (MACHINE_VALID, V4.2)',
    layouts: ['photo-info-comparison'],
  },
  {
    archetype: 'PHOTO_INFO_STEPS',
    grammar: {
      dominantObject: 'list',
      topology: 'path',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'background',
    },
    layouts: ['photo-info-steps'],
    description: 'Photo anchor + >=3 numbered deterministic steps (MACHINE_VALID, V4.2)',
  },
  {
    archetype: 'PHOTO_OVERLAY',
    grammar: {
      dominantObject: 'photo',
      topology: 'overlay',
      numberPlacement: 'inline',
      headlineZone: 'center',
      readingFlow: 'top-down',
      imageUsage: 'background',
    },
    layouts: ['photo-overlay'],
    description:
      'Darkened full-bleed photo with floating cream card (MACHINE_VALID, not operator-certified)',
  },
  {
    archetype: 'DEBT_PAYOFF_SETUP',
    grammar: {
      dominantObject: 'list',
      topology: 'path',
      numberPlacement: 'inline',
      headlineZone: 'left-panel',
      readingFlow: 'left-right',
      imageUsage: 'none',
    },
    layouts: ['payoff-setup'],
    description: 'Numbered payoff setup steps beside a promise rail',
  },
  {
    archetype: 'ILLUSTRATED_SCENE',
    grammar: {
      dominantObject: 'illustration',
      topology: 'single-hero',
      numberPlacement: 'inline',
      headlineZone: 'top',
      readingFlow: 'top-down',
      imageUsage: 'scene',
    },
    layouts: ['growing-jar', 'sprout-field'],
    description: 'Drawn illustration as the hero',
  },
];

export const COMPOSITION_ARCHETYPES = COMPOSITIONS.map(
  (c) => c.archetype,
) as unknown as readonly string[];
export type CompositionArchetype = string;

const BY_LAYOUT = new Map<string, CompositionDefinition>();
for (const composition of COMPOSITIONS) {
  for (const layout of composition.layouts) {
    if (BY_LAYOUT.has(layout)) throw new Error(`layout ${layout} mapped to two archetypes`);
    BY_LAYOUT.set(layout, composition);
  }
}

export function compositionForLayout(layout: string): CompositionDefinition {
  return BY_LAYOUT.get(layout) ?? BY_LAYOUT.get('stat-grid')!;
}

export function archetypeForLayout(layout: string): string {
  return compositionForLayout(layout).archetype;
}

export function archetypeForTemplateKey(templateKey: string): string {
  if (templateKey.startsWith('v4.')) return recipeById(templateKey).archetype;
  const layout = templateKey.includes('.') ? templateKey.split('.').pop()! : templateKey;
  return archetypeForLayout(layout);
}

export function compositionForTemplateKey(templateKey: string): CompositionDefinition {
  const layout = templateKey.includes('.') ? templateKey.split('.').pop()! : templateKey;
  return compositionForLayout(layout);
}

/** Old V2 features kept for analytics continuity. */
export interface CompositionFeatures {
  dominantElement: string;
  informationLayout: string;
  backgroundMode: string;
  numberTreatment: string;
  ctaPlacement: string;
  cardCountBucket: string;
  imageUsage: string;
  densityBucket: string;
}

// ---------------------------------------------------------------------------
// Structural signature (Part 3) — from the RESOLVED spec
// ---------------------------------------------------------------------------

export interface StructuralSignature {
  recipeRegions?: Region[];
  compositionArchetype: string;
  layoutGrammar: string;
  dominantRegion: string;
  regionCount: number;
  headlineZone: string;
  heroNumberZone: string;
  readingFlow: string;
  gridRows: number;
  gridColumns: number;
  cardCount: number;
  imageAreaRatio: number;
  textAreaRatio: number;
  ctaZone: string;
  alignmentPattern: 'center' | 'left' | 'split';
  backgroundMode: 'plain' | 'tinted' | 'photo';
  numberScaleBucket: 'none' | 'inline' | 'large' | 'dominant';
  headlineScaleBucket: 'short' | 'medium' | 'long';
  densityBucket: 'LOW' | 'MEDIUM' | 'HIGH';
  /** Compact deterministic hash for cheap memory retrieval. */
  signatureHash: string;
}

function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Derive the structural signature from the resolved spec (template layout +
 * data shape). Deterministic; two specs with the same layout and same data
 * shape produce identical signatures even with completely different words.
 */
export function structuralSignature(spec: {
  templateKey: string;
  layout?: string;
  headline?: string;
  data?: {
    numbers?: unknown[];
    items?: unknown[];
    rows?: unknown[];
    progress?: unknown[];
    bigValue?: unknown;
    backgroundImage?: unknown;
    density?: unknown;
    vs?: unknown;
  };
}): StructuralSignature {
  if (spec.templateKey === ARTIFACT_TEMPLATE) {
    let render: ReturnType<typeof renderArtifactSource>;
    try {
      render = renderArtifactSource(spec as CreativeSpec);
    } catch (error) {
      // Degrade ONLY provenance drift: a well-formed artifact snapshot that
      // no longer matches a canonical re-extraction of its own stored
      // article (a creative persisted before an extraction or presentation
      // revision). Malformed specs — missing artifact, article or
      // presentation — keep throwing so callers report them as unavailable.
      // STRUCT across older batches is advisory; semantic blocking and
      // artifact equivalence remain the authoritative live gates.
      const data = (spec.data ?? {}) as {
        artifact?: VisualArtifact;
        artifactArticle?: ArtifactArticle;
        presentation?: unknown;
      };
      const drifted =
        data.artifact &&
        data.artifactArticle &&
        ['OBJECT', 'REFERENCE'].includes(String(data.presentation)) &&
        validateArtifact(data.artifact, data.artifactArticle).length > 0;
      if (!drifted) throw error;
      const base = structuralSignature({
        ...spec,
        templateKey: 'number-hook.giant-number',
        layout: 'giant-number',
      });
      return {
        ...base,
        compositionArchetype:
          `ARTIFACT_${String(data.artifact!.kind).toUpperCase()}` as StructuralSignature['compositionArchetype'],
        layoutGrammar: `artifact/legacy:${spec.layout ?? 'unknown'}`,
        regionCount: 0,
      };
    }
    const regions = render.regions.map((r) => ({
      role: r.role,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      primitive: r.primitive,
    }));
    const base = structuralSignature({
      ...spec,
      templateKey: 'number-hook.giant-number',
      layout: 'giant-number',
    });
    return {
      ...base,
      compositionArchetype:
        `ARTIFACT_${render.artifact.kind}_${render.presentation}` as StructuralSignature['compositionArchetype'],
      layoutGrammar: `artifact/${render.concept.topology}`,
      recipeRegions: regions,
      regionCount: regions.length,
      signatureHash: hashString(
        JSON.stringify(regions.map((r) => [r.role, r.x, r.y, r.width, r.height])),
      ),
    };
  }
  if (spec.templateKey.startsWith('v4.3.')) {
    // V4.3 concept creatives: geometry comes from the compiled design plan's
    // regions (role + pixel boxes), so STRUCT measures the real rendered
    // structure — the same recipeGeometrySimilarity machinery applies.
    const render = renderConceptSpecForSignature(spec);
    const regions = render.regions.map((r) => ({
      role: r.role,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      primitive: r.primitive,
    }));
    const concept = (spec.data ?? {}) as {
      composition?: string;
      topology?: string;
      relationshipScene?: { mechanism: string };
    };
    const base = structuralSignature({
      ...spec,
      templateKey: 'number-hook.giant-number',
      layout: 'giant-number',
    });
    return {
      ...base,
      compositionArchetype: (concept.relationshipScene
        ? `RELATIONAL_${concept.relationshipScene.mechanism}`
        : (concept.composition ?? 'TOP_HEAVY')) as StructuralSignature['compositionArchetype'],
      layoutGrammar: `concept/${concept.topology ?? 'PROCESS'}`,
      recipeRegions: regions,
      regionCount: regions.length,
      signatureHash: hashString(
        JSON.stringify(regions.map((r) => [r.role, r.x, r.y, r.width, r.height])),
      ),
    };
  }
  if (spec.templateKey.startsWith('v4.')) {
    const recipe = recipeById(spec.templateKey);
    const legacy =
      COMPOSITIONS.find((c) => c.archetype === recipe.archetype) ??
      COMPOSITIONS.find((c) => c.archetype === 'BEFORE_AFTER')!;
    const base = structuralSignature({
      ...spec,
      templateKey: legacy.layouts[0]!,
      layout: legacy.layouts[0]!,
    });
    const regions = materialRegions(recipe);
    return {
      ...base,
      compositionArchetype: recipe.archetype,
      layoutGrammar: recipe.topology,
      recipeRegions: regions,
      regionCount: regions.length,
      signatureHash: hashString(
        JSON.stringify(regions.map((r) => [r.role, r.x, r.y, r.width, r.height])),
      ),
    };
  }
  const layout =
    spec.layout ??
    (spec.templateKey.includes('.') ? spec.templateKey.split('.').pop()! : spec.templateKey);
  const composition = compositionForLayout(layout);
  const g = composition.grammar;
  const data = spec.data ?? {};
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const cards = count(data.numbers) + count(data.progress);
  const rows = count(data.rows) + count(data.items);
  const cardCount = cards + (data.vs ? 2 : 0);
  const hasPhoto = Boolean(data.backgroundImage) || g.imageUsage !== 'none';
  const density =
    (data.density as string | undefined) ??
    (rows >= 5 || cardCount >= 4 ? 'HIGH' : rows >= 3 || cardCount >= 2 ? 'MEDIUM' : 'LOW');

  const gridColumns =
    g.topology === 'grid'
      ? layout === 'calendar'
        ? 4
        : cardCount >= 3
          ? Math.min(cardCount, 3)
          : 2
      : g.topology === 'hero-card-row'
        ? Math.max(1, Math.min(cardCount, 4))
        : g.topology === 'split-2'
          ? 2
          : 1;
  const gridRows =
    g.topology === 'grid'
      ? layout === 'calendar'
        ? 3
        : Math.ceil(Math.max(cardCount, 1) / gridColumns)
      : g.topology === 'rows' || g.topology === 'stack'
        ? Math.max(1, rows)
        : 1;

  const signature: Omit<StructuralSignature, 'signatureHash'> = {
    compositionArchetype: composition.archetype,
    layoutGrammar: `${g.topology}/${g.dominantObject}/${g.numberPlacement}`,
    dominantRegion:
      g.topology === 'overlay'
        ? 'photo'
        : g.dominantObject === 'number' && Boolean(data.bigValue)
          ? 'hero-number'
          : g.dominantObject,
    regionCount:
      1 + (cardCount > 0 ? 1 : 0) + (rows > 0 ? 1 : 0) + (data.vs ? 1 : 0) + (hasPhoto ? 1 : 0),
    headlineZone: g.headlineZone,
    heroNumberZone: data.bigValue
      ? g.topology === 'single-hero'
        ? 'center'
        : 'above-cards'
      : g.numberPlacement === 'none'
        ? 'none'
        : g.numberPlacement,
    readingFlow: g.readingFlow,
    gridRows,
    gridColumns,
    cardCount,
    imageAreaRatio: hasPhoto
      ? g.imageUsage === 'background'
        ? 1
        : g.imageUsage === 'half'
          ? 0.5
          : 0.6
      : 0,
    textAreaRatio: Math.min(0.9, 0.25 + (rows + cardCount) * 0.08),
    ctaZone: g.topology === 'split-2' ? 'side' : layout === 'centered' ? 'center' : 'bottom',
    alignmentPattern:
      g.topology === 'split-2' || g.headlineZone === 'left-panel'
        ? 'split'
        : g.topology === 'path' || g.topology === 'rows'
          ? 'left'
          : 'center',
    backgroundMode: hasPhoto ? 'photo' : 'tinted',
    numberScaleBucket: data.bigValue
      ? 'dominant'
      : cardCount > 0 || rows >= 3
        ? 'large'
        : /\$/.test(spec.headline ?? '')
          ? 'inline'
          : 'none',
    headlineScaleBucket:
      (spec.headline?.length ?? 0) <= 24
        ? 'short'
        : (spec.headline?.length ?? 0) <= 48
          ? 'medium'
          : 'long',
    densityBucket: (['LOW', 'MEDIUM', 'HIGH'].includes(density)
      ? density
      : 'LOW') as StructuralSignature['densityBucket'],
  };
  return { ...signature, signatureHash: hashString(JSON.stringify(signature)) };
}

// ---------------------------------------------------------------------------
// Structural similarity (layer 2)
// ---------------------------------------------------------------------------

const STRUCTURAL_WEIGHTS: { key: keyof StructuralSignature; weight: number }[] = [
  { key: 'compositionArchetype', weight: 0.3 },
  { key: 'layoutGrammar', weight: 0.14 },
  { key: 'dominantRegion', weight: 0.06 },
  { key: 'headlineZone', weight: 0.05 },
  { key: 'heroNumberZone', weight: 0.05 },
  { key: 'readingFlow', weight: 0.04 },
  { key: 'alignmentPattern', weight: 0.04 },
  { key: 'backgroundMode', weight: 0.05 },
  { key: 'numberScaleBucket', weight: 0.04 },
  { key: 'densityBucket', weight: 0.03 },
];
const NUMERIC_KEYS: (keyof StructuralSignature)[] = [
  'regionCount',
  'gridRows',
  'gridColumns',
  'cardCount',
  'imageAreaRatio',
  'textAreaRatio',
];

/**
 * Structural similarity 0..1 (1 = same composition). Calibrated against the
 * batch-1 fixtures: same template + same data shape ≥ ~0.9 (BLOCK); same
 * archetype different variant ~0.7–0.85; different archetype ≤ ~0.5.
 */
export function structuralSimilarity(a: StructuralSignature, b: StructuralSignature): number {
  if (a.recipeRegions && b.recipeRegions)
    return recipeGeometrySimilarity(a.recipeRegions, b.recipeRegions);
  let score = 0;
  let total = 0;
  for (const { key, weight } of STRUCTURAL_WEIGHTS) {
    total += weight;
    if (a[key] === b[key]) score += weight;
  }
  // Numeric features (grid size, card counts, area ratios) contribute at
  // half weight each: the categorical grammar contract is what defines a
  // composition — two different grammars with similar data shapes (e.g. a
  // meter and a tracker, both 4 checkpoints) must NOT read as duplicates.
  for (const key of NUMERIC_KEYS) {
    total += 0.5;
    const av = Number(a[key]);
    const bv = Number(b[key]);
    if (av === bv) score += 0.5;
    else {
      const max = Math.max(Math.abs(av), Math.abs(bv), 1);
      score += 0.5 * Math.max(0, 1 - Math.abs(av - bv) / max);
    }
  }
  return score / total;
}

// ---------------------------------------------------------------------------
// V2 compatibility shim (analytics continuity)
// ---------------------------------------------------------------------------

export interface CompositionProfile {
  archetype: string;
  features: CompositionFeatures;
}

export function compositionProfile(
  spec: Parameters<typeof structuralSignature>[0],
): CompositionProfile {
  const sig = structuralSignature(spec);
  return {
    archetype: sig.compositionArchetype,
    features: {
      dominantElement: String(sig.dominantRegion),
      informationLayout: sig.layoutGrammar.split('/')[0]!,
      backgroundMode: sig.backgroundMode,
      numberTreatment: sig.numberScaleBucket,
      ctaPlacement: sig.ctaZone,
      cardCountBucket:
        sig.cardCount === 0 ? '0' : sig.cardCount === 1 ? '1' : sig.cardCount <= 4 ? '2-4' : '5+',
      imageUsage:
        sig.imageAreaRatio >= 1
          ? 'background'
          : sig.imageAreaRatio >= 0.5
            ? 'split'
            : sig.imageAreaRatio > 0
              ? 'scene'
              : 'none',
      densityBucket: sig.densityBucket,
    },
  };
}

export function compositionSimilarity(a: CompositionProfile, b: CompositionProfile): number {
  const keys: (keyof CompositionFeatures)[] = [
    'dominantElement',
    'informationLayout',
    'backgroundMode',
    'numberTreatment',
    'ctaPlacement',
    'cardCountBucket',
    'imageUsage',
    'densityBucket',
  ];
  const shared = keys.filter((k) => a.features[k] === b.features[k]).length;
  return a.archetype === b.archetype
    ? (shared + 1) / (keys.length + 1)
    : (shared / keys.length) * 0.75;
}
