/**
 * V4.3 concept semantic contracts — the hard semantic QA vocabulary for
 * design-plan creatives. Mirrors the Golden contract shape so
 * validateSemanticPromise / validateSemanticManifest run unchanged: the
 * concept's information topology determines which roles, facts and promise
 * kinds a rendered body must exhibit.
 */
import type { RecipeSemanticContract } from '../semantic-model';

export const CONCEPT_SEMANTIC_CONTRACTS: Record<string, RecipeSemanticContract> = {
  'topology:PROCESS': {
    kinds: ['PROCESS', 'CHECKLIST'],
    cadences: ['ANNUAL', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'biweekly_target'],
    roles: { STEP: 3, CONTRIBUTION: 1, GOAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Ordered payday routine with biweekly contribution and the funded goal.',
  },
  'topology:LEDGER': {
    kinds: ['REFERENCE', 'BREAKDOWN'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    // Rows are optional: a partial-reveal receipt leads with the TOTAL hero
    // and a single canonical deposit line (content budget), a full reference
    // ledger renders JAN-DEC rows.
    roles: { TOTAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Month-by-month ledger whose visible total is cent-exact.',
  },
  'topology:COMPARISON': {
    kinds: ['COMPARISON', 'DECISION'],
    cadences: ['MIXED_ALTERNATIVES', 'ANNUAL', 'MONTHLY', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'monthly_target', 'biweekly_target'],
    roles: { QUESTION: 1, BRANCH: 2, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Two cadence alternatives toward the same goal, one question.',
  },
  'topology:DECISION': {
    kinds: ['DECISION', 'COMPARISON'],
    cadences: ['MIXED_ALTERNATIVES', 'ANNUAL', 'MONTHLY', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'monthly_target', 'biweekly_target'],
    roles: { QUESTION: 1, BRANCH: 2, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'A decision with exactly one question and two labeled outcomes.',
  },
  'topology:EQUATION': {
    kinds: ['EQUATION'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { OPERAND: 1, PERIOD_COUNT: 1, RESULT: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Rounded contribution × actual periods = exact cent sum.',
  },
  'topology:PROGRESS': {
    kinds: ['PROGRESS'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Illustrative progress with goal and monthly contribution bound.',
  },
  'topology:CALENDAR': {
    kinds: ['REFERENCE', 'BREAKDOWN'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { LEDGER_ROW: 6, TOTAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Twelve checked months with a cent-exact year total.',
  },
  'topology:STATS': {
    kinds: ['REFERENCE', 'EDITORIAL'],
    cadences: ['ANNUAL', 'MONTHLY', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'monthly_target', 'biweekly_target'],
    roles: { CONTRIBUTION: 2, GOAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Canonical reference values for month, paycheck and year.',
  },
  'topology:QUOTE': {
    kinds: ['EDITORIAL'],
    cadences: ['ANNUAL'],
    requiredFacts: ['annual_goal'],
    roles: { GOAL: 1, CONTEXT: 1 },
    referenceValues: 1,
    summary: 'Editorial line grounded by the annual goal figure.',
  },
  'topology:WORKSHEET': {
    kinds: ['REFERENCE'],
    cadences: ['ANNUAL', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'biweekly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'A fill-once plan sheet with goal and per-paycheck amounts.',
  },
  'topology:CHECKLIST': {
    kinds: ['CHECKLIST'],
    cadences: ['ANNUAL', 'BIWEEKLY'],
    requiredFacts: ['biweekly_target'],
    roles: { STEP: 3, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 1,
    summary: 'Concrete article-bound checklist actions with a bound figure.',
  },
  'topology:TIMELINE': {
    kinds: ['PROGRESS'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { MILESTONE: 3, GOAL: 1, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary: 'Percentage milestones ending at the funded goal.',
  },
};

/** Promise defaults per topology for the deterministic path. */
export const TOPOLOGY_PROMISES: Record<
  string,
  { kind: string; cadence: string; factIds: string[]; progress?: 'ILLUSTRATIVE' }
> = {
  PROCESS: { kind: 'PROCESS', cadence: 'BIWEEKLY', factIds: ['biweekly_target', 'annual_goal'] },
  LEDGER: { kind: 'REFERENCE', cadence: 'MONTHLY', factIds: ['monthly_target', 'annual_goal'] },
  COMPARISON: {
    kind: 'COMPARISON',
    cadence: 'MIXED_ALTERNATIVES',
    factIds: ['monthly_target', 'biweekly_target', 'annual_goal'],
  },
  DECISION: {
    kind: 'DECISION',
    cadence: 'MIXED_ALTERNATIVES',
    factIds: ['monthly_target', 'biweekly_target', 'annual_goal'],
  },
  EQUATION: { kind: 'EQUATION', cadence: 'MONTHLY', factIds: ['monthly_target', 'annual_goal'] },
  PROGRESS: {
    kind: 'PROGRESS',
    cadence: 'MONTHLY',
    factIds: ['monthly_target', 'annual_goal'],
    progress: 'ILLUSTRATIVE',
  },
  CALENDAR: { kind: 'REFERENCE', cadence: 'MONTHLY', factIds: ['monthly_target', 'annual_goal'] },
  STATS: {
    kind: 'REFERENCE',
    cadence: 'ANNUAL',
    factIds: ['monthly_target', 'biweekly_target', 'annual_goal'],
  },
  QUOTE: { kind: 'EDITORIAL', cadence: 'ANNUAL', factIds: ['annual_goal'] },
  WORKSHEET: {
    kind: 'REFERENCE',
    cadence: 'BIWEEKLY',
    factIds: ['biweekly_target', 'annual_goal'],
  },
  CHECKLIST: { kind: 'CHECKLIST', cadence: 'BIWEEKLY', factIds: ['biweekly_target'] },
  TIMELINE: {
    kind: 'PROGRESS',
    cadence: 'MONTHLY',
    factIds: ['monthly_target', 'annual_goal'],
    progress: 'ILLUSTRATIVE',
  },
};

/** Concept families are addressed as `concept:<conceptId>` in manifests. */
export function conceptContractKeyFor(topology: string): string {
  return `topology:${topology}`;
}
