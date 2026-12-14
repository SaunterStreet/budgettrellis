import { artifactPromiseTier } from './reader-promise-selection';
import type { ReaderPromise } from '@budgettrellis/content-engine';
import { readContentPlan } from '../../../content-engine/src/content-plan';
import type { ArtifactArticle, VisualArtifact } from '../../../creative-engine/src/artifact/model';

const STOP =
  /^(?:a|an|the|to|of|for|and|or|your|you|in|on|with|how|what|why|when|simple|guide|practical)$/;
const tokens = (copy: string) =>
  new Set(
    copy
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.test(w))
      .map((w) => w.replace(/(?:ies|s)$/, (m) => (m === 'ies' ? 'y' : ''))),
  );
const overlap = (a: string, b: string) => {
  const wanted = tokens(a),
    present = tokens(b);
  return wanted.size ? [...wanted].filter((w) => present.has(w)).length / wanted.size : 0;
};
import { artifactUtilityCopy } from '../../../creative-engine/src/artifact/standalone';
export { artifactUtilityCopy } from '../../../creative-engine/src/artifact/standalone';
const MAINTENANCE =
  /\b(?:add (?:a |an |the )?(?:final |note |not sure yet )?(?:row|column)|set (?:a |the )?(?:monthly )?review date|update (?:the |your )?(?:\w+ ){0,3}column|save this (?:worksheet|template)|keep the tracker|revisit it)\b/i;
const DEPENDENT =
  /\b(?:above|below|two circled|each one|this worksheet|the section|the table|running balance column)\b/i;
const WEIGHTS: Record<VisualArtifact['kind'], number> = {
  WORKSHEET: 3,
  DECISION: 4,
  CALCULATION: 2,
  TRACKER: 3,
  ACTION_CHECKLIST: 3,
  COMPARISON: 4,
  SCHEDULE: 3,
  CHECKLIST: 3,
  PROCESS: 3,
};

/** Deterministic, additive evidence. Never consults profile history or a model.
 * Scores describe importance; provenance/QA remain independent hard gates. */
export function rankArtifactUtility(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  promiseOverride?: ReaderPromise,
) {
  const copy = artifactUtilityCopy(artifact),
    usefulCopy = copy.join(' ');
  let workingTitle = article.title,
    keyword = '',
    brief = '',
    sourceRole = '';
  let illustrativeObject = false;
  let sourcePosition = Math.min(...artifact.sources.map((s) => s.blockIndex));
  if (article.content.contentPlan !== undefined) {
    const plan = readContentPlan(article.content.contentPlan);
    workingTitle = plan.topicTitle;
    keyword = plan.briefSnapshot.keywords[0] ?? '';
    brief = plan.briefSnapshot.angle;
    const bound = plan.objects.filter((o) => artifact.payload.planSource?.objectIds.includes(o.id));
    illustrativeObject = bound.some((o) => o.block.type === 'example' && Boolean(o.block.check));
    sourceRole = bound.map((o) => o.name).join(' ');
    const sections = bound.flatMap((o) => o.sourceSections);
    sourcePosition = Math.min(...sections);
  }
  const title = `${article.title} ${workingTitle}`;
  const decisionPromise = /\b(?:filter|decision|vs|versus|or)\b/i.test(title);
  const categoriesPromise = /\b(?:categor(?:y|ies)|expenses|groups|buckets)\b/i.test(title);
  const routinePromise = /\b(?:checklist|reset|routine|paycheck|payday|steps)\b/i.test(title);
  const rows =
    artifact.payload.rows?.length ??
    artifact.payload.items?.length ??
    artifact.payload.checklist?.items.length ??
    artifact.payload.worksheet?.fields.length ??
    artifact.payload.tracker?.entries.length ??
    0;
  const categoryObject =
    artifact.kind === 'CHECKLIST' ||
    (artifact.kind === 'COMPARISON' && !artifact.payload.sourceOperation);
  const promisedCount = title.match(
    /\b(\d+)\s+(?:\w+\s+){0,3}(?:categories|expenses|groups|buckets)\b/i,
  )?.[1];
  const components = {
    kind: WEIGHTS[artifact.kind],
    titleAlignment: 8 * overlap(title, `${artifact.purpose} ${usefulCopy}`),
    keywordAlignment: 3 * overlap(keyword, usefulCopy),
    briefAlignment: 2 * overlap(brief, usefulCopy),
    canonicalRole: artifact.payload.planSource ? 2 : 0,
    sourceRole: 2 * overlap(title, sourceRole),
    promisedObject:
      (decisionPromise &&
      (['DECISION', 'COMPARISON'].includes(artifact.kind) ||
        artifact.payload.utilityRole === 'QUESTION_FILTER')
        ? 8
        : 0) +
      (categoriesPromise && categoryObject ? 8 : 0) +
      (routinePromise && artifact.kind === 'ACTION_CHECKLIST' ? 4 : 0),
    completeness:
      promisedCount && categoryObject
        ? rows === Number(promisedCount)
          ? 4
          : -2
        : rows >= 3
          ? 2
          : rows === 2
            ? 0.5
            : 0,
    sourceProminence: sourcePosition <= 2 ? 2 : sourcePosition <= 6 ? 1 : 0,
    richness: Math.min(2, tokens(usefulCopy).size / 20),
    maintenance: copy.length
      ? (-10 * copy.filter((s) => MAINTENANCE.test(s)).length) / copy.length
      : 0,
    continuationDependence: copy.length
      ? (-4 * copy.filter((s) => DEPENDENT.test(s)).length) / copy.length
      : 0,
    illustrative:
      artifact.payload.sourceOperation || artifact.payload.challenge || illustrativeObject ? -3 : 0,
  };
  return {
    score: Object.values(components).reduce((a, b) => a + b, 0),
    components,
    semantic: artifactPromiseTier(artifact, article, promiseOverride),
  };
}
