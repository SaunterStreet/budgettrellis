import type { PlanBrief } from './content-plan';

/** Exact duplicate contrasts add no comparison information, even when their
 * dimension headings differ. No semantic paraphrase or source editing. */
export function comparisonDimensionIssues(brief: Pick<PlanBrief, 'contentPackage'>): string[] {
  const pkg = brief.contentPackage;
  if (
    !pkg ||
    ![
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(pkg.narrativeOutput ?? '') ||
    pkg.centralSource?.block.type !== 'table'
  )
    return [];
  const seen = new Set<string>();
  for (const row of pkg.centralSource.block.rows) {
    const key = JSON.stringify(
      row.slice(1).map((cell) => cell.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')),
    );
    if (seen.has(key))
      return [
        `Comparison dimensions repeat the same complete alternative cells at ${JSON.stringify(row[0])}. Supply distinct reader-use differences in a complete replacement source; changing the dimension heading does not add utility.`,
      ];
    seen.add(key);
  }
  return [];
}
