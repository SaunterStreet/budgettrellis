/** Literal acquisition diagnostic for an expense-total comparison following
 * item prices. It supplies no amount, sum, default or replacement source. */
export function missingAggregateInputIssues(actions: readonly string[]): string[] {
  const positive = (pattern: RegExp, text: string) =>
    [...text.matchAll(new RegExp(pattern.source, 'gi'))].some(
      (match) =>
        !/\b(?:not|never|don't|don’t|avoid|skip)\s*$/i.test(
          text.slice(Math.max(0, match.index! - 24), match.index),
        ),
    );
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i]!;
    const use =
      /\bcompare\b[^.!?\n]{0,110}?\b(?:the|your|this|that)\s+(?:(?:combined|overall|recorded)\s+)?total\b(?!\s+(?:spending|budget|limit)\b)/i.exec(
        action,
      );
    if (!use) continue;
    const prior =
      actions.slice(0, i).join('\n') +
      '\n' +
      action.slice(0, action.toLowerCase().indexOf('compare'));
    if (!/\b(?:each|every)\b[^.!?\n]{0,90}\b(?:prices?|costs?)\b/i.test(prior)) continue;
    const summed = positive(
      /\b(?:sum|add(?: up)?|total)\s+(?:(?:the|all|these|those|their|item|individual|recorded|listed|category)\s+)*(?:prices|costs|amounts)\b/i,
      prior,
    );
    const obtained = positive(
      /\b(?:record|obtain|gather|write|confirm)\b[^.!?\n]{0,60}\b(?:(?:combined|overall|quoted)\s+)?total\s+(?:price|cost|expenses?)\b/i,
      prior,
    );
    if (!summed && !obtained)
      return [
        'The source records individual prices/costs but compares an expense total it has not obtained. Explicitly sum those operands or acquire the actual total in a complete replacement source; reconciliation alone does not establish summation.',
      ];
  }
  return [];
}
