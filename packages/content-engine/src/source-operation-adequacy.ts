import type { PlanBrief } from './content-plan';
import type { ReaderPromise } from './reader-promise';
import { sourceInputRoleIssues } from './source-input-roles';
import { balanceComparisonScopeIssues } from './balance-comparison-scope';

/** Narrow operation/type checks, not a model ranking or a source rewrite.
 * Only newly authored sources opt in. A failure requests the ordinary complete
 * replacement; no missing operand or configuration is silently inserted. */
export function freshSourceOperationIssues(
  brief: Pick<PlanBrief, 'contentPackage'>,
  kind?: ReaderPromise['kind'],
): string[] {
  const pkg = brief.contentPackage;
  const roleIssues = sourceInputRoleIssues(brief, kind);
  if (roleIssues.length) return roleIssues;
  if (
    !pkg ||
    ![
      'plain-slot@8',
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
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
    ].includes(pkg.narrativeOutput ?? '')
  )
    return [];
  const block = pkg.centralSource?.block;
  if (
    ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(pkg.narrativeOutput ?? '') &&
    kind === 'COMPARISON' &&
    block
  ) {
    const issues = balanceComparisonScopeIssues(block);
    if (issues.length) return issues;
  }
  if (block?.type === 'list' && ['STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(kind ?? '')) {
    for (let i = 0; i < block.items.length; i++) {
      const action = block.items[i]!;
      if (pkg.narrativeOutput === 'plain-slot@9') {
        const limitUse =
          /\b(?:compare\b[^.!?]{0,100}?\b(?:with|against|to)|within)\s+(?:(?:your|the|a|an)\s+)?(?:planned spending|spending limit|budget|available funds)\b/i.exec(
            action,
          );
        if (limitUse) {
          const before = block.items.slice(0, i).join(' ') + ' ' + action.slice(0, limitUse.index);
          if (
            !/\b(?:set|record|choose|confirm|list|note|determine|gather|identify|obtain|check)\b[^.!?]{0,80}\b(?:planned spending|spending limit|budget|available funds)\b/i.test(
              before,
            )
          )
            return [
              'A spending-limit comparison or purchase-within-plan action needs the reader-owned planned spending/limit input established before using it. Add its explicit acquisition in a complete replacement source; do not invent an amount or assume a default.',
            ];
        }
      }
      if (
        !/\bcompare\b[^.!?]{0,55}\b(?:piece|item|purchase|list)\b[^.!?]{0,55}\b(?:limit|budget)\b/i.test(
          action,
        )
      )
        continue;
      const acquired = block.items.slice(0, i + 1).join(' ');
      if (!/\b(?:price|prices|cost|costs|priced|costed)\b/i.test(acquired))
        return [
          'A money-limit comparison needs the purchase price/cost operand before the comparison. An item or list name is not a monetary figure. Supply a complete replacement source with its actual reader-owned operands; do not infer them in prose.',
        ];
    }
  }
  if (kind === 'COMPARISON' && block?.type === 'table') {
    for (let col = 1; col < block.columns.length; col++) {
      const restrictsVisibility = block.rows.some(
        (row) =>
          /\b(?:see|view|access|visibility|sharing|shared)\b/i.test(row[0] ?? '') &&
          /\b(?:only|cannot|can't|restricted|hidden|excluded)\b/i.test(row[col] ?? ''),
      );
      const configuration = block.columns[col] ?? '';
      if (
        restrictsVisibility &&
        !/\b(?:aggregate[- ]only|total[- ]only|private|restricted|summary[- ]only|(?:details|entries|totals|summary)[- ]only|configured|permissions?|access[- ]controlled)\b/i.test(
          configuration,
        )
      )
        return [
          'A comparison visibility/access restriction needs an explicitly scoped sharing configuration in that alternative. A generic record or wallet name does not establish who can see its details. Preserve the promised alternatives and supply their actual reader-chosen configuration in a complete replacement source.',
        ];
    }
  }
  return [];
}
