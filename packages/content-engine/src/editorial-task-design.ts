import type { PlanBrief } from './content-plan';
import type { ReaderPromise } from './reader-promise';

/** Fresh editorial headings describe controllable tasks. A Why/What premise
 * cannot become unverified evidence merely by being stored in an outline.
 * Topic/title and historical outlines are never rewritten by this check. */
export function editorialTaskDesignIssues(brief: PlanBrief, promise: ReaderPromise): string[] {
  if (
    ![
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
    ].includes(brief.contentPackage?.narrativeOutput ?? '') ||
    promise.kind !== 'ARTIFACT_OPTIONAL'
  )
    return [];
  const issues: string[] = [];
  const fresh11 =
    brief.contentPackage?.narrativeOutput === 'plain-slot@11' ||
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
    ].includes(brief.contentPackage?.narrativeOutput ?? '');
  if (brief.outline.length < 3 || brief.outline.length > 4)
    issues.push(
      'A fresh editorial outline needs 3–4 distinct reader tasks, not repeated premise/recap sections.',
    );
  for (const section of brief.outline) {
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
      ].includes(brief.contentPackage?.narrativeOutput ?? '') &&
      /\b(?:what makes|why .*?(?:matters?|works?|helps?)|how .*?(?:causes?|shapes?|affects?))\b/i.test(
        section.heading,
      )
    )
      issues.push(
        'An editorial heading needs an actual observation, question or choice; a causal/essence premise remains unsupported after a task verb.',
      );
    if (
      !/^(?:choose|describe|inspect|prepare|read|record|consider|decide|ask|note|write|reflect|match|share|revisit|compare|list|look|plan|check|gather|review|notice|state|clarify|discuss|separate|identify|name|keep|use|pick|set|pause|return|open|trace|listen|update|adjust)\b/i.test(
        section.heading,
      ) &&
      !(
        fresh11 &&
        /^(?:connect|respond|invite|confirm|observe|examine|recall)\b/i.test(section.heading)
      )
    )
      issues.push(
        `Editorial heading must name a reader-controlled task, not assert an unsupported causal/class/format premise: ${JSON.stringify(section.heading)}.`,
      );
    if (
      /\b(?:build|create|set up)\b[^.!?]{0,35}\b(?:worksheet|table|tracker|decision rule)\b/i.test(
        section.heading,
      )
    )
      issues.push(
        'An editorial outline cannot smuggle a complete unplanned utility into its prose; source ownership belongs to the normal typed utility lifecycle.',
      );
  }
  return issues;
}
