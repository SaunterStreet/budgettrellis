import {
  centralOpening,
  centralReadingIntroduction,
} from '../../../content-engine/src/narrative-guidance';
import type { Block } from '../../../content-engine/src/blocks';
import { expect, it } from 'vitest';
import incidents from '../../../content-engine/src/fixtures/development-plain16-application-claims.json';
import { readContentPlan, compilePlanSelection } from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { readerTaskOutline } from '../../../content-engine/src/reader-task-outline';
import {
  NARRATIVE_PRESENTATION_CONTRACTS,
  narrativePresentationContract,
} from '../../../content-engine/src/narrative-presentation-contract';
import { extractVisualArtifacts, validateArtifact } from './model';
import { renderArtifact } from './presentation';
it('every admitted narrative output has an explicit mapping, preserving the characterized historical omission', () => {
  expect(Object.keys(NARRATIVE_PRESENTATION_CONTRACTS)).toHaveLength(35);
  for (const version of ['plain-slot@19', 'plain-slot@20', 'plain-slot@21'] as const) {
    expect(narrativePresentationContract(version)).toEqual({
      literalReaderCta: true,
      sourceDesignVersion: 'package-design@4',
      coherentUtilityCopy: true,
    });
  }
  expect(narrativePresentationContract('plain-slot@22').sourceBodySpacing).toBe(true);
  expect(narrativePresentationContract('plain-slot@16')).toEqual({ literalReaderCta: false });
  expect(narrativePresentationContract('plain-slot@18')).toEqual({
    literalReaderCta: true,
    sourceDesignVersion: 'package-design@4',
  });
});
it.each([
  ['ar2-holdout-06', 'Read the category guide'],
  ['ar2-holdout-21', 'Read the comparison guide'],
  ['ar2-holdout-24', 'Read the recording guide'],
] as const)(
  'source-bound %s projection has a typed source design and an actual-utility CTA',
  (id, expected) => {
    const c = incidents.cases.find((c) => c.id === id)!,
      old = readContentPlan(c.plan),
      brief = structuredClone(old.briefSnapshot);
    brief.contentPackage!.narrativeOutput = 'plain-slot@17';
    const context = {
      ...old.owner,
      topicTitle: old.topicTitle,
      brief: readerTaskOutline(
        brief as Parameters<typeof readerTaskOutline>[0],
        old.readerPromise!,
      ),
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
    };
    const catalog = buildPlanningCatalog(context, 7),
      plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
        catalogSemantics: 7,
      });
    // Isolate extraction/render admission from the retained rejected prose.
    // This structural projection is not a released or human-accepted article.
    const blocks: Block[] = [{ type: 'paragraph', text: centralOpening(plan)! }];
    for (const [index, section] of plan.briefSnapshot.outline.entries()) {
      blocks.push({ type: 'heading', level: 2, text: section.heading });
      blocks.push({
        type: 'paragraph',
        text:
          index === 1
            ? centralReadingIntroduction(plan)!
            : index === 0
              ? 'You can choose the personal record you want to review.'
              : 'Keep a personal note about the actual question you discussed.',
      });
      blocks.push(
        ...plan.objects
          .filter((o) => o.sourceSections[0] === index)
          .map((o) => ({ ...o.block, sourceObjectId: o.id })),
      );
    }
    const article = {
      id: plan.owner.articleId,
      title: plan.topicTitle,
      content: { contentPlan: plan, blocks },
    };
    const artifact = extractVisualArtifacts(article as never, { sourceOperations: true })[0]!;
    expect(validateArtifact(artifact, article as never)).toEqual([]);
    expect(artifact.payload.sourceDesignVersion).toBe('package-design@4');
    const render = renderArtifact(artifact, article as never);
    expect(render.plan.nodes.find((n) => n.role === 'cta')!.text).toBe(expected);
    expect(readContentPlan(old)).toEqual(old);
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  },
);
