import { missingAggregateInputIssues } from './aggregate-input-adequacy';
import type { PlanBrief } from './content-plan';
import type { ReaderPromise } from './reader-promise';

function positiveAcquisition(pattern: RegExp, text: string): boolean {
  return [...text.matchAll(new RegExp(pattern.source, 'gi'))].some(
    (match) =>
      !/\b(?:not|never|don['’]t|avoid|skip)\s*$/i.test(
        text.slice(Math.max(0, match.index! - 24), match.index),
      ),
  );
}

/** Fresh acquisition/type checks over literal source operations. No inferred
 * default, added operand, prose rewrite or old-seal migration. */
export function sourceInputRoleIssues(
  brief: Pick<PlanBrief, 'contentPackage'>,
  kind?: ReaderPromise['kind'],
): string[] {
  const pkg = brief.contentPackage;
  if (
    ![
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
    ].includes(pkg?.narrativeOutput ?? '')
  )
    return [];
  const block = pkg?.centralSource?.block;
  const fresh11 =
    pkg?.narrativeOutput === 'plain-slot@11' ||
    [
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
    ].includes(pkg?.narrativeOutput ?? '');
  if (block?.type === 'list' && ['STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(kind ?? '')) {
    if (
      [
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(pkg?.narrativeOutput ?? '')
    ) {
      const issues = missingAggregateInputIssues(block.items);
      if (issues.length) return issues;
    }
    for (let i = 0; i < block.items.length; i++) {
      const action = block.items[i]!;
      if (
        fresh11 &&
        /\bcompare (?:it|(?:your|the) (?:total )?spending limit) with (?:the )?(?:estimates|prices|costs)\b/i.test(
          action,
        )
      ) {
        const prior =
          block.items.slice(0, i).join('\n') +
          '\n' +
          action.slice(0, action.toLowerCase().indexOf('compare'));
        if (
          !positiveAcquisition(
            /\b(?:sum|add|total)\b[^.!?\n]{0,70}\b(?:estimates|estimated costs|prices|costs)\b/i,
            prior,
          )
        )
          return [
            'A scalar spending limit cannot be compared with a collection of estimates as though it were one expense total. Obtain their aggregate first, or name an explicitly scoped per-item comparison.',
          ];
      }
      const use =
        /\b(?:compare\b[^.!?]{0,130}?\b(?:with|against|to)|within)\s+(?:(?:your|the|a|an|chosen)\s+)*(planned spending|spending limit|limit|budget|available funds)\b/i.exec(
          action,
        );
      if (use) {
        const input = use[1]!.toLowerCase();
        const before = block.items.slice(0, i).join('\n') + '\n' + action.slice(0, use.index);
        // An expense total and its baseline are distinct operands. In
        // particular, acquiring a planned total cannot acquire a later limit.
        const aliases =
          input === 'spending limit' || input === 'limit'
            ? '(?:spending limit|limit|budget)'
            : input === 'budget'
              ? '(?:budget|spending limit)'
              : input;
        if (
          !positiveAcquisition(
            new RegExp(
              `\\b(?:set|record|choose|confirm|list|note|determine|gather|identify|obtain|check|write)\\b[^.!?\\n]{0,100}\\b${aliases}\\b`,
              'i',
            ),
            before,
          )
        )
          return [
            'The comparison baseline must be acquired explicitly before use. A planned/recorded expense total does not establish a distinct spending limit, budget or available-funds input. Supply a complete replacement source without inventing an amount.',
          ];
      }
      if (
        /\bcompare\b[^.!?]{0,70}\b(?:summed prices|sum of (?:the )?(?:prices|costs)|combined total)\b/i.test(
          action,
        )
      ) {
        const before =
          block.items.slice(0, i).join('\n') +
          '\n' +
          action.slice(0, action.toLowerCase().indexOf('compare'));
        if (
          !positiveAcquisition(
            /\b(?:sum|add|total)\b[^.!?\n]{0,70}\b(?:prices|costs|amounts|totals)\b|\b(?:record|obtain|gather|write)\b[^.!?\n]{0,60}\b(?:sum of (?:the )?(?:prices|costs)|summed prices|combined total)\b/i,
            before,
          )
        )
          return [
            'The comparison uses an aggregate that the source has not obtained. Recording individual prices does not perform summation; explicitly sum them or acquire their checked sum before comparison.',
          ];
      }
      if (/\bcompare\b[^.!?]{0,55}\b(?:your|the) recorded total\b/i.test(action)) {
        const before = block.items.slice(0, i).join('\n');
        if (
          /\beach category(?:'s|’s)?\b[^.!?]{0,70}\b(?:a|its|their) total\b/i.test(before) &&
          !positiveAcquisition(
            /\b(?:sum|add|combine|total)\b[^.!?\n]{0,60}\b(?:category totals|all (?:the )?(?:recorded )?(?:amounts|costs|expenses))\b/i,
            before,
          )
        )
          return [
            'A total for each category is not one overall recorded total. Obtain the overall aggregate before comparing it, or preserve explicitly separate category comparisons and baselines.',
          ];
      }
    }
  }
  if (kind === 'COMPARISON' && block?.type === 'table') {
    for (let col = 1; col < block.columns.length; col++) {
      const name = block.columns[col]!;
      if (!/\b(?:logs?|records?|spreadsheets?)\b/i.test(name)) continue;
      if (
        [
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
        ].includes(pkg?.narrativeOutput ?? '') &&
        /\bspreadsheet\b/i.test(name) &&
        !/\b(?:formula|configured|setup|calculated)\b/i.test(name) &&
        block.rows.some((row) =>
          /\bformulas? (?:sums?|totals?|calculates?|updates?)\b/i.test(row[col] ?? ''),
        )
      )
        return [
          'A formula-total claim needs an explicitly configured formula-based spreadsheet. A generic spreadsheet does not already supply that formula; preserve the full source and state its actual setup.',
        ];
      for (const row of block.rows) {
        if (
          fresh11 &&
          /\b(?:who (?:sees?|views?)|visibility|access|sharing)\b/i.test(row[0] ?? '') &&
          /\b(?:every entry|each member[^.!?]{0,35}(?:own|sees)|only|private|restricted)\b/i.test(
            row[col] ?? '',
          ) &&
          !/\b(?:member-private|owner-only|all-entry-shared|permission-defined|access-controlled|private)\b/i.test(
            name,
          ) &&
          !/\b(?:depends on|chosen permissions|configured permissions)\b/i.test(row[col] ?? '')
        )
          return [
            'Seeing one’s own log does not establish a distinct sharing/visibility configuration. State the actual access setup explicitly; a generic log name cannot establish who sees its entries.',
          ];
        if (
          !/\b(?:where (?:the )?(?:money|funds) (?:sits?|sit|is|are)|funds location|money held)\b/i.test(
            row[0] ?? '',
          )
        )
          continue;
        const value = row[col] ?? '';
        if (
          /\b(?:not (?:determined|established)|depends|your chosen|this setup|configured)\b/i.test(
            value,
          ) ||
          /\b(?:member-held|funds-held|pooled-funds|custody-defined)\b/i.test(name)
        )
          continue;
        if (/\b(?:pooled|individual|member|balances?|held|accounts?)\b/i.test(value))
          return [
            'A log or record format does not establish where actual funds are held. Describe the literal funds-holding configuration explicitly or retain that the location is not determined by the log.',
          ];
      }
    }
  }
  return [];
}
