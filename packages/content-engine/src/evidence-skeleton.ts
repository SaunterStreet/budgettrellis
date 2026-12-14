import type { ArticleSkeleton, NarrativeSlot } from './article-skeleton';
import type { ContentPlan } from './content-plan';
import { ContentPlanError, planHash } from './plan-contract';

export const EVIDENCE_REVIEW_CONTRACT = {
  promptVersion: 'article-evidence-review@1',
  representationVersion: 'evidence-sentences@1',
  requestThinkingBudget: 0,
  maxSlotAttempts: 3,
} as const;

/** A research-backed article has coherent sections, not the historical
 * preparation/main/context micro-slot grammar. Exact plan objects and their
 * placement remain code-owned. Targets allocate space, never factual content. */
export function compileEvidenceSkeleton(plan: ContentPlan): ArticleSkeleton {
  const pkg = plan.briefSnapshot.contentPackage;
  if (!pkg || pkg.narrativeComposition !== 'evidence-first@1' || !pkg.factLedger)
    throw new ContentPlanError('Evidence authoring requires its sealed knowledge ledger.');
  const sections = plan.briefSnapshot.outline.map((section, index) => ({
    index,
    heading: section.heading,
    slotId: `section-${index}`,
    objects: structuredClone(plan.objects.filter((o) => o.sourceSections[0] === index)),
  }));
  if (sections.flatMap((s) => s.objects).length !== plan.objects.length)
    throw new ContentPlanError('Evidence skeleton cannot place every complete canonical object.');
  const slots: NarrativeSlot[] = [
    {
      id: 'opening',
      sectionIndex: null,
      purpose:
        'Answer the reader need directly and introduce the useful distinction or task. Leave the detailed explanation and application to their sections.',
      neighboringObjectIds: [],
      readerPhase: 'OPENING',
      targetWords: 45,
      minParagraphs: 1,
      maxParagraphs: 1,
      maxCharacters: 650,
    },
    ...sections.map((s): NarrativeSlot => ({
      id: s.slotId,
      sectionIndex: s.index,
      purpose: pkg.articleSections.find((r) => r.sectionIndex === s.index)!.explanationGoal,
      neighboringObjectIds: s.objects.map((o) => o.id),
      targetWords: 140,
      minParagraphs: 1,
      maxParagraphs: 1,
      maxCharacters: 2100,
    })),
  ];
  const core = {
    version: 'article-skeleton@3' as const,
    reviewContract: EVIDENCE_REVIEW_CONTRACT,
    planId: plan.id,
    planIdentity: planHash(plan),
    title: plan.topicTitle,
    slots,
    sections,
  };
  return { ...core, id: planHash(core) };
}
