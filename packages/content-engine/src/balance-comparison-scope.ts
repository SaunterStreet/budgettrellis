import type { Block } from './blocks';

/** A source that deducts expenses cannot certify its remaining balance by
 * comparing it with inflows alone. No replacement operands are invented. */
export function balanceComparisonScopeIssues(block: Block): string[] {
  if (block.type !== 'table') return [];
  for (let col = 1; col < block.columns.length; col++) {
    const cells = block.rows.map((row) => row[col] ?? '');
    const outgoing = cells.some((cell) =>
      /\b(?:expenses?|payments?|withdrawals?|spending)\b[^.!?]{0,60}\b(?:subtract|deduct|reduce|paid from)\b/i.test(
        cell,
      ),
    );
    if (!outgoing) continue;
    for (const cell of cells) {
      if (
        /\bcompare\b[^.!?]{0,45}\b(?:wallet|cash|account|shared)\s+(?:total|balance)\b[^.!?]{0,35}\b(?:to|with|against)\b[^.!?]{0,35}\b(?:contributions?|deposits?|inflows?)\s+(?:sum|total)\b/i.test(
          cell,
        ) &&
        !/\b(?:opening|initial|net|minus|less|subtract|deduct|expenses?|payments?|withdrawals?|outflows?|outgoings?)\b/i.test(
          cell,
        )
      )
        return [
          `The balance check ${JSON.stringify(cell)} compares a remaining balance with inflows alone even though this alternative deducts outgoing expenses. Define matching included records and opening/closing scope in a complete replacement source; do not invent an opening balance or missing arithmetic in prose.`,
        ];
    }
  }
  return [];
}
