/** Before prose is paid for, check the COMPLETE sealed utility against the
 * existing certified representation contracts. This creates only a temporary
 * structural projection; no article, creative, source revision or history is
 * persisted. Chromium and final QA still run against the authored article. */
import {
  readContentPlan,
  assessPlanPromise,
  type ContentPlan,
  type Block,
} from '@budgettrellis/content-engine';
import { extractVisualArtifacts } from '../../creative-engine/src/artifact/model';
import { renderArtifact } from '../../creative-engine/src/artifact/presentation';
import { compatibleTopologies } from '../../creative-engine/src/artifact/presentation-diversity';
import { artifactPromiseTier } from './v4/reader-promise-selection';
export function sourcePackageReadiness(input: ContentPlan) {
  const plan = readContentPlan(input);
  if (!plan.briefSnapshot.contentPackage)
    return { state: 'LEGACY' as const, candidates: [], reasons: [] };
  if (plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL')
    return {
      state: 'OPTIONAL' as const,
      candidates: [],
      reasons: ['This editorial package promises no creative.'],
    };
  const fulfillment = assessPlanPromise(plan);
  if (fulfillment.state !== 'FULFILLED')
    return { state: 'SOURCE_INCOMPLETE' as const, candidates: [], reasons: fulfillment.reasons };
  const blocks: Block[] =
    plan.briefSnapshot.contentPackage.version === 'content-package@2'
      ? [
          {
            type: 'paragraph',
            // This temporary opening situates the actual topic without asserting a
            // quantity. The normal article/provenance checks remain active.
            text: `Use this guide for ${plan.topicTitle
              .replace(/[\d$%,]+/g, '')
              .replace(/\s+/g, ' ')
              .trim()}.`,
          },
        ]
      : [];
  for (const [i, section] of plan.briefSnapshot.outline.entries()) {
    blocks.push({ type: 'heading', level: 2, text: section.heading });
    for (const object of plan.objects.filter((o) => o.sourceSections[0] === i))
      blocks.push({ ...object.block, sourceObjectId: object.id });
    // Structural placement marker, never source content or a release candidate.
    blocks.push({
      type: 'paragraph',
      text:
        plan.briefSnapshot.contentPackage.version === 'content-package@2'
          ? [
              'Prepare the personal information needed for the displayed guide.',
              'Read the complete utility in its planned position.',
              'Consider your actual completed result or context.',
              'Keep an optional question for a recipient.',
            ][i % 4]!
          : 'This temporary structural preview marks where the writer must explain the source utility.',
    });
  }
  const article = {
    id: plan.owner.articleId,
    title: plan.topicTitle,
    content: { contentPlan: plan, blocks },
  };
  const artifacts = extractVisualArtifacts(article, { sourceOperations: true });
  const visibilityFailures: string[] = [];
  const capacityFailures: string[] = [];
  const candidates = artifacts
    .filter((a) => artifactPromiseTier(a, article).central)
    .map((a) => ({
      kind: a.kind,
      objectIds: a.payload.planSource?.objectIds ?? [],
      topologies: compatibleTopologies(a).filter((topology) => {
        try {
          const rendered = renderArtifact(a, article, 'OBJECT', { topology });
          const issues =
            (rendered.quality as { packageSourceIssues?: string[] }).packageSourceIssues ?? [];
          visibilityFailures.push(...issues);
          return !issues.length;
        } catch (error) {
          if (
            error instanceof Error &&
            /^(?:ARTIFACT_CAPACITY|ARTIFACT_PRESENTATION_CAPACITY)/.test(error.message)
          ) {
            capacityFailures.push(error.message);
            return false;
          }
          if (
            error instanceof Error &&
            /^(?:ARTIFACT_CAPACITY|ARTIFACT_SOURCE_COPY_CHANGED|PLAN_INVALID:|NO_CHECKED_FACT_CONTEXT)/.test(
              error.message,
            )
          )
            return false;
          throw error;
        }
      }),
    }))
    .filter((c) => c.topologies.length);
  // Diagnosis only; the extractor and certified topology contracts above
  // remain the eligibility authority. Encoding failures are authoring failures,
  // not honest editorial/capacity zeros.
  const centralObjects = plan.objects.filter((o) => fulfillment.objectIds.includes(o.id));
  const memberCount = Math.max(
    0,
    ...centralObjects.map((o) =>
      o.block.type === 'list'
        ? o.block.items.length
        : o.block.type === 'table'
          ? o.block.rows.length
          : 0,
    ),
  );
  const reference = ['COUNTED_LIST', 'CATEGORY_SET', 'REFERENCE'].includes(
    plan.readerPromise?.kind ?? '',
  );
  const action = ['CHECKLIST', 'STEP_PROCESS', 'TRACKER', 'SCHEDULE', 'CHALLENGE'].includes(
    plan.readerPromise?.kind ?? '',
  );
  const multiway =
    plan.readerPromise?.kind === 'DECISION_RULE' &&
    plan.readerPromise.minimumOutcomes > 2 &&
    centralObjects.some(
      (o) => o.block.type === 'table' && new Set(o.block.rows.map((r) => r[1])).size > 2,
    );
  const missingVisibleReference =
    !candidates.length && visibilityFailures.includes('PACKAGE_REFERENCE_MEANING_NOT_VISIBLE');
  const capacity =
    capacityFailures.length > 0 ||
    (reference &&
      memberCount >
        (plan.readerPromise?.kind === 'REFERENCE' &&
        plan.briefSnapshot.contentPackage.version === 'content-package@2'
          ? 8
          : 12)) ||
    (action && memberCount > 8) ||
    (plan.readerPromise?.kind === 'WORKSHEET' && memberCount > 6) ||
    (multiway &&
      (plan.briefSnapshot.contentPackage.version !== 'content-package@2' || memberCount > 4)) ||
    missingVisibleReference;
  const blockerKind = capacity ? ('CAPACITY_OR_TOPOLOGY' as const) : ('SOURCE_ENCODING' as const);
  return {
    state: candidates.length ? ('COMPATIBLE' as const) : ('STRUCTURE_LIMIT' as const),
    candidates,
    ...(candidates.length ? {} : { blockerKind }),
    reasons: candidates.length
      ? []
      : capacityFailures.length
        ? [...new Set(capacityFailures)]
        : missingVisibleReference
          ? [
              'The complete reference meanings are sealed, but no existing compatible certified topology renders them visibly. Preserve every term and definition; hidden metadata is not standalone reader utility.',
            ]
          : [
              capacity
                ? `The complete ${memberCount}-member canonical utility exceeds the existing certified family capacity. Preserve every member and outcome; do not substitute a peripheral object.`
                : 'The complete utility has no extractable compatible source encoding. Reference/category members need concise source-owned names (optionally Name — detail), action sets need complete actions, comparisons need full named columns and a matching A vs B caption, and worksheets need actual blank fields. Do not summarize away conditions or drop members.',
            ],
  };
}
