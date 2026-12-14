import { packagePresentationIssues } from './package-presentation';
/** Canonical persisted adapter. Snapshot reproduces pixels; current article authorizes use. */
import type { CreativeSpec } from '../types';
import { planHash } from '../../../content-engine/src/content-plan';
import { validateArtifact, type ArtifactArticle, type VisualArtifact } from './model';
import { parseWorksheetLayoutId, presentationGrammar, type WorksheetTopology } from './grammar';
import {
  parseTopologyLayoutId,
  topologyLayoutId,
  type ArtifactTopologyId,
} from './presentation-diversity';
import { renderArtifact, type RenderArtifactOptions } from './presentation';
export const ARTIFACT_TEMPLATE = 'artifact@1';
export type ArtifactPresentation = 'OBJECT' | 'REFERENCE';
function payload(spec: Pick<CreativeSpec, 'data'>) {
  const { artifact, artifactArticle, presentation } = spec.data;
  if (!artifact || !artifactArticle || !['OBJECT', 'REFERENCE'].includes(String(presentation)))
    throw new Error('INVALID_ARTIFACT_SPEC');
  return { artifact, article: artifactArticle, presentation: presentation as ArtifactPresentation };
}
function canonical(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  presentation: ArtifactPresentation,
  render: ReturnType<typeof renderArtifact>,
): CreativeSpec {
  const headlineNode = render.plan.nodes.find((n) => n.role === 'headline');
  // Number-led hooks ("7-Day No-Spend Reset") set as NUMBER nodes; their copy
  // lives in the item values.
  const headline = headlineNode?.text ?? headlineNode?.items?.map((i) => i.value ?? '').join('');
  const cta = render.plan.nodes.find((n) => n.role === 'cta')?.text;
  if (!headline || !cta) throw new Error('ARTIFACT_COPY_MISSING');
  void 0;
  return {
    templateKey: ARTIFACT_TEMPLATE,
    family:
      artifact.kind === 'CALCULATION' || artifact.kind === 'WORKSHEET'
        ? 'CALCULATOR'
        : artifact.kind === 'COMPARISON'
          ? 'COMPARISON'
          : artifact.kind === 'TRACKER'
            ? 'SAVINGS_CHALLENGE'
            : artifact.kind === 'PROCESS'
              ? 'STEP_BY_STEP'
              : artifact.kind === 'DECISION'
                ? 'PROBLEM_SOLUTION'
                : artifact.kind === 'SCHEDULE'
                  ? 'INFOGRAPHIC'
                  : 'CHECKLIST',
    hookType:
      artifact.kind === 'CALCULATION'
        ? 'NUMBER'
        : artifact.kind === 'COMPARISON'
          ? 'COMPARISON'
          : 'LIST',
    // The layout records the material topology actually used, so persisted
    // metadata and operator tooling can distinguish a numbered rail from a
    // flow or timeline, a form from a ledger split or fill-in card — without
    // re-deriving history. Default topologies keep their historical layout
    // names so retained creatives and their hashes stay stable.
    layout: `${(render as { topology?: ArtifactTopologyId }).topology ? topologyLayoutId((render as { topology: ArtifactTopologyId }).topology) : layoutGrammar(artifact)}-${presentation.toLowerCase()}`,
    headline,
    subtitle: '',
    cta,
    palette: 'sage',
    data: { artifact, artifactArticle: article, presentation },
  };
}
const layoutGrammar = (artifact: VisualArtifact): string => {
  // Only the action/category item families gained adaptive grammars; every
  // other family keeps its historical kind-based layout name so persisted
  // specs and their hashes remain stable.
  if (artifact.kind === 'ACTION_CHECKLIST' || artifact.kind === 'CHECKLIST')
    return presentationGrammar(artifact).id.toLowerCase().replace(/_/g, '-');
  return artifact.kind.toLowerCase();
};

export function buildArtifactSpec(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  presentation: ArtifactPresentation = 'OBJECT',
  opts: RenderArtifactOptions = {},
): CreativeSpec {
  return canonical(
    artifact,
    article,
    presentation,
    renderArtifact(artifact, article, presentation, opts),
  );
}
export function renderArtifactSource(spec: Pick<CreativeSpec, 'templateKey' | 'data' | 'layout'>) {
  if (spec.templateKey !== ARTIFACT_TEMPLATE) throw new Error('INVALID_ARTIFACT_TEMPLATE');
  const { artifact, article, presentation } = payload(spec);
  // The persisted layout IS the chosen topology — re-rendering reproduces the
  // same composition without re-deriving recent history. New layouts carry a
  // catalog topology id; legacy layouts parse through the same map.
  const topology: ArtifactTopologyId | undefined = spec.layout
    ? (parseTopologyLayoutId(spec.layout) ?? undefined)
    : undefined;
  const worksheetTopology: WorksheetTopology | undefined = spec.layout
    ? (parseWorksheetLayoutId(spec.layout) ?? undefined)
    : undefined;
  return renderArtifact(artifact, article, presentation, {
    ...(worksheetTopology ? { worksheetTopology } : {}),
    ...(topology && !worksheetTopology ? { topology } : {}),
  });
}
export function renderArtifactSpec(spec: CreativeSpec) {
  const { artifact, article, presentation } = payload(spec);
  const render = renderArtifactSource(spec);
  const expected = canonical(artifact, article, presentation, render);
  for (const key of [
    'family',
    'hookType',
    'layout',
    'headline',
    'subtitle',
    'cta',
    'palette',
  ] as const) {
    if (spec[key] === expected[key]) continue;
    // Creatives persisted before the adaptive-grammar layout naming remain
    // valid: their kind-based layout is the same deterministic presentation.
    if (
      key === 'layout' &&
      spec.layout === `${artifact.kind.toLowerCase()}-${presentation.toLowerCase()}`
    )
      continue;
    throw new Error(`ARTIFACT_SPEC_MISMATCH:${key}`);
  }
  return render;
}
export function validateArtifactCurrentSource(
  spec: CreativeSpec,
  article: { id: string; title: string; content: unknown } | null,
): string[] {
  if (spec.templateKey !== ARTIFACT_TEMPLATE) return [];
  try {
    const rendered = renderArtifactSpec(spec);
    const binding = payload(spec);
    const visibleIssues = packagePresentationIssues(
      binding.artifact,
      binding.article,
      rendered.texts,
    );
    if (visibleIssues.length) return visibleIssues;
  } catch {
    // A persisted creative whose re-render under the current adaptive grammar
    // no longer matches is presentation drift, not tampering or source drift.
    // The drift signal is an intact plan binding: the same article, same
    // certified plan revision, objects still bound — only the extraction or
    // presentation copy moved on. Anything else stays a spec failure.
    const legacyPlan = spec.data.artifact?.payload.planSource;
    if (
      article &&
      article.content &&
      Array.isArray((article.content as { blocks?: unknown }).blocks) &&
      legacyPlan &&
      legacyPlan.articleId === article.id &&
      legacyPlan.revisionIdentity ===
        planHash({
          id: article.id,
          title: article.title,
          content: article.content as ArtifactArticle['content'],
        })
    )
      return ['LEGACY_PRESENTATION_REVISION'];
    return ['INVALID_ARTIFACT_SPEC'];
  }
  if (
    !article ||
    !article.content ||
    !Array.isArray((article.content as { blocks?: unknown }).blocks)
  )
    return ['MISSING_CURRENT_ARTICLE'];
  return validateArtifact(spec.data.artifact!, {
    id: article.id,
    title: article.title,
    content: article.content as ArtifactArticle['content'],
  });
}
