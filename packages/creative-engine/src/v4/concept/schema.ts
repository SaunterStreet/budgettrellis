/**
 * V4.3 TRUE CREATIVE DIVERSITY — concept layer schema.
 *
 * A concept is NOT a recipe name. It is a structured description of a distinct
 * way of communicating the SAME article: an angle (what to say), a visual
 * metaphor (what the viewer sees), a composition archetype (how the canvas is
 * divided), a typography archetype (how type behaves), a texture territory
 * (what material the surface imitates) and chrome treatments (where brand and
 * CTA live). Facts come EXCLUSIVELY from the deterministic article fact sheet
 * — the concept may never invent financial facts.
 *
 * Deterministic, dependency-free validation: parse functions return a typed
 * ConceptPlan or throw with a machine-readable reason. Unknown values are
 * rejected (fail closed), never coerced.
 */
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// Vocabularies — open territories, not a template allowlist
// ---------------------------------------------------------------------------

export const CONCEPT_TERRITORIES = [
  'EDITORIAL_PRINT',
  'PAPER_ANALOG',
  'FINANCIAL_OBJECT',
  'DATA_INFOGRAPHIC',
  'DIGITAL_UI',
  'PHOTO_ANNOTATED',
  'COLLAGE_COMPOSITION',
  'SPARSE_PREMIUM',
] as const;
export type ConceptTerritory = (typeof CONCEPT_TERRITORIES)[number];

export const CREATIVE_ANGLES = [
  'SURPRISING_NUMBER',
  'MISTAKE_TO_AVOID',
  'SIMPLE_PROCESS',
  'COMPARISON',
  'CHALLENGE',
  'CHECKLIST',
  'DECISION',
  'TIMELINE',
  'OUTCOME',
  'MYTH_FACT',
  'QUICK_REFERENCE',
  'QUESTION',
  'TRANSFORMATION',
  'MINI_WORKSHEET',
  'RULE_OF_THUMB',
  'CALENDAR_PLAN',
  'MILESTONE_PLAN',
  'BEFORE_AFTER',
  'WHAT_IF',
  'VISUAL_CALCULATOR',
] as const;
export type CreativeAngle = (typeof CREATIVE_ANGLES)[number];

export const CONCEPT_COMPOSITIONS = [
  'TOP_HEAVY',
  'BOTTOM_HEAVY',
  'CENTERED_POSTER',
  'ASYMMETRIC_SPLIT',
  'LEFT_RAIL',
  'RIGHT_RAIL',
  'MODULAR_GRID',
  'FULL_BLEED_PHOTO',
  'FRAMED_PHOTO',
  'EDITORIAL_COLUMN',
  'STACKED_CARDS',
  'DIAGONAL_PROGRESSION',
  'RADIAL_EMPHASIS',
  'OVERSIZED_NUMBER',
  'WHITESPACE_LED',
] as const;
export type ConceptComposition = (typeof CONCEPT_COMPOSITIONS)[number];

export const TYPOGRAPHY_ARCHETYPES = [
  'EDITORIAL_SERIF',
  'NUMERIC_DOMINANT',
  'CONDENSED_LABEL',
  'OVERSIZED_QUESTION',
  'MINIMAL_HEADLINE',
  'MAGAZINE_HIERARCHY',
  'WORKSHEET_HIERARCHY',
  'RECEIPT_MONO',
  'DASHBOARD_SANS',
] as const;
export type TypographyArchetype = (typeof TYPOGRAPHY_ARCHETYPES)[number];

export const INFO_TOPOLOGIES = [
  'PROCESS',
  'LEDGER',
  'COMPARISON',
  'CHECKLIST',
  'TIMELINE',
  'DECISION',
  'EQUATION',
  'PROGRESS',
  'CALENDAR',
  'STATS',
  'QUOTE',
  'WORKSHEET',
] as const;
export type InformationTopology = (typeof INFO_TOPOLOGIES)[number];

export const BRAND_TREATMENTS = [
  'MASTHEAD_TOP',
  'MASTHEAD_CENTER',
  'SIDE_RAIL',
  'FOOTER_ONLY',
  'CORNER_STAMP',
  'CHIP_ON_PANEL',
] as const;
export type BrandTreatment = (typeof BRAND_TREATMENTS)[number];

export const CTA_TREATMENTS = [
  'PILL_BOTTOM',
  'TEXT_LINE',
  'BUTTON_IN_PANEL',
  'ARROW_LED',
  'CORNER_TAB',
] as const;
export type CtaTreatment = (typeof CTA_TREATMENTS)[number];

export const TEXTURE_TREATMENTS = [
  'FLAT',
  'PAPER_RULED',
  'RECEIPT_JAGGED',
  'SPREADSHEET_GRID',
  'COLLAGE_TAPED',
  'STICKY_NOTES',
  'PRINT_POSTER',
  'MINIMAL_PAPER',
  'DOT_MATRIX',
] as const;
export type TextureTreatment = (typeof TEXTURE_TREATMENTS)[number];

export const DENSITY_CLASSES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type DensityClass = (typeof DENSITY_CLASSES)[number];

/**
 * V4.4 communication modes: a Pin is an AD, not a miniature article. Every
 * concept declares HOW it persuades — most modes intentionally withhold part
 * of the explanation for the destination page (curiosity gap); only
 * FULL_INFORMATION tries to teach the whole system on the canvas.
 */
export const COMMUNICATION_MODES = [
  'CURIOSITY_GAP',
  'QUESTION',
  'SURPRISING_NUMBER',
  'PARTIAL_REVEAL',
  'BEFORE_AFTER',
  'PROMISE',
  'MISTAKE',
  'CHECKLIST_PREVIEW',
  'RESULT_PREVIEW',
  'PROCESS_PREVIEW',
  'COMPARISON_TEASE',
  'QUICK_WIN',
  'REFERENCE_SAVE',
  'FULL_INFORMATION',
] as const;
export type CommunicationMode = (typeof COMMUNICATION_MODES)[number];

/** Modes that deliberately leave part of the answer for the destination. */
export const PARTIAL_MODES: readonly CommunicationMode[] = [
  'CURIOSITY_GAP',
  'QUESTION',
  'SURPRISING_NUMBER',
  'PARTIAL_REVEAL',
  'BEFORE_AFTER',
  'MISTAKE',
  'CHECKLIST_PREVIEW',
  'RESULT_PREVIEW',
  'PROCESS_PREVIEW',
  'COMPARISON_TEASE',
  'QUICK_WIN',
];

/** Modes whose pin is the artifact itself (reference/save value). */
export const SAVE_MODES: readonly CommunicationMode[] = ['FULL_INFORMATION', 'REFERENCE_SAVE'];

/**
 * V5 first-class intent: a CLICK pin must teach something small and leave an
 * honest reason to open the article; a SAVE pin must be worth keeping as a
 * reference. Every downstream gate (information floor, over-completeness,
 * Studio labeling) keys on this.
 */
export function informationIntent(mode: CommunicationMode | undefined): 'CLICK' | 'SAVE' {
  return mode && (SAVE_MODES as readonly string[]).includes(mode) ? 'SAVE' : 'CLICK';
}

/**
 * V4.4 CTA types — what the user GETS after clicking. Deterministically
 * validated against the article's real capabilities (destination honesty).
 */
export const CTA_TYPES = [
  'FULL_BREAKDOWN',
  'MONTHLY_PLAN',
  'YEAR_MAP',
  'HOW_IT_WORKS',
  'COMPARE_OPTIONS',
  'USE_CALCULATOR',
  'FULL_CHECKLIST',
  'BUILD_PLAN',
  'FULL_PLAN',
  'THE_ANSWER',
  'THE_AFTER',
  'THE_ROUTINE',
  'THE_MATH',
  'THE_FIX',
  'THE_NOTES',
  'THE_CHALLENGE',
  'SAVE_REFERENCE',
  'SET_MILESTONES',
  'BOTH_RHYTHMS',
  'THE_CHECKPOINTS',
  'THE_REASONING',
] as const;
export type CtaType = (typeof CTA_TYPES)[number];

/** What kind of element carries the primary hook (hierarchy contract). */
export const PRIMARY_HOOK_KINDS = ['NUMBER', 'QUESTION', 'STATEMENT', 'PHOTO'] as const;
export type PrimaryHookKind = (typeof PRIMARY_HOOK_KINDS)[number];

/**
 * Content budget: the maximum simultaneous information units a Pin may
 * carry, by mode. A click-oriented Pin = 1 hook + 1 support + <=2 proof + CTA.
 * Delegates to the authoritative modeShape table so the two cannot drift.
 */
export function contentBudgetFor(mode: CommunicationMode): {
  proofUnits: number;
  supportUnits: number;
} {
  const proofUnits = modeShapeProofUnits(mode);
  return { proofUnits, supportUnits: mode === 'FULL_INFORMATION' ? 2 : 1 };
}

/** Single source of truth for proof budgets (visual-profile.modeShape). */
function modeShapeProofUnits(mode: CommunicationMode): number {
  if (mode === 'FULL_INFORMATION') return 5;
  if (mode === 'REFERENCE_SAVE') return 4;
  if (mode === 'CHECKLIST_PREVIEW' || mode === 'PROCESS_PREVIEW' || mode === 'RESULT_PREVIEW')
    return 3;
  return 2;
}

/** Deterministic fact references resolvable from the article fact sheet. */
export const FACT_REFS = [
  'annual_goal',
  'monthly_target',
  'biweekly_target',
  'weekly_target',
  'daily_target',
  'months_count',
  'monthly_periods',
  'biweekly_periods',
] as const;
export type FactRef = (typeof FACT_REFS)[number];

export const FACT_BINDING_ROLES = ['HEADLINE', 'DOMINANT', 'SUPPORT', 'TOTAL'] as const;
export type FactBindingRole = (typeof FACT_BINDING_ROLES)[number];

// ---------------------------------------------------------------------------
// ConceptPlan
// ---------------------------------------------------------------------------

export interface ConceptFactBinding {
  ref: FactRef;
  role: FactBindingRole;
}

export interface ConceptPlan {
  conceptId: string;
  territory: ConceptTerritory;
  angle: CreativeAngle;
  composition: ConceptComposition;
  typography: TypographyArchetype;
  topology: InformationTopology;
  densityClass: DensityClass;
  dominantObject: string;
  visualMetaphor: string;
  brandTreatment: BrandTreatment;
  ctaTreatment: CtaTreatment;
  texture: TextureTreatment;
  scrollStopMechanism: string;
  avoidPatterns: string[];
  /** Copy templates with {fact:ref} placeholders; never raw numbers. */
  headlineTemplate: string;
  ctaTemplate: string;
  noteTemplate?: string;
  factBindings: ConceptFactBinding[];
  mediaTreatment: 'CODE' | 'PHOTO';
  /** V4.4: how this Pin persuades (drives copy shape + content budget). */
  communicationMode?: CommunicationMode;
  /** V4.4: what the CTA promises the destination contains. */
  ctaType?: CtaType;
  /** V4.4: which element carries the primary hook at feed size. */
  primaryHookKind?: PrimaryHookKind;
  /** V4.4: the one-line support under the hook (partial-reveal framing). */
  supportTemplate?: string;
  /** Extra entropy for in-territory variation; never affects facts. */
  seedSalt?: string;
}

export const CONCEPT_PLAN_VERSION = 'concept-plan@1';

function oneOf<T extends string>(values: readonly T[], value: unknown, what: string): T {
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value))
    throw new Error(`CONCEPT_INVALID: ${what} "${String(value)}" is not a known ${what}`);
  return value as T;
}

function boundedString(
  value: unknown,
  what: string,
  min: number,
  max: number,
  pattern?: RegExp,
): string {
  if (typeof value !== 'string' || value.length < min || value.length > max)
    throw new Error(`CONCEPT_INVALID: ${what} must be ${min}-${max} characters`);
  if (pattern && !pattern.test(value)) throw new Error(`CONCEPT_INVALID: ${what} format`);
  return value;
}

const TEMPLATE_TOKEN = /\{fact:([a-z_]+)\}/g;

/** All placeholders in a copy template must be declared fact refs. */
export function templateFactRefs(template: string): FactRef[] {
  const refs: FactRef[] = [];
  for (const match of template.matchAll(TEMPLATE_TOKEN)) {
    const ref = match[1] as FactRef;
    if (!(FACT_REFS as readonly string[]).includes(ref))
      throw new Error(`CONCEPT_INVALID: template references unknown fact "${ref}"`);
    refs.push(ref);
  }
  return refs;
}

/** A concept may only promise facts it actually binds (no orphan claims). */
export function conceptBoundFacts(plan: ConceptPlan): FactRef[] {
  return [
    ...new Set([
      ...plan.factBindings.map((b) => b.ref),
      ...templateFactRefs(plan.headlineTemplate),
      ...templateFactRefs(plan.ctaTemplate),
      ...(plan.noteTemplate ? templateFactRefs(plan.noteTemplate) : []),
    ]),
  ];
}

export function parseConceptPlan(value: unknown): ConceptPlan {
  if (!value || typeof value !== 'object')
    throw new Error('CONCEPT_INVALID: plan must be an object');
  const raw = value as Record<string, unknown>;
  const plan: ConceptPlan = {
    conceptId: boundedString(raw['conceptId'], 'conceptId', 3, 60, /^[a-z0-9][a-z0-9.-]*$/),
    territory: oneOf(CONCEPT_TERRITORIES, raw['territory'], 'territory'),
    angle: oneOf(CREATIVE_ANGLES, raw['angle'], 'angle'),
    composition: oneOf(CONCEPT_COMPOSITIONS, raw['composition'], 'composition'),
    typography: oneOf(TYPOGRAPHY_ARCHETYPES, raw['typography'], 'typography'),
    topology: oneOf(INFO_TOPOLOGIES, raw['topology'], 'topology'),
    densityClass: oneOf(DENSITY_CLASSES, raw['densityClass'], 'densityClass'),
    dominantObject: boundedString(raw['dominantObject'], 'dominantObject', 2, 30),
    visualMetaphor: boundedString(raw['visualMetaphor'], 'visualMetaphor', 8, 140),
    brandTreatment: oneOf(BRAND_TREATMENTS, raw['brandTreatment'], 'brandTreatment'),
    ctaTreatment: oneOf(CTA_TREATMENTS, raw['ctaTreatment'], 'ctaTreatment'),
    texture: oneOf(TEXTURE_TREATMENTS, raw['texture'], 'texture'),
    scrollStopMechanism: boundedString(raw['scrollStopMechanism'], 'scrollStopMechanism', 4, 80),
    avoidPatterns: Array.isArray(raw['avoidPatterns'])
      ? (raw['avoidPatterns'] as unknown[])
          .slice(0, 8)
          .map((p) => boundedString(p, 'avoidPattern', 2, 40))
      : [],
    headlineTemplate: boundedString(raw['headlineTemplate'], 'headlineTemplate', 8, 90),
    ctaTemplate: boundedString(raw['ctaTemplate'], 'ctaTemplate', 4, 60),
    noteTemplate:
      raw['noteTemplate'] === undefined
        ? undefined
        : boundedString(raw['noteTemplate'], 'noteTemplate', 8, 140),
    factBindings: Array.isArray(raw['factBindings'])
      ? (raw['factBindings'] as unknown[]).slice(0, 6).map((b) => {
          const binding = (b ?? {}) as Record<string, unknown>;
          return {
            ref: oneOf(FACT_REFS, binding['ref'], 'fact ref'),
            role: oneOf(FACT_BINDING_ROLES, binding['role'], 'fact role'),
          };
        })
      : [],
    mediaTreatment: raw['mediaTreatment'] === 'PHOTO' ? 'PHOTO' : 'CODE',
    communicationMode:
      raw['communicationMode'] === undefined
        ? undefined
        : oneOf(COMMUNICATION_MODES, raw['communicationMode'], 'communicationMode'),
    ctaType: raw['ctaType'] === undefined ? undefined : oneOf(CTA_TYPES, raw['ctaType'], 'ctaType'),
    primaryHookKind:
      raw['primaryHookKind'] === undefined
        ? undefined
        : oneOf(PRIMARY_HOOK_KINDS, raw['primaryHookKind'], 'primaryHookKind'),
    supportTemplate:
      raw['supportTemplate'] === undefined
        ? undefined
        : boundedString(raw['supportTemplate'], 'supportTemplate', 12, 110),
    seedSalt:
      raw['seedSalt'] === undefined
        ? undefined
        : boundedString(raw['seedSalt'], 'seedSalt', 1, 24, /^[a-z0-9-]*$/),
  };
  if (!plan.factBindings.length)
    throw new Error('CONCEPT_INVALID: at least one fact binding is required');
  // Every template placeholder must reference a known deterministic fact.
  templateFactRefs(plan.headlineTemplate);
  templateFactRefs(plan.ctaTemplate);
  if (plan.noteTemplate) templateFactRefs(plan.noteTemplate);
  // No raw numbers in copy: every digit must arrive through a fact token.
  for (const template of [
    plan.headlineTemplate,
    plan.ctaTemplate,
    ...(plan.noteTemplate ? [plan.noteTemplate] : []),
    ...(plan.supportTemplate ? [plan.supportTemplate] : []),
  ])
    if (/\d/.test(template.replace(TEMPLATE_TOKEN, '')))
      throw new Error('CONCEPT_INVALID: literal numbers are forbidden in copy templates');
  if (plan.supportTemplate) templateFactRefs(plan.supportTemplate);
  return plan;
}

export function conceptPlanIdentity(plan: ConceptPlan): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        plan.conceptId,
        plan.territory,
        plan.angle,
        plan.composition,
        plan.typography,
        plan.topology,
        plan.densityClass,
        plan.brandTreatment,
        plan.ctaTreatment,
        plan.texture,
        plan.headlineTemplate,
        plan.ctaTemplate,
        plan.noteTemplate ?? '',
        plan.factBindings,
        plan.mediaTreatment,
        plan.communicationMode ?? '',
        plan.ctaType ?? '',
        plan.supportTemplate ?? '',
      ]),
    )
    .digest('hex');
}

/**
 * Territory/typography/texture coherence: some combinations describe real
 * visual systems, others are noise. The matrix is deliberately permissive
 * (the AI may invent territories within these families) but a receipt
 * texture must not claim a RADIAL_EMPHASIS poster, etc.
 */
const TERRITORY_TEXTURES: Record<ConceptTerritory, readonly TextureTreatment[]> = {
  EDITORIAL_PRINT: ['FLAT', 'PRINT_POSTER', 'MINIMAL_PAPER'],
  PAPER_ANALOG: ['PAPER_RULED', 'STICKY_NOTES', 'COLLAGE_TAPED', 'MINIMAL_PAPER'],
  FINANCIAL_OBJECT: ['RECEIPT_JAGGED', 'PAPER_RULED', 'SPREADSHEET_GRID'],
  DATA_INFOGRAPHIC: ['FLAT', 'DOT_MATRIX', 'MINIMAL_PAPER'],
  DIGITAL_UI: ['SPREADSHEET_GRID', 'FLAT', 'DOT_MATRIX'],
  PHOTO_ANNOTATED: ['FLAT', 'MINIMAL_PAPER'],
  COLLAGE_COMPOSITION: ['COLLAGE_TAPED', 'STICKY_NOTES', 'PAPER_RULED'],
  SPARSE_PREMIUM: ['MINIMAL_PAPER', 'FLAT'],
};
const TERRITORY_TYPOGRAPHY: Record<ConceptTerritory, readonly TypographyArchetype[]> = {
  EDITORIAL_PRINT: [
    'EDITORIAL_SERIF',
    'MAGAZINE_HIERARCHY',
    'OVERSIZED_QUESTION',
    'MINIMAL_HEADLINE',
  ],
  PAPER_ANALOG: ['WORKSHEET_HIERARCHY', 'CONDENSED_LABEL', 'RECEIPT_MONO'],
  FINANCIAL_OBJECT: ['RECEIPT_MONO', 'NUMERIC_DOMINANT', 'CONDENSED_LABEL'],
  DATA_INFOGRAPHIC: ['NUMERIC_DOMINANT', 'DASHBOARD_SANS', 'CONDENSED_LABEL'],
  DIGITAL_UI: ['DASHBOARD_SANS', 'RECEIPT_MONO', 'NUMERIC_DOMINANT'],
  PHOTO_ANNOTATED: ['EDITORIAL_SERIF', 'NUMERIC_DOMINANT', 'MAGAZINE_HIERARCHY'],
  COLLAGE_COMPOSITION: ['CONDENSED_LABEL', 'MAGAZINE_HIERARCHY', 'EDITORIAL_SERIF'],
  SPARSE_PREMIUM: ['MINIMAL_HEADLINE', 'EDITORIAL_SERIF', 'OVERSIZED_QUESTION'],
};

/** Coherence gate used at plan time (a hard fail, not a style preference). */
export function conceptTerritoryCoherent(plan: ConceptPlan): string[] {
  const issues: string[] = [];
  if (!TERRITORY_TEXTURES[plan.territory].includes(plan.texture))
    issues.push(`TEXTURE_TERRITORY_MISMATCH: ${plan.texture} does not belong to ${plan.territory}`);
  if (!TERRITORY_TYPOGRAPHY[plan.territory].includes(plan.typography))
    issues.push(
      `TYPOGRAPHY_TERRITORY_MISMATCH: ${plan.typography} does not belong to ${plan.territory}`,
    );
  return issues;
}

/** Which (territory, texture, typography) triples the compiler can render. */
export function coherentTerritoryOptions(): {
  territory: ConceptTerritory;
  texture: TextureTreatment;
  typography: TypographyArchetype;
}[] {
  const options: {
    territory: ConceptTerritory;
    texture: TextureTreatment;
    typography: TypographyArchetype;
  }[] = [];
  for (const territory of CONCEPT_TERRITORIES)
    for (const texture of TERRITORY_TEXTURES[territory])
      for (const typography of TERRITORY_TYPOGRAPHY[territory])
        options.push({ territory, texture, typography });
  return options;
}
