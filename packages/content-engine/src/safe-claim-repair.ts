import { blockSchema, type Block } from './blocks';
import { articleTextFields, mapArticleText } from './internal-links';
import { computeCheckOutputs } from './repair';

/** Deliberately narrow certified rule. No fuzzy matching or general source-to-calculated conversion. */
export const BIWEEKLY_SOURCE_CLAIM =
  'Biweekly pay (every two weeks) is a common pay cycle, and biweekly earners receive two months per year with three paychecks.';
export const BIWEEKLY_PROVEN_STATEMENT =
  'Using this plan’s 52-week year, one paycheck every two weeks gives 52 ÷ 2 = 26 paychecks, which is 2 more than 24 (two per month).';
const replacements: readonly [string, string][] = [
  [
    "Getting paid every two weeks is one of the most common pay cycles, and if that's you, aligning savings with your paycheck removes friction entirely.",
    'If you are paid every two weeks, you can align savings with your paycheck.',
  ],
  [
    "If you're paid biweekly, you'll get two months each year with three paychecks.",
    BIWEEKLY_PROVEN_STATEMENT,
  ],
  [
    'On the two months with three paychecks, either bank the third check as a bonus deposit',
    'For the two paychecks beyond a 24-paycheck budget, either bank those checks as bonus deposits',
  ],
  [
    'Because there are 26 biweekly paydays in a year, two months each year contain a third paycheck.',
    BIWEEKLY_PROVEN_STATEMENT,
  ],
  [BIWEEKLY_SOURCE_CLAIM, BIWEEKLY_PROVEN_STATEMENT],
];
export interface CertifiedClaimRepair {
  blocks: Block[];
  sourceId: string;
  oldClaim: string;
  claim: string;
  proof: {
    rule: string;
    tableIndex: number;
    checkIndexes: number[];
    weeks: number;
    intervalWeeks: number;
    paychecks: number;
    comparisonPaychecks: number;
    additionalPaychecks: number;
  };
  changes: { blockIndex: number; before: string; after: string }[];
}
export function certifiedBiweeklyRepair(
  blocks: Block[],
  sources: { id: string; claimType: string; claim: string; status: string }[],
): CertifiedClaimRepair | null {
  if (!blockSchema.array().safeParse(blocks).success) return null;
  const source = sources.find(
    (s) =>
      s.claimType === 'SOURCE_REQUIRED_FACT' &&
      s.status !== 'VERIFIED' &&
      s.claim === BIWEEKLY_SOURCE_CLAIM,
  );
  if (!source) return null;
  // Independently validate every declared check, not the ledger's VERIFIED label.
  const checkIndexes: number[] = [];
  for (const [i, b] of blocks.entries())
    if (b.type === 'example' && b.check) {
      const computed = computeCheckOutputs(b.check);
      if (
        !computed ||
        Object.entries(b.check.expect).length === 0 ||
        Object.entries(b.check.expect).some(
          ([k, v]) => !Number.isFinite(computed[k]) || Math.abs(computed[k]! - v) > 0.011,
        )
      )
        return null;
      if (b.check.kind === 'savings-goal' && b.check.inputs.months === 12) checkIndexes.push(i);
    }
  if (!checkIndexes.length) return null;
  const tableIndex = blocks.findIndex(
    (b) =>
      b.type === 'table' &&
      b.columns[0] === 'Cadence' &&
      b.columns[1] === 'Deposits per year' &&
      [
        ['Monthly', '12'],
        ['Biweekly', '26'],
        ['Weekly', '52'],
      ].every(
        ([label, count]) =>
          b.rows.filter((row) => row[0] === label).length === 1 &&
          b.rows.some((row) => row[0] === label && row[1] === count),
      ),
  );
  if (tableIndex < 0) return null;
  const table = blocks[tableIndex] as Extract<Block, { type: 'table' }>;
  const weeks = Number(table.rows.find((row) => row[0] === 'Weekly')![1]);
  const intervalWeeks = 2;
  const paychecks = weeks / intervalWeeks;
  const comparisonPaychecks = Number(table.rows.find((row) => row[0] === 'Monthly')![1]) * 2;
  const additionalPaychecks = paychecks - comparisonPaychecks;
  if (
    paychecks !== Number(table.rows.find((row) => row[0] === 'Biweekly')![1]) ||
    additionalPaychecks !== 2
  )
    return null;
  const originalText = articleTextFields(blocks).join('\n');
  if (!originalText.includes(replacements[0]![0]) && !originalText.includes(BIWEEKLY_SOURCE_CLAIM))
    return null;
  const changes: CertifiedClaimRepair['changes'] = [];
  const next = blocks.map((block, blockIndex) => {
    const after = mapArticleText([block], (text) => {
      for (const [before, replacement] of replacements) text = text.replaceAll(before, replacement);
      return text;
    })[0]!;
    if (JSON.stringify(block) !== JSON.stringify(after))
      changes.push({ blockIndex, before: JSON.stringify(block), after: JSON.stringify(after) });
    return after;
  });
  const text = articleTextFields(next).join('\n');
  // Unrecognized paraphrases keep the blocker; never remove a source claim on a partial match.
  if (
    !changes.length ||
    !text.includes(BIWEEKLY_PROVEN_STATEMENT) ||
    /common pay cycle|months (?:each|per) year (?:with|contain) (?:three|a third) paycheck/i.test(
      text,
    )
  )
    return null;
  return {
    blocks: next,
    sourceId: source.id,
    oldClaim: source.claim,
    claim: BIWEEKLY_PROVEN_STATEMENT,
    proof: {
      rule: 'biweekly-52-week-plan@1',
      tableIndex,
      checkIndexes,
      weeks,
      intervalWeeks,
      paychecks,
      comparisonPaychecks,
      additionalPaychecks,
    },
    changes,
  };
}
