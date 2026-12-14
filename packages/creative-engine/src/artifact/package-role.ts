/** Package roles come from rebuilt sealed sources, never candidate metadata. */
import { readContentPlan, planHash } from '../../../content-engine/src/content-plan';
import {
  assessArticlePromise,
  normalizePromiseCopy,
} from '../../../content-engine/src/reader-promise';
import { artifactUtilityCopy } from './standalone';
import type { ArtifactArticle, VisualArtifact } from './model';

export interface SealedArtifactUtility {
  role: 'PRIMARY' | 'SECONDARY';
  sourceObjectIds: string[];
  label: string;
}
export function sealedArtifactUtility(
  artifact: VisualArtifact,
  article: ArtifactArticle,
): SealedArtifactUtility | null {
  try {
    const binding = artifact.payload.planSource;
    if (
      !binding ||
      binding.articleId !== article.id ||
      binding.revisionIdentity !== planHash(article)
    )
      return null;
    const plan = readContentPlan(article.content.contentPlan);
    if (plan.id !== binding.planId || plan.owner.articleId !== article.id || !plan.readerPromise)
      return null;
    const fulfillment = assessArticlePromise(plan, article.content.blocks, plan.readerPromise);
    if (fulfillment.state !== 'FULFILLED') return null;
    const ids = [...new Set(binding.objectIds)];
    if (
      !ids.length ||
      ids.length !== binding.objectIds.length ||
      ids.some((id) => !plan.objects.some((o) => o.id === id))
    )
      return null;
    if (
      (fulfillment.objectSets ?? fulfillment.objectIds.map((id) => [id])).some((set) =>
        set.every((id) => ids.includes(id)),
      )
    )
      return {
        role: 'PRIMARY',
        sourceObjectIds: ids,
        label: plan.briefSnapshot.contentPackage?.centralUtilityName ?? plan.topicTitle,
      };
    // One explicit secondary source owns one standalone useful object. A
    // mixed/partial source group cannot become a secondary by relabeling it.
    if (ids.length !== 1) return null;
    const object = plan.objects.find((o) => o.id === ids[0])!;
    const pkg = plan.briefSnapshot.contentPackage;
    const source = pkg?.secondarySources?.find(
      (s) =>
        object.sourceSections.length === 1 &&
        object.sourceSections[0] === s.sectionIndex &&
        planHash(object.block) === planHash(s.block) &&
        pkg.articleSections.some(
          (role) => role.sectionIndex === s.sectionIndex && role.role === 'SECONDARY',
        ),
    );
    if (!source) return null;
    const visible = normalizePromiseCopy(
      [
        ...artifactUtilityCopy(artifact),
        ...(artifact.payload.record?.columns ?? []),
        ...(artifact.payload.record?.rows.flat() ?? []),
        ...(artifact.payload.reference?.entries.flatMap((e) => [e.term, e.meaning]) ?? []),
      ].join(' '),
    );
    const supplies = (s: string) => !s.trim() || visible.includes(normalizePromiseCopy(s));
    const block = source.block;
    const fields =
      block.type === 'list'
        ? block.items
        : block.rows.every((r) => r.length === 2 && r[1] === '')
          ? block.rows.map((r) => r[0]!)
          : [...block.columns, ...block.rows.flat()];
    if (!fields.every(supplies)) return null;
    return {
      role: 'SECONDARY',
      sourceObjectIds: ids,
      label: plan.briefSnapshot.outline[source.sectionIndex]!.heading,
    };
  } catch {
    return null;
  }
}
