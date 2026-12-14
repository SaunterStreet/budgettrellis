/**
 * V4.3 DETERMINISTIC CONCEPT PLANNER (fallback + provider-free path).
 *
 * Produces a diverse ConceptPlan cohort for an article without any provider
 * call: a seeded library of 28 coherent visual concepts across all open
 * territories, scored by recency memory (decaying penalty, published pins
 * weighted harder) and selected under the batch diversity contract with a
 * bounded search. Deterministic per (article seed, history): the same article
 * with the same history plans the same batch; a different history rotates
 * territories (cross-article diversity).
 *
 * Controlled exploration per batch of 6: ~2 proven (recently successful)
 * territories, ~2 underused, 1 exploratory (never used), 1 flexible slot.
 */
import { createHash } from 'node:crypto';
import type { CreativeFactSheet } from '../../facts';
import {
  type ConceptPlan,
  conceptTerritoryCoherent,
  parseConceptPlan,
  type CreativeAngle,
  type ConceptComposition,
  type ConceptTerritory,
  type TypographyArchetype,
  type InformationTopology,
} from './schema';
import {
  type DiversityMember,
  type RecencyUsage,
  emptyRecencyUsage,
  evaluateBatchDiversity,
  fingerprintOf,
  fingerprintKey,
  recencyPenalty,
} from './fingerprint';

interface ConceptSeed {
  id: string;
  /** V4.4 communication mode (drives copy shape + content budget). */
  mode?: import('./schema').CommunicationMode;
  /** V4.4 primary hook kind (hierarchy contract driver). */
  hookKind?: import('./schema').PrimaryHookKind;
  /** V4.4 CTA type (destination-honesty validated). */
  ctaType?: import('./schema').CtaType;
  /** Per-concept promise cadence override (hook-quoted cadence wins). */
  promiseCadence?: string;
  /** V4.4 one-line support under the hook. */
  support?: string;
  territory: ConceptTerritory;
  angle: CreativeAngle;
  composition: ConceptComposition;
  typography: TypographyArchetype;
  topology: InformationTopology;
  dominantObject: string;
  visualMetaphor: string;
  brandTreatment: ConceptPlan['brandTreatment'];
  ctaTreatment: ConceptPlan['ctaTreatment'];
  texture: ConceptPlan['texture'];
  densityClass: ConceptPlan['densityClass'];
  headline: string;
  cta: string;
  scrollStop: string;
  dominantFact: ConceptPlan['factBindings'][number]['ref'];
}

/**
 * The concept library. Each seed is a genuinely different creative IDEA, not
 * a template variant: different angle, metaphor, canvas division, type
 * behavior and material. The compiler materializes each into a DesignPlan.
 */
export const CONCEPT_LIBRARY: ConceptSeed[] = [
  {
    id: 'receipt-year',
    mode: 'PARTIAL_REVEAL',
    hookKind: 'NUMBER',
    ctaType: 'FULL_BREAKDOWN',
    support: 'The receipt for a whole {fact:annual_goal} year',
    territory: 'FINANCIAL_OBJECT',
    angle: 'QUICK_REFERENCE',
    composition: 'TOP_HEAVY',
    typography: 'RECEIPT_MONO',
    topology: 'LEDGER',
    dominantObject: 'receipt',
    visualMetaphor: 'a printed store receipt that totals a whole year of deposits',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'RECEIPT_JAGGED',
    densityClass: 'HIGH',
    headline: '{fact:monthly_target} a month. That is it.',
    cta: 'See every month of it',
    scrollStop: 'unexpected receipt object with a real total',
    dominantFact: 'monthly_target',
  },
  {
    id: 'ledger-rail',
    mode: 'PARTIAL_REVEAL',
    hookKind: 'NUMBER',
    ctaType: 'FULL_BREAKDOWN',
    support: 'One line a month — the entire year on a page',
    territory: 'FINANCIAL_OBJECT',
    angle: 'TRANSFORMATION',
    composition: 'RIGHT_RAIL',
    typography: 'RECEIPT_MONO',
    topology: 'LEDGER',
    dominantObject: 'ledger column',
    visualMetaphor: 'a hand-kept ledger column that quietly fills the year',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'PAPER_RULED',
    densityClass: 'HIGH',
    headline: 'Kept by hand, it ends at {fact:annual_goal}',
    cta: 'See the full ledger',
    scrollStop: 'dense mono ledger with a satisfying total',
    dominantFact: 'monthly_target',
  },
  {
    id: 'spreadsheet-plan',
    mode: 'CURIOSITY_GAP',
    hookKind: 'NUMBER',
    ctaType: 'THE_MATH',
    support: 'The whole plan fits one row of a spreadsheet',
    territory: 'DIGITAL_UI',
    angle: 'QUICK_REFERENCE',
    composition: 'MODULAR_GRID',
    typography: 'DASHBOARD_SANS',
    topology: 'STATS',
    dominantObject: 'spreadsheet cells',
    visualMetaphor: 'three spreadsheet cells that already contain the whole plan',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'BUTTON_IN_PANEL',
    texture: 'SPREADSHEET_GRID',
    densityClass: 'MEDIUM',
    headline: '{fact:annual_goal} in three cells',
    cta: 'See the sheet',
    scrollStop: 'familiar spreadsheet frame with surprising contents',
    dominantFact: 'annual_goal',
  },
  {
    id: 'stat-ledger-ui',
    promiseCadence: 'BIWEEKLY',
    mode: 'SURPRISING_NUMBER',
    hookKind: 'NUMBER',
    ctaType: 'THE_MATH',
    support: 'What a {fact:annual_goal} year actually asks of you',
    territory: 'DIGITAL_UI',
    angle: 'SURPRISING_NUMBER',
    composition: 'BOTTOM_HEAVY',
    typography: 'DASHBOARD_SANS',
    topology: 'STATS',
    dominantObject: 'stat cards',
    visualMetaphor: 'a budgeting dashboard distilled to three honest numbers',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: '{fact:biweekly_target} per paycheck',
    cta: 'See the math',
    scrollStop: 'one surprisingly small number as the hero',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'sticky-reminders',
    mode: 'CHECKLIST_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_CHECKLIST',
    support: 'The fridge-note system that never slips',
    territory: 'PAPER_ANALOG',
    angle: 'CHECKLIST',
    composition: 'STACKED_CARDS',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'CHECKLIST',
    dominantObject: 'sticky notes',
    visualMetaphor: 'sticky notes on a fridge that run the entire plan',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'STICKY_NOTES',
    densityClass: 'MEDIUM',
    headline: 'Five notes. One funded year.',
    cta: 'Copy all five notes',
    scrollStop: 'hand-placed sticky notes with a checked rhythm',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'notebook-worksheet',
    mode: 'PROCESS_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'BUILD_PLAN',
    support: 'One worksheet line per payday is the whole system',
    territory: 'PAPER_ANALOG',
    angle: 'MINI_WORKSHEET',
    composition: 'LEFT_RAIL',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'WORKSHEET',
    dominantObject: 'worksheet form',
    visualMetaphor: 'a one-page form you fill once and never touch again',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'PAPER_RULED',
    densityClass: 'MEDIUM',
    headline: 'Fill it in once. Auto-pilot after.',
    cta: 'Build your plan',
    scrollStop: 'fill-in-the-blank form with real amounts',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'editorial-quote',
    mode: 'RESULT_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_PLAN',
    support: 'A {fact:annual_goal} year, finished before it starts',
    territory: 'EDITORIAL_PRINT',
    angle: 'OUTCOME',
    composition: 'CENTERED_POSTER',
    typography: 'EDITORIAL_SERIF',
    topology: 'QUOTE',
    dominantObject: 'pull quote',
    visualMetaphor: 'a magazine pull-quote poster about December being paid for',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'TEXT_LINE',
    texture: 'PRINT_POSTER',
    densityClass: 'LOW',
    headline: 'December, already paid for.',
    cta: 'See the full plan',
    scrollStop: 'calm serif manifesto with one hard number',
    dominantFact: 'annual_goal',
  },
  {
    id: 'magazine-column',
    mode: 'PROCESS_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'THE_ROUTINE',
    support: 'How a plain payday habit funds {fact:annual_goal}',
    territory: 'EDITORIAL_PRINT',
    angle: 'TRANSFORMATION',
    composition: 'EDITORIAL_COLUMN',
    typography: 'MAGAZINE_HIERARCHY',
    topology: 'PROCESS',
    dominantObject: 'magazine column',
    visualMetaphor: 'a magazine feature column walking through the routine',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'TEXT_LINE',
    texture: 'PRINT_POSTER',
    densityClass: 'MEDIUM',
    headline: 'The boring routine that works',
    cta: 'Read the routine',
    scrollStop: 'editorial column grid with a bold folio line',
    dominantFact: 'annual_goal',
  },
  {
    id: 'oversized-question',
    mode: 'QUESTION',
    hookKind: 'QUESTION',
    ctaType: 'BOTH_RHYTHMS',
    support: 'Same goal, {fact:annual_goal}. Very different paycheck rhythm.',
    territory: 'EDITORIAL_PRINT',
    angle: 'QUESTION',
    composition: 'ASYMMETRIC_SPLIT',
    typography: 'OVERSIZED_QUESTION',
    topology: 'DECISION',
    dominantObject: 'giant question',
    visualMetaphor: 'a poster that asks one question and answers it twice',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'CORNER_TAB',
    texture: 'MINIMAL_PAPER',
    densityClass: 'MEDIUM',
    headline: 'Monthly or biweekly?',
    cta: 'Compare both',
    scrollStop: 'an oversized question that demands an answer',
    dominantFact: 'annual_goal',
  },
  {
    id: 'minimal-stat',
    mode: 'SURPRISING_NUMBER',
    hookKind: 'NUMBER',
    ctaType: 'THE_ROUTINE',
    support: 'Per paycheck. That is the entire ask.',
    territory: 'SPARSE_PREMIUM',
    angle: 'SURPRISING_NUMBER',
    composition: 'WHITESPACE_LED',
    typography: 'MINIMAL_HEADLINE',
    topology: 'WORKSHEET',
    dominantObject: 'single number',
    visualMetaphor: 'a luxury minimal poster built around one number and its tiny form',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'MINIMAL_PAPER',
    densityClass: 'LOW',
    headline: 'The whole number: {fact:biweekly_target}',
    cta: 'Steal the routine',
    scrollStop: 'extreme whitespace with one precise figure',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'equation-poster',
    mode: 'CURIOSITY_GAP',
    hookKind: 'NUMBER',
    ctaType: 'THE_MATH',
    support: 'The one multiplication behind a {fact:annual_goal} year',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'VISUAL_CALCULATOR',
    composition: 'OVERSIZED_NUMBER',
    typography: 'NUMERIC_DOMINANT',
    topology: 'EQUATION',
    dominantObject: 'giant equation',
    visualMetaphor: 'the whole year solved as one visible multiplication',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'FLAT',
    densityClass: 'LOW',
    headline: '{fact:monthly_target} × {fact:monthly_periods}',
    cta: 'See it solved',
    scrollStop: 'one equation, museum-large',
    dominantFact: 'monthly_target',
  },
  {
    id: 'progress-ring',
    mode: 'RESULT_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'THE_CHECKPOINTS',
    support: '{fact:monthly_target} a month keeps the ring closing',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'MILESTONE_PLAN',
    composition: 'RADIAL_EMPHASIS',
    typography: 'DASHBOARD_SANS',
    topology: 'PROGRESS',
    dominantObject: 'progress ring',
    visualMetaphor: 'a year filling up like a fuel gauge',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'BUTTON_IN_PANEL',
    texture: 'DOT_MATRIX',
    densityClass: 'LOW',
    headline: 'A year you can watch fill',
    cta: 'See the checkpoints',
    scrollStop: 'a ring mid-fill with the goal printed inside',
    dominantFact: 'annual_goal',
  },
  {
    id: 'timeline-rail',
    mode: 'RESULT_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'YEAR_MAP',
    support: 'Every stop on the way to {fact:annual_goal}',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'TIMELINE',
    composition: 'BOTTOM_HEAVY',
    typography: 'CONDENSED_LABEL',
    topology: 'TIMELINE',
    dominantObject: 'timeline',
    visualMetaphor: 'a project timeline where every stop is a funded month',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: 'The {fact:months_count}-month path to funded',
    cta: 'Get the year map',
    scrollStop: 'a clean timeline with dates that are actually dollars',
    dominantFact: 'annual_goal',
  },
  {
    id: 'calendar-plan',
    mode: 'REFERENCE_SAVE',
    hookKind: 'STATEMENT',
    ctaType: 'YEAR_MAP',
    support: 'Twelve small checks, one {fact:annual_goal} year',
    territory: 'FINANCIAL_OBJECT',
    angle: 'CALENDAR_PLAN',
    composition: 'TOP_HEAVY',
    typography: 'CONDENSED_LABEL',
    topology: 'CALENDAR',
    dominantObject: 'calendar grid',
    visualMetaphor: 'a wall calendar where each month is already paid',
    brandTreatment: 'CHIP_ON_PANEL',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'PAPER_RULED',
    densityClass: 'HIGH',
    headline: 'A deposit for every month',
    cta: 'Get the year map',
    scrollStop: 'a satisfying fully-checked calendar',
    dominantFact: 'monthly_target',
  },
  {
    id: 'challenge-calendar',
    mode: 'QUICK_WIN',
    hookKind: 'STATEMENT',
    ctaType: 'THE_CHALLENGE',
    support: 'One checkbox a month to {fact:annual_goal}',
    territory: 'FINANCIAL_OBJECT',
    angle: 'CHALLENGE',
    composition: 'MODULAR_GRID',
    typography: 'RECEIPT_MONO',
    topology: 'CALENDAR',
    dominantObject: 'challenge tracker',
    visualMetaphor: 'a challenge tracker that ends with the year paid off',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'CORNER_TAB',
    texture: 'SPREADSHEET_GRID',
    densityClass: 'HIGH',
    headline: 'The {fact:months_count}-month funding challenge',
    cta: 'See the rules',
    scrollStop: 'a tracker that looks winnable',
    dominantFact: 'annual_goal',
  },
  {
    id: 'process-diagonal',
    mode: 'PROCESS_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'HOW_IT_WORKS',
    support: 'The whole system in three steps',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'SIMPLE_PROCESS',
    composition: 'DIAGONAL_PROGRESSION',
    typography: 'CONDENSED_LABEL',
    topology: 'PROCESS',
    dominantObject: 'stepped path',
    visualMetaphor: 'three steps that literally step down the canvas',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: 'Three moves. Funded year.',
    cta: 'See how it works',
    scrollStop: 'a diagonal staircase of numbered moves',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'process-editorial',
    mode: 'PROCESS_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'THE_ROUTINE',
    support: 'A three-step payday routine that ends at {fact:annual_goal}',
    territory: 'EDITORIAL_PRINT',
    angle: 'SIMPLE_PROCESS',
    composition: 'ASYMMETRIC_SPLIT',
    typography: 'EDITORIAL_SERIF',
    topology: 'PROCESS',
    dominantObject: 'numbered column',
    visualMetaphor: 'a broadsheet explainer column with numbered moves',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'TEXT_LINE',
    texture: 'PRINT_POSTER',
    densityClass: 'MEDIUM',
    headline: 'First, pay the year',
    cta: 'Read the routine',
    scrollStop: 'serif numbers leading the eye down a column',
    dominantFact: 'annual_goal',
  },
  {
    id: 'comparison-split',
    mode: 'COMPARISON_TEASE',
    hookKind: 'STATEMENT',
    ctaType: 'COMPARE_OPTIONS',
    support: '{fact:monthly_target} monthly or {fact:biweekly_target} a paycheck',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'COMPARISON',
    composition: 'ASYMMETRIC_SPLIT',
    typography: 'NUMERIC_DOMINANT',
    topology: 'COMPARISON',
    dominantObject: 'versus panel',
    visualMetaphor: 'two prices side by side, same destination',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: 'Same goal. Two rhythms.',
    cta: 'Compare the two',
    scrollStop: 'two big numbers in a face-off',
    dominantFact: 'monthly_target',
  },
  {
    id: 'checklist-utility',
    mode: 'CHECKLIST_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_CHECKLIST',
    support: 'Five lines between you and a funded year',
    territory: 'PAPER_ANALOG',
    angle: 'CHECKLIST',
    composition: 'MODULAR_GRID',
    typography: 'CONDENSED_LABEL',
    topology: 'CHECKLIST',
    dominantObject: 'checkbox card',
    visualMetaphor: 'a utility checklist card with ticks already starting',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'BUTTON_IN_PANEL',
    texture: 'MINIMAL_PAPER',
    densityClass: 'MEDIUM',
    headline: 'The plain checklist that works',
    cta: 'See the checklist',
    scrollStop: 'ticks already placed invite completion',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'myth-poster',
    mode: 'MISTAKE',
    hookKind: 'STATEMENT',
    ctaType: 'THE_FIX',
    support: 'A {fact:annual_goal} year is built from {fact:biweekly_target} paychecks',
    territory: 'EDITORIAL_PRINT',
    angle: 'MYTH_FACT',
    composition: 'BOTTOM_HEAVY',
    typography: 'MAGAZINE_HIERARCHY',
    topology: 'QUOTE',
    dominantObject: 'myth headline',
    visualMetaphor: 'a cover line that debunks a money myth in one glance',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'TEXT_LINE',
    texture: 'PRINT_POSTER',
    densityClass: 'LOW',
    headline: 'Myth: saving needs windfalls',
    cta: 'See the fix',
    scrollStop: 'a myth struck through by a real figure',
    dominantFact: 'annual_goal',
  },
  {
    id: 'mistake-sticky',
    mode: 'MISTAKE',
    hookKind: 'STATEMENT',
    ctaType: 'THE_FIX',
    support: 'Payday-first beats leftovers — by {fact:annual_goal} a year',
    territory: 'PAPER_ANALOG',
    angle: 'MISTAKE_TO_AVOID',
    composition: 'LEFT_RAIL',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'PROCESS',
    dominantObject: 'corrected note',
    visualMetaphor: 'a wrong habit crossed out and replaced on paper',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'STICKY_NOTES',
    densityClass: 'MEDIUM',
    headline: 'Stop saving what is left',
    cta: 'See the fix',
    scrollStop: 'a crossed-out habit everyone recognizes',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'before-after',
    mode: 'BEFORE_AFTER',
    hookKind: 'STATEMENT',
    ctaType: 'THE_AFTER',
    support: 'The same year, planned on one payday',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'BEFORE_AFTER',
    composition: 'BOTTOM_HEAVY',
    typography: 'NUMERIC_DOMINANT',
    topology: 'COMPARISON',
    dominantObject: 'split panel',
    visualMetaphor: 'hoping versus automated, side by side',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'DOT_MATRIX',
    densityClass: 'MEDIUM',
    headline: 'Before: hoping. After: {fact:annual_goal}.',
    cta: 'See the after',
    scrollStop: 'a stark before/after split',
    dominantFact: 'annual_goal',
  },
  {
    id: 'what-if-equation',
    mode: 'QUESTION',
    hookKind: 'QUESTION',
    ctaType: 'THE_MATH',
    support: 'The answer is one multiplication',
    territory: 'EDITORIAL_PRINT',
    angle: 'WHAT_IF',
    composition: 'BOTTOM_HEAVY',
    typography: 'OVERSIZED_QUESTION',
    topology: 'EQUATION',
    dominantObject: 'what-if sum',
    visualMetaphor: 'a what-if question answered by an equation',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'CORNER_TAB',
    texture: 'MINIMAL_PAPER',
    densityClass: 'LOW',
    headline: 'What if payday paid the year?',
    cta: 'See how it works',
    scrollStop: 'a question whose answer is a number',
    dominantFact: 'monthly_target',
  },
  {
    id: 'rule-of-thumb',
    mode: 'PROMISE',
    hookKind: 'STATEMENT',
    ctaType: 'THE_ROUTINE',
    support: '{fact:biweekly_target} every payday is the entire rule',
    territory: 'SPARSE_PREMIUM',
    angle: 'RULE_OF_THUMB',
    composition: 'WHITESPACE_LED',
    typography: 'MINIMAL_HEADLINE',
    topology: 'PROCESS',
    dominantObject: 'single rule',
    visualMetaphor: 'one rule, set in museum whitespace',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'MINIMAL_PAPER',
    densityClass: 'LOW',
    headline: 'Pay the year first',
    cta: 'Steal the routine',
    scrollStop: 'one sentence worth stopping for',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'quick-ref-strip',
    mode: 'QUICK_WIN',
    hookKind: 'NUMBER',
    ctaType: 'SAVE_REFERENCE',
    support: '{fact:monthly_target} a month is the whole trick',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'QUICK_REFERENCE',
    composition: 'STACKED_CARDS',
    typography: 'CONDENSED_LABEL',
    topology: 'STATS',
    dominantObject: 'reference strip',
    visualMetaphor: 'a cheat-sheet strip worth screenshotting',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: 'Screenshot this plan',
    cta: 'Save the reference',
    scrollStop: 'an explicitly screenshot-worthy strip',
    dominantFact: 'monthly_target',
  },
  {
    id: 'surprise-number',
    promiseCadence: 'BIWEEKLY',
    mode: 'SURPRISING_NUMBER',
    hookKind: 'NUMBER',
    ctaType: 'FULL_PLAN',
    support: 'The surprisingly small cost of a {fact:annual_goal} year',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'SURPRISING_NUMBER',
    composition: 'OVERSIZED_NUMBER',
    typography: 'NUMERIC_DOMINANT',
    topology: 'WORKSHEET',
    dominantObject: 'giant figure',
    visualMetaphor: 'the smallest useful number, printed enormous above its own tiny worksheet',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'FLAT',
    densityClass: 'LOW',
    headline: 'Per paycheck: {fact:biweekly_target}',
    cta: 'See the full plan',
    scrollStop: 'one giant exact figure',
    dominantFact: 'biweekly_target',
  },
  {
    id: 'field-notes',
    mode: 'RESULT_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'THE_NOTES',
    support: 'Each funded checkpoint, logged by hand',
    territory: 'PAPER_ANALOG',
    angle: 'OUTCOME',
    composition: 'BOTTOM_HEAVY',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'TIMELINE',
    dominantObject: 'field journal',
    visualMetaphor: 'field notes logging each funded checkpoint',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'ARROW_LED',
    texture: 'PAPER_RULED',
    densityClass: 'MEDIUM',
    headline: 'Field notes to {fact:annual_goal}',
    cta: 'Read the notes',
    scrollStop: 'a journal spine with real checkpoints',
    dominantFact: 'annual_goal',
  },
  {
    id: 'collage-plan',
    mode: 'PROCESS_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'BUILD_PLAN',
    support: 'Three cards carry the whole {fact:annual_goal} year',
    territory: 'COLLAGE_COMPOSITION',
    angle: 'MINI_WORKSHEET',
    composition: 'MODULAR_GRID',
    typography: 'CONDENSED_LABEL',
    topology: 'WORKSHEET',
    dominantObject: 'taped cards',
    visualMetaphor: 'a scrapbook plan taped to a wall',
    brandTreatment: 'CHIP_ON_PANEL',
    ctaTreatment: 'BUTTON_IN_PANEL',
    texture: 'COLLAGE_TAPED',
    densityClass: 'MEDIUM',
    headline: 'The plan, taped to the wall',
    cta: 'Build your version',
    scrollStop: 'taped paper cards with real amounts',
    dominantFact: 'monthly_target',
  },
  // V5.1 capacity growth: the first six compositions a mature project
  // exhausts are re-opened by six genuinely NEW ideas (fresh angle, metaphor,
  // canvas division and copy) — the library grows with the project instead of
  // starving the planner into duplicates or false capacity failures.
  {
    id: 'priority-order',
    mode: 'REFERENCE_SAVE',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_CHECKLIST',
    support: 'The order that keeps every goal funded',
    territory: 'PAPER_ANALOG',
    angle: 'CHECKLIST',
    composition: 'LEFT_RAIL',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'CHECKLIST',
    dominantObject: 'priority checklist',
    visualMetaphor: 'a triage list that funds goals in the right order',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'PAPER_RULED',
    densityClass: 'HIGH',
    headline: 'Fund them in this order',
    cta: 'Get the priority list',
    scrollStop: 'a numbered triage list worth keeping',
    dominantFact: 'monthly_target',
  },
  {
    id: 'weekly-pace',
    mode: 'PARTIAL_REVEAL',
    hookKind: 'NUMBER',
    ctaType: 'FULL_BREAKDOWN',
    support: 'One transfer at a time, right on schedule',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'MILESTONE_PLAN',
    composition: 'RIGHT_RAIL',
    typography: 'NUMERIC_DOMINANT',
    topology: 'PROGRESS',
    dominantObject: 'pace bar',
    visualMetaphor: 'a pace bar that fills exactly on schedule',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'DOT_MATRIX',
    densityClass: 'MEDIUM',
    headline: 'Watch the year fill up',
    cta: 'See the full timeline',
    scrollStop: 'a progress bar mid-fill with the year at stake',
    dominantFact: 'annual_goal',
  },
  {
    id: 'twelve-transfers',
    mode: 'PROMISE',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_PLAN',
    support: 'The whole year is one repeated decision',
    territory: 'EDITORIAL_PRINT',
    angle: 'RULE_OF_THUMB',
    composition: 'CENTERED_POSTER',
    typography: 'EDITORIAL_SERIF',
    topology: 'QUOTE',
    dominantObject: 'mantra poster',
    visualMetaphor: 'a print poster whose one line carries the year',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'TEXT_LINE',
    texture: 'PRINT_POSTER',
    densityClass: 'LOW',
    headline: 'Twelve deposits. One done year.',
    cta: 'Read the full plan',
    scrollStop: 'a calm manifesto line with one hard number',
    dominantFact: 'annual_goal',
  },
  {
    id: 'orbit-goal',
    mode: 'PARTIAL_REVEAL',
    hookKind: 'NUMBER',
    ctaType: 'FULL_BREAKDOWN',
    support: 'Watch each month arrive on schedule',
    territory: 'DIGITAL_UI',
    angle: 'MILESTONE_PLAN',
    composition: 'RADIAL_EMPHASIS',
    typography: 'DASHBOARD_SANS',
    topology: 'TIMELINE',
    dominantObject: 'radial milestone track',
    visualMetaphor: 'the year arranged around one dominant figure',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'DOT_MATRIX',
    densityClass: 'MEDIUM',
    headline: 'The year, to scale',
    cta: 'See every milestone',
    scrollStop: 'milestones arranged around one dominant figure',
    dominantFact: 'annual_goal',
  },
  {
    id: 'deposit-cards',
    mode: 'PARTIAL_REVEAL',
    hookKind: 'NUMBER',
    ctaType: 'FULL_BREAKDOWN',
    support: 'Each card is one deposit, kept',
    territory: 'FINANCIAL_OBJECT',
    angle: 'TRANSFORMATION',
    composition: 'STACKED_CARDS',
    typography: 'RECEIPT_MONO',
    topology: 'LEDGER',
    dominantObject: 'stacked month cards',
    visualMetaphor: 'twelve month cards stacking toward the total',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'RECEIPT_JAGGED',
    densityClass: 'HIGH',
    headline: 'Month by month, funded',
    cta: 'See every month',
    scrollStop: 'a satisfying stack of kept deposits',
    dominantFact: 'monthly_target',
  },
  {
    id: 'quiet-math',
    mode: 'PROMISE',
    hookKind: 'NUMBER',
    ctaType: 'HOW_IT_WORKS',
    support: 'The whole year in one honest multiplication',
    territory: 'SPARSE_PREMIUM',
    angle: 'VISUAL_CALCULATOR',
    composition: 'WHITESPACE_LED',
    typography: 'MINIMAL_HEADLINE',
    topology: 'EQUATION',
    dominantObject: 'quiet equation',
    visualMetaphor: 'one multiplication set in museum whitespace',
    brandTreatment: 'FOOTER_ONLY',
    ctaTreatment: 'TEXT_LINE',
    texture: 'MINIMAL_PAPER',
    densityClass: 'LOW',
    headline: 'Small math, big year',
    cta: 'Walk through the math',
    scrollStop: 'one equation with nothing else to look at',
    dominantFact: 'monthly_target',
  },
  // V6.1 axis-depth growth: late-stage projects exhaust the SPEC-AXIS space
  // (hook/family caps) before they exhaust conceptIds — the Batch 11 pool of
  // 6 mapped to HOW_TO×4 with TABLE×3, a maximum of 4 under the ≤2 caps.
  // These six land in the under-covered hook cells (CURIOSITY, COMPARISON,
  // WARNING, CHALLENGE, LIST, QUESTION) and non-TABLE families.
  {
    id: 'myth-vs-math',
    mode: 'CURIOSITY_GAP',
    hookKind: 'NUMBER',
    ctaType: 'THE_MATH',
    support: 'What a {fact:annual_goal} year is actually made of',
    territory: 'DIGITAL_UI',
    angle: 'MYTH_FACT',
    composition: 'BOTTOM_HEAVY',
    typography: 'DASHBOARD_SANS',
    topology: 'STATS',
    dominantObject: 'myth-busting figure',
    visualMetaphor: 'one giant figure that debunks the windfall story',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'DOT_MATRIX',
    densityClass: 'MEDIUM',
    headline: 'The myth about {fact:annual_goal}',
    cta: 'See the real math',
    scrollStop: 'one figure that contradicts the assumption',
    dominantFact: 'annual_goal',
  },
  {
    id: 'two-paths-two-weeks',
    mode: 'COMPARISON_TEASE',
    hookKind: 'STATEMENT',
    ctaType: 'COMPARE_OPTIONS',
    support: 'Same {fact:annual_goal} goal, two very different rhythms',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'COMPARISON',
    composition: 'LEFT_RAIL',
    typography: 'NUMERIC_DOMINANT',
    topology: 'COMPARISON',
    dominantObject: 'versus pair',
    visualMetaphor: 'two deposit rhythms face to face in one column',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'FLAT',
    densityClass: 'MEDIUM',
    headline: 'Two rhythms, one goal',
    cta: 'Compare the rhythms',
    scrollStop: 'two numbers in a face-off down the page',
    dominantFact: 'monthly_target',
  },
  {
    id: 'warning-signs',
    mode: 'MISTAKE',
    hookKind: 'STATEMENT',
    ctaType: 'THE_FIX',
    support: 'The saving patterns that quietly fail',
    territory: 'PAPER_ANALOG',
    angle: 'MISTAKE_TO_AVOID',
    composition: 'TOP_HEAVY',
    typography: 'CONDENSED_LABEL',
    topology: 'CHECKLIST',
    dominantObject: 'warning list',
    visualMetaphor: 'a warning card listing the quiet failure modes',
    brandTreatment: 'MASTHEAD_CENTER',
    ctaTreatment: 'TEXT_LINE',
    texture: 'STICKY_NOTES',
    densityClass: 'MEDIUM',
    headline: 'The signs you are saving wrong',
    cta: 'Get the fixes',
    scrollStop: 'a warning list that names quiet failures',
    dominantFact: 'monthly_target',
  },
  {
    id: 'first-ninety-days',
    mode: 'CHECKLIST_PREVIEW',
    hookKind: 'NUMBER',
    ctaType: 'THE_CHALLENGE',
    support: 'The first deposit is the hardest — schedule it',
    territory: 'PAPER_ANALOG',
    angle: 'CHALLENGE',
    composition: 'MODULAR_GRID',
    typography: 'RECEIPT_MONO',
    topology: 'CALENDAR',
    dominantObject: 'challenge grid',
    visualMetaphor: 'a challenge calendar with the first squares called out',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'PILL_BOTTOM',
    texture: 'PAPER_RULED',
    densityClass: 'MEDIUM',
    headline: 'Take the deposit challenge',
    cta: 'Start the challenge',
    scrollStop: 'a challenge grid daring you to begin',
    dominantFact: 'monthly_target',
  },
  {
    id: 'save-more-list',
    mode: 'CHECKLIST_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'FULL_CHECKLIST',
    support: 'A five-minute check that finds real money',
    territory: 'PAPER_ANALOG',
    angle: 'CHECKLIST',
    composition: 'TOP_HEAVY',
    typography: 'WORKSHEET_HIERARCHY',
    topology: 'CHECKLIST',
    dominantObject: 'savings checklist',
    visualMetaphor: 'a sticky-note checklist of quick savings wins',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'STICKY_NOTES',
    densityClass: 'HIGH',
    headline: 'The five-minute savings check',
    cta: 'Get the checklist',
    scrollStop: 'a checklist you can run before coffee',
    dominantFact: 'monthly_target',
  },
  {
    id: 'what-if-weekly',
    mode: 'CURIOSITY_GAP',
    hookKind: 'NUMBER',
    ctaType: 'HOW_IT_WORKS',
    support: 'One automatic transfer, the whole year handled',
    territory: 'SPARSE_PREMIUM',
    angle: 'WHAT_IF',
    composition: 'STACKED_CARDS',
    typography: 'EDITORIAL_SERIF',
    topology: 'STATS',
    dominantObject: 'quiet automation figure',
    visualMetaphor: 'the year running itself, framed by one figure',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'TEXT_LINE',
    texture: 'MINIMAL_PAPER',
    densityClass: 'LOW',
    headline: 'What if it ran itself?',
    cta: 'See how it works',
    scrollStop: 'one question, one figure, one answer',
    dominantFact: 'monthly_target',
  },
  {
    id: 'dot-matrix-goals',
    mode: 'RESULT_PREVIEW',
    hookKind: 'STATEMENT',
    ctaType: 'SET_MILESTONES',
    support: '{fact:monthly_target} a month makes each one automatic',
    territory: 'DATA_INFOGRAPHIC',
    angle: 'MILESTONE_PLAN',
    composition: 'DIAGONAL_PROGRESSION',
    typography: 'DASHBOARD_SANS',
    topology: 'TIMELINE',
    dominantObject: 'dot grid',
    visualMetaphor: 'a dot-matrix chart of milestones arriving',
    brandTreatment: 'MASTHEAD_TOP',
    ctaTreatment: 'ARROW_LED',
    texture: 'DOT_MATRIX',
    densityClass: 'MEDIUM',
    headline: 'Milestones you can watch arrive',
    cta: 'Set milestones',
    scrollStop: 'dots filling toward a goal line',
    dominantFact: 'annual_goal',
  },
];

/** Per-seed promise cadence overrides (hook-quoted cadence must win). */
export const SEED_PROMISE_CADENCE: Record<string, string> = Object.fromEntries(
  CONCEPT_LIBRARY.filter((s) => s.promiseCadence).map((s) => [s.id, s.promiseCadence!]),
);

export function conceptFromSeed(seed: ConceptSeed, salt: string): ConceptPlan {
  return parseConceptPlan({
    conceptId: seed.id,
    territory: seed.territory,
    angle: seed.angle,
    composition: seed.composition,
    typography: seed.typography,
    topology: seed.topology,
    densityClass: seed.densityClass,
    dominantObject: seed.dominantObject,
    visualMetaphor: seed.visualMetaphor,
    brandTreatment: seed.brandTreatment,
    ctaTreatment: seed.ctaTreatment,
    texture: seed.texture,
    scrollStopMechanism: seed.scrollStop,
    avoidPatterns: [
      'centered logo chip',
      'identical pill CTA',
      'same headline band as every other pin',
    ],
    headlineTemplate: seed.headline,
    ctaTemplate: seed.cta,
    factBindings: [
      { ref: seed.dominantFact, role: 'DOMINANT' },
      { ref: 'annual_goal', role: 'SUPPORT' },
    ],
    mediaTreatment: 'CODE',
    communicationMode: seed.mode,
    primaryHookKind: seed.hookKind,
    ctaType: seed.ctaType,
    supportTemplate: seed.support,
    seedSalt: salt.slice(0, 24),
  });
}

/** Topologies that need exactly-twelve-month facts for cent-exact totals. */
const TWELVE_MONTH_TOPOLOGIES = new Set(['LEDGER', 'CALENDAR', 'EQUATION']);

export interface FallbackPlanResult {
  concepts: ConceptPlan[];
  diversity: ReturnType<typeof evaluateBatchDiversity>;
  selection: {
    id: string;
    tier: 'PROVEN' | 'UNDERUSED' | 'EXPLORATORY' | 'FILL';
    penalty: number;
  }[];
  replans: number;
  reason?: string;
}

export function planDeterministicConcepts(input: {
  facts: CreativeFactSheet;
  articleSeed: string;
  history?: RecencyUsage;
  count?: number;
  /** Concept ids to hard-avoid (e.g. recent published concepts). */
  forbiddenConceptIds?: ReadonlySet<string>;
  /** Unique per-batch entropy (requestId): decorrelates consecutive batches. */
  rotationSeed?: string;
}): FallbackPlanResult {
  const count = input.count ?? 6;
  const history = input.history ?? emptyRecencyUsage();
  const forbidden = input.forbiddenConceptIds ?? new Set<string>();
  const hashed = (value: string) =>
    createHash('sha256').update(`${input.articleSeed}:${value}`).digest();
  const seeds = CONCEPT_LIBRARY.filter((seed) => {
    if (forbidden.has(seed.id)) return false;
    if (TWELVE_MONTH_TOPOLOGIES.has(seed.topology) && input.facts.months !== 12) return false;
    return true;
  });
  // Penalized, seeded ordering (stable per article, shifts with history).
  const scored = seeds
    .map((seed) => {
      const plan = conceptFromSeed(seed, input.articleSeed);
      const fp = fingerprintOf(plan);
      const penalty = recencyPenalty(fp, history);
      const uses = history.conceptKey.get(fingerprintKey(fp)) ?? 0;
      const jitter = (hashed(seed.id)[0]! % 100) / 100;
      return { seed, plan, fp, penalty: penalty + jitter * 0.5, uses };
    })
    .filter((c) => !conceptTerritoryCoherent(c.plan).length)
    .sort((a, b) => a.penalty - b.penalty);

  // Per-batch rotation: the caller supplies unique batch entropy (production
  // passes the worker requestId) so consecutive batches walk different parts
  // of the least-used stratum instead of the same head. All tier pools
  // derive from the rotated order.
  const fillRotation =
    createHash('sha256')
      .update(String(input.rotationSeed ?? input.articleSeed))
      .digest()[0]! % Math.max(1, scored.length);
  const rotated = [...scored.slice(fillRotation), ...scored.slice(0, fillRotation)];
  const used = rotated.filter((c) => c.uses > 0);
  const neverUsed = rotated.filter((c) => c.uses === 0);
  // Controlled exploration: 2 proven (recently used), 2 underused + 1
  // exploratory drawn from the never-used pool at a rotation offset that
  // advances with cumulative project usage — successive batches for the SAME
  // article walk further into unused territory instead of freezing on one
  // cohort. The rest fill by lowest penalty.
  const neverOffset =
    createHash('sha256')
      .update(`never:${input.rotationSeed ?? input.articleSeed}`)
      .digest()[0]! % Math.max(1, neverUsed.length);
  const tierOrder: ('PROVEN' | 'UNDERUSED' | 'EXPLORATORY' | 'FILL')[] = [
    'PROVEN',
    'PROVEN',
    'UNDERUSED',
    'UNDERUSED',
    'EXPLORATORY',
  ];
  const chosen: {
    entry: (typeof scored)[number];
    tier: 'PROVEN' | 'UNDERUSED' | 'EXPLORATORY' | 'FILL';
  }[] = [];
  const taken = new Set<string>();
  let neverCursor = 0;
  for (const tier of tierOrder.slice(0, Math.min(tierOrder.length, count))) {
    const entry =
      tier === 'PROVEN'
        ? used.find((c) => !taken.has(c.seed.id))
        : neverUsed[(neverOffset + neverCursor++) % Math.max(1, neverUsed.length)];
    if (entry && !taken.has(entry.seed.id)) {
      chosen.push({ entry, tier });
      taken.add(entry.seed.id);
    }
  }
  for (const entry of rotated)
    if (chosen.length < count && !taken.has(entry.seed.id)) {
      chosen.push({ entry, tier: 'FILL' });
      taken.add(entry.seed.id);
    }

  // Counting greedy to a contract-satisfying cohort: compositions/angles/
  // typographies may repeat at most twice (the contract needs >=4/6, >=4/6,
  // >=3/6 distinct), geometry (composition+topology) is unique per member,
  // and fingerprints never repeat. Tier picks seed the cohort; the rotated
  // order fills the rest; one relaxation pass refills if the caps underfill.
  const asMembers = (list: typeof chosen) =>
    list.map(
      (c) =>
        ({
          fingerprint: c.entry.fp,
          structuralSignature: `${c.entry.seed.composition}/${c.entry.seed.topology}/${c.entry.seed.typography}`,
          mediaTreatment: 'CODE',
        }) as DiversityMember,
    );
  const fill = (relaxed: boolean) => {
    const cohortInner: typeof chosen = [];
    const comp = new Map<string, number>(),
      ang = new Map<string, number>(),
      typ = new Map<string, number>(),
      ter = new Map<string, number>();
    const geo = new Set<string>(),
      fps = new Set<string>();
    // Compositions are STRICTLY distinct: two concepts sharing a
    // composition share the whole chrome geometry (headline/brand/cta
    // zones) and STRUCT-block at >=0.85 (measured 0.87 for two
    // MODULAR_GRID concepts). Angle may repeat once (2+1+1+1+1);
    // typography may repeat twice (>=3/6 distinct). Territory caps at 2:
    // a cohort dominated by one territory reads as one visual world.
    let angDoubled = false,
      typDoubled = 0;
    for (const pick of [
      ...chosen,
      ...rotated.map((entry) => ({ entry, tier: 'FILL' as const })),
    ] as typeof chosen) {
      if (cohortInner.length === count) break;
      const seed = pick.entry.seed;
      const geoKey = `${seed.composition}/${seed.topology}`;
      if (geo.has(geoKey) || fps.has(fingerprintKey(pick.entry.fp))) continue;
      const compCount = comp.get(seed.composition) ?? 0;
      const angCount = ang.get(seed.angle) ?? 0;
      const typCount = typ.get(seed.typography) ?? 0;
      const terCount = ter.get(seed.territory) ?? 0;
      if (!relaxed) {
        if (compCount >= 1) continue;
        if (angCount >= 2 || (angCount === 1 && angDoubled)) continue;
        if (typCount >= 2 || (typCount === 1 && typDoubled >= 2)) continue;
        if (terCount >= 2) continue;
      }
      cohortInner.push(pick);
      geo.add(geoKey);
      fps.add(fingerprintKey(pick.entry.fp));
      comp.set(seed.composition, compCount + 1);
      ang.set(seed.angle, angCount + 1);
      typ.set(seed.typography, typCount + 1);
      ter.set(seed.territory, terCount + 1);
      if (angCount === 1) angDoubled = true;
      if (typCount === 1) typDoubled++;
    }
    return cohortInner;
  };
  let cohort = fill(false);
  let report = evaluateBatchDiversity(asMembers(cohort));
  const replans = report.passed ? 0 : 1;
  if (!report.passed || cohort.length < count) {
    const relaxed = fill(true);
    if (
      relaxed.length > cohort.length ||
      (relaxed.length === cohort.length &&
        evaluateBatchDiversity(asMembers(relaxed)).passed &&
        !report.passed)
    ) {
      cohort = relaxed;
      report = evaluateBatchDiversity(asMembers(cohort));
    }
  }
  return {
    concepts: cohort.map((c) => c.entry.plan),
    diversity: report,
    selection: cohort.map((c) => ({
      id: c.entry.seed.id,
      tier: c.tier,
      penalty: Math.round(c.entry.penalty * 100) / 100,
    })),
    replans,
    reason: report.passed ? undefined : `DIVERSITY_CAPACITY: ${report.violations.join('; ')}`,
  };
}
