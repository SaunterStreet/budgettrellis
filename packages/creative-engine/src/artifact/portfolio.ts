/** Narrow identity contract for materially different presentations of one
 * sealed central utility. Metadata alone never grants a duplicate exemption. */
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { sealedArtifactUtility } from './package-role';
import type { CreativeSpec } from '../types';
import { artifactHash, validateArtifact, type ArtifactArticle } from './model';
import { artifactUsefulValueIdentity } from './equivalence';
import {
  portfolioTopologies,
  parseTopologyLayoutId,
  type ArtifactTopologyId,
} from './presentation-diversity';
import { ARTIFACT_TEMPLATE, renderArtifactSpec } from './spec';

export interface CreativePortfolioIdentity {
  version: 'creative-portfolio@1';
  utilityId: string;
  utilityLabel: string;
  topology: ArtifactTopologyId;
  materialKey: string;
  sourceSeal: string;
  articleIdentity: string;
  materiallyDistinctFromRecent: boolean;
  /** Missing only on retained primary-only portfolio certificates. */
  utilityRole?: 'PRIMARY' | 'SECONDARY';
  sourceObjectIds?: string[];
}
export interface PortfolioMember {
  spec: CreativeSpec;
  generationMeta?: unknown;
}

export function portfolioIdentity(
  spec: CreativeSpec,
  recent: readonly { topology: string }[] = [],
): CreativePortfolioIdentity | null {
  try {
    if (spec.templateKey !== ARTIFACT_TEMPLATE) return null;
    const a = spec.data.artifact,
      article = spec.data.artifactArticle as ArtifactArticle | undefined;
    const binding = a?.payload.planSource;
    if (!a || !article || !binding || validateArtifact(a, article).length) return null;
    const plan = readContentPlan(article.content.contentPlan);
    if (!plan.readerPromise || binding.articleId !== article.id || plan.id !== binding.planId)
      return null;
    const utility = sealedArtifactUtility(a, article);
    if (!utility) return null;
    const rendered = renderArtifactSpec(spec),
      topology = parseTopologyLayoutId(spec.layout);
    if (
      !topology ||
      (rendered as { topology?: string }).topology !== topology ||
      !portfolioTopologies(a).includes(topology)
    )
      return null;
    // Exact geometry is canonical and validated by renderArtifactSpec; source
    // members/conditions cannot be changed to create another candidate.
    const materialKey = artifactHash({
      nodes: rendered.plan.nodes.map((n) => ({ kind: n.kind, role: n.role, box: n.box })),
    });
    return {
      version: 'creative-portfolio@1',
      utilityId: artifactUsefulValueIdentity(a),
      utilityLabel: utility.label,
      utilityRole: utility.role,
      sourceObjectIds: utility.sourceObjectIds,
      topology,
      materialKey,
      sourceSeal: plan.id,
      articleIdentity: binding.revisionIdentity,
      materiallyDistinctFromRecent: !recent.slice(0, 12).some((e) => e.topology === topology),
    };
  } catch {
    return null;
  }
}

export function certifiedPortfolioMember(
  member: PortfolioMember,
): CreativePortfolioIdentity | null {
  const stored = (member.generationMeta as { portfolio?: CreativePortfolioIdentity } | null)
    ?.portfolio;
  // Historical rows never opted into portfolios. Do not rebuild their source
  // and presentation merely to discover absent opt-in metadata.
  if (!stored || stored.version !== 'creative-portfolio@1') return null;
  const actual = portfolioIdentity(member.spec);
  if (!actual) return null;
  for (const key of [
    'version',
    'utilityId',
    'utilityLabel',
    'topology',
    'materialKey',
    'sourceSeal',
    'articleIdentity',
  ] as const)
    if (stored[key] !== actual[key]) return null;
  if (
    (stored.utilityRole !== undefined && stored.utilityRole !== actual.utilityRole) ||
    (actual.utilityRole === 'SECONDARY' && stored.utilityRole !== 'SECONDARY') ||
    (stored.sourceObjectIds !== undefined &&
      JSON.stringify(stored.sourceObjectIds) !== JSON.stringify(actual.sourceObjectIds)) ||
    (actual.utilityRole === 'SECONDARY' && !stored.sourceObjectIds)
  )
    return null;
  return actual;
}

/** Bounded material presentations from ONE verified package. The duplicate
 * exemption itself remains limited to the exact same utility's siblings. */
export function certifiedPortfolioPackage(members: readonly PortfolioMember[]): boolean {
  if (!members.length || members.length > 8) return false;
  const identities = members.map(certifiedPortfolioMember);
  if (identities.some((identity) => !identity)) return false;
  const first = identities[0]!;
  if (!identities.some((identity) => identity!.utilityRole === 'PRIMARY')) return false;
  return members.every((member, index) => {
    const identity = identities[index]!;
    if (
      identity.sourceSeal !== first.sourceSeal ||
      identity.articleIdentity !== first.articleIdentity ||
      member.spec.data.artifactArticle?.id !== members[0]!.spec.data.artifactArticle?.id
    )
      return false;
    return members.slice(0, index).every((other, otherIndex) => {
      const previous = identities[otherIndex]!;
      const leftBatch = (member.generationMeta as { batchId?: string } | null)?.batchId;
      const rightBatch = (other.generationMeta as { batchId?: string } | null)?.batchId;
      if ((leftBatch || rightBatch) && (!leftBatch || leftBatch !== rightBatch)) return false;
      return identity.utilityId === previous.utilityId
        ? certifiedPortfolioSiblings(member, other)
        : identity.topology !== previous.topology && identity.materialKey !== previous.materialKey;
    });
  });
}

/** Same source, exact payload, different material topology only. A changed
 * source, forged identity, cross-article twin or identical layout stays blocked. */
export function certifiedPortfolioSiblings(a: PortfolioMember, b: PortfolioMember): boolean {
  const left = certifiedPortfolioMember(a),
    right = certifiedPortfolioMember(b);
  const batchA = (a.generationMeta as { batchId?: string } | null)?.batchId;
  const batchB = (b.generationMeta as { batchId?: string } | null)?.batchId;
  return Boolean(
    left &&
    right &&
    (!(batchA || batchB) || (batchA && batchA === batchB)) &&
    a.spec.data.artifactArticle?.id === b.spec.data.artifactArticle?.id &&
    left.sourceSeal === right.sourceSeal &&
    left.articleIdentity === right.articleIdentity &&
    left.utilityId === right.utilityId &&
    left.topology !== right.topology &&
    left.materialKey !== right.materialKey &&
    artifactHash(a.spec.data.artifact) === artifactHash(b.spec.data.artifact),
  );
}
