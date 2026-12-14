import type { Block } from './blocks';
import type { ContentPlan } from './content-plan';
import type { NarrativeContent } from './article-skeleton';
import {
  centralOpening,
  centralReadingIntroduction,
  decisionReadingProtocol,
} from './narrative-guidance';
import { sourceScopeIssues, narrativeRepetitionIssues } from './narrative-semantics';
import { narrativeTruthIssues, openingPurposeIssues } from './narrative-truth';
import { narrativeStyleIssues } from './narrative-style';
/** Run the same quality checks on assembled/imported prose, not only writer
 * responses. Exact regenerated code guidance is reviewed by its own tests;
 * any additional or changed text remains subject to every narrative guard. */
export function narrativeQualityIssues(blocks: readonly Block[], plan: ContentPlan): string[] {
  if (plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@3') return [];
  const protocol = decisionReadingProtocol(plan);
  const introduction = centralReadingIntroduction(plan);
  const opening = centralOpening(plan);
  const accepted: NarrativeContent = {};
  const issues: string[] = [];
  let ordinal = 0;
  // Paragraph-only batches are used for section validation; their first item
  // is not necessarily the article opening. The slot check knows that identity.
  const hasDocumentStructure = blocks.some((block) => block.type === 'heading');
  const phaseAware =
    hasDocumentStructure &&
    [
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
  let sectionIndex: number | null | undefined = null;
  for (const b of blocks) {
    if (phaseAware && b.type === 'heading' && b.level === 2) {
      const index = plan.briefSnapshot.outline.findIndex((section) => section.heading === b.text);
      sectionIndex = index >= 0 ? index : undefined;
    }
    const paragraphs =
      b.type === 'paragraph' || b.type === 'callout'
        ? [b.text]
        : b.type === 'faq'
          ? b.items.map((i) => i.a)
          : [];
    for (const text of paragraphs) {
      if (text === protocol || text === introduction || text === opening) {
        // Skipping exact code guidance does not move the next paragraph into
        // the opening position. Ordinal describes the physical document.
        ordinal++;
        continue;
      }
      issues.push(
        ...sourceScopeIssues([text], plan),
        ...narrativeTruthIssues(
          [text],
          plan,
          phaseAware && sectionIndex !== undefined
            ? {
                sectionIndex,
                readerPhase:
                  sectionIndex === null
                    ? 'OPENING'
                    : plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
                      ? 'EDITORIAL'
                      : sectionIndex === 0
                        ? 'BEFORE_OBJECT'
                        : 'AFTER_OBJECT',
              }
            : undefined,
        ),
        ...(hasDocumentStructure && ordinal === 0 ? openingPurposeIssues(text, plan) : []),
        ...narrativeRepetitionIssues(accepted, [text]),
        ...narrativeStyleIssues(plan, [text], accepted),
      );
      accepted[String(ordinal++)] = [text];
    }
  }
  return [...new Set(issues)];
}
