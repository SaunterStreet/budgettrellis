/** Meaning, independent of geometry. These declarations do not certify a recipe visually. */
import { z } from 'zod';
import type { GoldenFamily } from '../design-lab/contracts';
export const SEMANTIC_VERSION = 'golden-semantics@v1';
export const semanticPromiseSchema = z
  .object({
    kind: z.enum([
      'EDITORIAL',
      'CHECKLIST',
      'PROCESS',
      'REFERENCE',
      'COMPARISON',
      'DECISION',
      'PROGRESS',
      'BREAKDOWN',
      'EQUATION',
    ]),
    cadence: z.enum([
      'UNSPECIFIED',
      'DAILY',
      'WEEKLY',
      'BIWEEKLY',
      'TWICE_MONTHLY',
      'MONTHLY',
      'ANNUAL',
      'MIXED_ALTERNATIVES',
    ]),
    factIds: z.array(z.string().max(40)).max(5),
    progress: z.enum(['ILLUSTRATIVE', 'ACTUAL']).optional(),
  })
  .strict();
export type SemanticPromise = z.infer<typeof semanticPromiseSchema>;
export type SemanticCadence = SemanticPromise['cadence'];
export type SemanticRole =
  | 'GOAL'
  | 'CONTRIBUTION'
  | 'CONTEXT'
  | 'ACTION'
  | 'STEP'
  | 'QUESTION'
  | 'BRANCH'
  | 'MILESTONE'
  | 'LEDGER_ROW'
  | 'TOTAL'
  | 'OPERAND'
  | 'RESULT'
  | 'PERIOD_COUNT';
export interface SemanticNode {
  role: SemanticRole;
  regions: string[];
  text: string;
  factId?: string;
  value?: number;
  cadence?: SemanticCadence;
  specificity?: 'FACT_BOUND' | 'ARTICLE_ACTION_BOUND' | 'GENERIC_ACTION';
}
export interface SemanticManifest {
  version: string;
  family: GoldenFamily | `concept:${string}`;
  nodes: SemanticNode[];
  cadences: SemanticCadence[];
  progress?: 'ILLUSTRATIVE';
}
export interface RecipeSemanticContract {
  kinds: SemanticPromise['kind'][];
  cadences: SemanticCadence[];
  requiredFacts: string[];
  roles: Partial<Record<SemanticRole, number>>;
  referenceValues: number;
  summary: string;
}
export const GOLDEN_SEMANTIC_CONTRACTS: Partial<Record<GoldenFamily, RecipeSemanticContract>> = {
  GOAL_ANNOTATION: {
    kinds: ['EDITORIAL', 'REFERENCE'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded editorial with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  GOAL_ACTION_MAP: {
    kinds: ['EDITORIAL', 'REFERENCE'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 1, ACTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded editorial with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  MILESTONE_LADDER: {
    kinds: ['PROGRESS'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { MILESTONE: 4, CONTRIBUTION: 1, GOAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded progress with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  CHECKPOINT_RAIL: {
    kinds: ['PROGRESS'],
    cadences: ['ANNUAL', 'MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { MILESTONE: 4, CONTRIBUTION: 1, GOAL: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded progress with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  PROCESS_STAGES: {
    kinds: ['PROCESS'],
    cadences: ['MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { STEP: 3, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded process with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  DECISION_MATRIX: {
    kinds: ['DECISION', 'COMPARISON', 'REFERENCE'],
    cadences: ['MIXED_ALTERNATIVES', 'MONTHLY', 'BIWEEKLY'],
    requiredFacts: ['annual_goal', 'monthly_target', 'biweekly_target'],
    roles: { QUESTION: 1, BRANCH: 2, CONTEXT: 1 },
    referenceValues: 3,
    summary:
      'Grounded decision with annual_goal, monthly_target, biweekly_target; alternatives are not additive, progress is illustrative.',
  },
  REFERENCE_STRIP: {
    kinds: ['REFERENCE'],
    cadences: ['MIXED_ALTERNATIVES'],
    requiredFacts: ['annual_goal', 'monthly_target', 'weekly_target', 'biweekly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 3, CONTEXT: 1 },
    referenceValues: 4,
    summary:
      'Grounded reference with annual_goal, monthly_target, weekly_target, biweekly_target; alternatives are not additive, progress is illustrative.',
  },
  REFERENCE_DIAL: {
    kinds: ['REFERENCE'],
    cadences: ['MIXED_ALTERNATIVES'],
    requiredFacts: ['annual_goal', 'monthly_target', 'weekly_target', 'biweekly_target'],
    roles: { GOAL: 1, CONTRIBUTION: 3, CONTEXT: 1 },
    referenceValues: 4,
    summary:
      'Grounded reference with annual_goal, monthly_target, weekly_target, biweekly_target; alternatives are not additive, progress is illustrative.',
  },
  CHECKLIST_PATH: {
    kinds: ['CHECKLIST'],
    cadences: ['MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { ACTION: 4, CONTRIBUTION: 1, CONTEXT: 1 },
    referenceValues: 2,
    summary:
      'Grounded checklist with annual_goal, monthly_target; alternatives are not additive, progress is illustrative.',
  },
  EDITORIAL_MAGAZINE: {
    referenceValues: 1,
    kinds: ['EDITORIAL', 'REFERENCE'],
    cadences: ['ANNUAL'],
    requiredFacts: ['annual_goal'],
    roles: { GOAL: 1, CONTEXT: 1 },
    summary: 'One goal margin and editorial action; one fact alone cannot fulfill reference.',
  },
  CHECKLIST_UTILITY: {
    referenceValues: 0,
    kinds: ['CHECKLIST'],
    cadences: ['UNSPECIFIED'],
    requiredFacts: ['annual_goal'],
    roles: { ACTION: 4, CONTEXT: 1 },
    summary: 'Four general saving actions; specificity advisory, no numeric breakdown.',
  },
  STEP_SEQUENCE: {
    referenceValues: 2,
    kinds: ['PROCESS'],
    cadences: ['MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { STEP: 3, CONTRIBUTION: 1, CONTEXT: 1 },
    summary: 'Three ordered actions, monthly contribution and annual goal.',
  },
  DECISION_TREE: {
    referenceValues: 3,
    kinds: ['DECISION', 'COMPARISON', 'REFERENCE'],
    cadences: ['MONTHLY', 'BIWEEKLY', 'MIXED_ALTERNATIVES'],
    requiredFacts: ['annual_goal', 'monthly_target', 'biweekly_target'],
    roles: { QUESTION: 1, BRANCH: 2, CONTEXT: 1 },
    summary: 'Pay-cycle question; monthly and every-two-week branches with amounts/counts.',
  },
  PAYCHECK_PLAN: {
    referenceValues: 2,
    kinds: ['PROCESS', 'BREAKDOWN', 'REFERENCE'],
    cadences: ['BIWEEKLY'],
    requiredFacts: ['annual_goal', 'biweekly_target'],
    roles: { STEP: 2, CONTRIBUTION: 1, GOAL: 1, CONTEXT: 1 },
    summary: 'Paycheck to biweekly transfer to annual goal; 26 periods, no salary claim.',
  },
  PROGRESS_JOURNEY: {
    referenceValues: 1,
    kinds: ['PROGRESS'],
    cadences: ['ANNUAL'],
    requiredFacts: ['annual_goal'],
    roles: { MILESTONE: 4, GOAL: 1, CONTEXT: 1 },
    summary: 'Illustrative milestones toward a goal, never observed current progress.',
  },
  RECEIPT_BREAKDOWN: {
    referenceValues: 2,
    kinds: ['BREAKDOWN', 'REFERENCE'],
    cadences: ['MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { LEDGER_ROW: 12, TOTAL: 1, CONTEXT: 1 },
    summary: 'JAN–DEC monthly deposits and rounded total; not paycheck/biweekly.',
  },
  EQUATION_EXPLAINER: {
    referenceValues: 3,
    kinds: ['EQUATION'],
    cadences: ['MONTHLY'],
    requiredFacts: ['annual_goal', 'monthly_target'],
    roles: { OPERAND: 1, PERIOD_COUNT: 1, RESULT: 1, CONTEXT: 1 },
    summary: 'Monthly rounded cents times twelve equals actual rounded sum.',
  },
};
const dollars = (text: string) => {
  const value = text.match(/\$([\d,]+(?:\.\d+)?)/)?.[1];
  return value ? Number(value.replaceAll(',', '')) : undefined;
};
/** Called from the renderer with the very same emitted text nodes used by HTML.
 * Missing/empty/changed regions cannot be fulfilled by metadata labels alone.
 */
export function goldenSemanticManifest(
  family: GoldenFamily,
  copy: Readonly<Record<string, string>>,
): SemanticManifest {
  const nodes: SemanticNode[] = [];
  const add = (
    role: SemanticRole,
    regions: string[],
    factId?: string,
    cadence?: SemanticCadence,
    numeric = false,
  ) => {
    if (!regions.every((r) => copy[r]?.trim())) return;
    const text = regions.map((r) => copy[r]).join(' / ');
    nodes.push({
      role,
      regions,
      text,
      ...(factId ? { factId } : {}),
      ...(cadence ? { cadence } : {}),
      ...(numeric ? { value: dollars(text) } : {}),
    });
  };
  switch (family) {
    case 'EDITORIAL_MAGAZINE':
      add('GOAL', ['GOAL', 'GOAL_LABEL'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['GOAL_LABEL', 'NEXT_STEP']);
      break;
    case 'CHECKLIST_UTILITY':
      for (let i = 0; i < 4; i++) {
        add('ACTION', [`CHECK_${i}`]);
        const n = nodes.at(-1);
        if (n?.role === 'ACTION') n.specificity = 'GENERIC_ACTION';
      }
      add('CONTEXT', ['EYEBROW', 'NEXT_STEP']);
      break;
    case 'STEP_SEQUENCE':
      for (const n of ['01', '02', '03'])
        add('STEP', [`NUMBER_${n}`, `ACTION_${n}`, `DETAIL_${n}`]);
      add('CONTRIBUTION', ['DETAIL_02'], 'monthly_target', 'MONTHLY', true);
      add('GOAL', ['CONTEXT'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['CONTEXT', 'DETAIL_03']);
      break;
    case 'DECISION_TREE':
      add('QUESTION', ['QUESTION']);
      for (const cadence of ['MONTHLY', 'BIWEEKLY'] as const) {
        add(
          'BRANCH',
          [`PATH_${cadence}`, cadence, `COUNT_${cadence}`],
          `${cadence.toLowerCase()}_target`,
          cadence,
          true,
        );
      }
      add('GOAL', ['CONTEXT'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['CONTEXT']);
      break;
    case 'PAYCHECK_PLAN':
      add('STEP', ['PAY_STUB', 'PAYCHECK']);
      add('STEP', ['TRANSFER', 'TRANSFER_LABEL', 'ACCUMULATION']);
      add('CONTRIBUTION', ['TRANSFER', 'TRANSFER_LABEL'], 'biweekly_target', 'BIWEEKLY', true);
      add('GOAL', ['DESTINATION'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['CONTEXT', 'ACCUMULATION']);
      break;
    case 'PROGRESS_JOURNEY':
      for (const n of ['START', '25%', '50%', 'GOAL']) add('MILESTONE', [`CHECKPOINT_${n}`]);
      add('GOAL', ['DESTINATION'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['GOAL_CONTEXT']);
      break;
    case 'RECEIPT_BREAKDOWN':
      for (let i = 0; i < 12; i++)
        add('LEDGER_ROW', [`MONTH_${i}`, `DEPOSIT_${i}`], 'monthly_target', 'MONTHLY', true);
      add('TOTAL', ['TOTAL'], undefined, 'MONTHLY', true);
      add('CONTEXT', ['TOTAL_LABEL', 'DISCLAIMER']);
      break;
    case 'EQUATION_EXPLAINER':
      add('OPERAND', ['AMOUNT', 'UNIT'], 'monthly_target', 'MONTHLY', true);
      add('PERIOD_COUNT', ['MULTIPLIER']);
      add('RESULT', ['RESULT'], undefined, 'MONTHLY', true);
      add('GOAL', ['CONTEXT'], 'annual_goal', 'ANNUAL', true);
      add('CONTEXT', ['CONTEXT', 'UNIT']);
      break;
  }
  return {
    version: SEMANTIC_VERSION,
    family,
    nodes,
    cadences: [...new Set(nodes.flatMap((n) => (n.cadence ? [n.cadence] : [])))],
    ...(family === 'PROGRESS_JOURNEY' ? { progress: 'ILLUSTRATIVE' as const } : {}),
  };
}
