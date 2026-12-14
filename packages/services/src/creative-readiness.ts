import { readContentPlan } from '@budgettrellis/content-engine';
import { artifactPromiseTier } from './v4/reader-promise-selection';
import type { VisualArtifact, ArtifactArticle } from '../../creative-engine/src/artifact/model';
import { ARTIFACT_TEMPLATE, validateArtifactCurrentSource } from '@budgettrellis/creative-engine';
/** Read-only publication/approval eligibility. Transactions supply cached external I/O. */
import { getDb, type Prisma } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  validateCreativeSemanticReadiness,
  type SemanticReadiness,
  evaluateCurrentBatch,
  creativeHash,
  assessSimilarity,
  validateCreativeSpecMath,
  certifiedPortfolioSiblings,
  certifiedPortfolioMember,
} from '@budgettrellis/creative-engine';
import {
  currentCreativeBatch,
  HISTORY_STATUSES,
  factSheetFor,
  specFromRow,
} from './creative-state';
import type { StoredMathGuard, StoredSimilarity, BoardRecommendation } from './creative-guard';

export interface PublishSafetyResult {
  semantic?: SemanticReadiness;
  ready: boolean;
  issues: string[];
  checks: { name: string; passed: boolean; detail?: string }[];
}

export async function validateCreativePublishSafety(
  creativeId: string,
  forApproval = false,
  context: {
    db?: Prisma.TransactionClient;
    renderFileExists?: (key: string) => boolean;
    reviewStatus?: 'NOT_SELECTED';
  } = {},
): Promise<PublishSafetyResult> {
  const db = context.db ?? getDb();
  const creative = await db.creative.findUnique({
    where: { id: creativeId },
    include: { mediaAsset: true, article: true },
  });
  if (!creative) return { ready: false, issues: ['creative not found'], checks: [] };
  const meta = (creative.generationMeta as Record<string, unknown> | null) ?? {};
  const portfolio = certifiedPortfolioMember({
    spec: specFromRow(creative),
    generationMeta: creative.generationMeta,
  });
  const checks: PublishSafetyResult['checks'] = [];
  const add = (name: string, passed: boolean, detail?: string) =>
    checks.push({ name, passed, detail });

  add(
    'creative-approved',
    forApproval
      ? creative.status === 'RENDERED' ||
          (context.reviewStatus === 'NOT_SELECTED' && creative.status === 'NOT_SELECTED')
      : creative.status === 'APPROVED',
    `status ${creative.status}`,
  );
  add(
    'image-rendered',
    Boolean(creative.mediaAsset) &&
      creative.mediaAsset!.width === 1000 &&
      creative.mediaAsset!.height === 1500,
    creative.mediaAsset ? `${creative.mediaAsset.width}x${creative.mediaAsset.height}` : 'no asset',
  );
  const math = meta['mathGuard'] as StoredMathGuard | undefined;
  add(
    'math-qa',
    math?.status === 'PASS',
    math
      ? `${math.status}${math.issues?.length ? `: ${math.issues[0]?.reason}` : ''}`
      : 'not checked',
  );
  const render = meta['renderQa'] as { passed?: boolean } | undefined;
  add('render-qa', render?.passed === true, render ? String(render.passed) : 'not checked');
  const sim = meta['similarity'] as StoredSimilarity | undefined;
  add(
    'similarity-qa',
    sim ? sim.state !== 'DUPLICATE_BLOCKED' : false,
    sim ? sim.state : 'not checked',
  );
  const board = meta['board'] as BoardRecommendation | undefined;
  add('board-assigned', Boolean(board?.boardId), board?.boardName ?? 'none');
  add('title-present', creative.headline.trim().length > 8, creative.headline);
  if (creative.templateKey === ARTIFACT_TEMPLATE) {
    const sourceIssues = validateArtifactCurrentSource(specFromRow(creative), creative.article);
    add(
      'artifact-current-source',
      sourceIssues.length === 0,
      sourceIssues.join('; ') || 'Useful information and continuation match the current article',
    );
  }
  const rawPlan = (creative.article?.content as { contentPlan?: unknown } | null)?.contentPlan;
  if (rawPlan && typeof rawPlan === 'object' && 'readerPromise' in rawPlan) {
    try {
      const plan = readContentPlan(rawPlan),
        artifact = (creative.data as { artifact?: VisualArtifact } | null)?.artifact;
      const central =
        artifact && creative.article
          ? artifactPromiseTier(
              artifact,
              {
                id: creative.article.id,
                title: creative.article.title,
                content: creative.article.content as unknown as ArtifactArticle['content'],
              },
              plan.readerPromise,
            )
          : null;
      add(
        portfolio?.utilityRole === 'SECONDARY'
          ? 'sealed-secondary-utility'
          : 'central-reader-promise',
        Boolean(central?.central || portfolio?.utilityRole === 'SECONDARY'),
        portfolio?.utilityRole === 'SECONDARY'
          ? 'Complete sealed secondary utility; a QA-clean primary companion is required.'
          : central?.reasons.join('; ') ||
              (central?.central
                ? 'Complete central utility is source-bound.'
                : 'No source-bound central artifact.'),
      );
    } catch {
      add(
        'central-reader-promise',
        false,
        'Changed or unverifiable original reader promise/source plan.',
      );
    }
  }
  const semantic = validateCreativeSemanticReadiness(
    specFromRow(creative),
    creative.article ? factSheetFor(creative.article) : null,
    meta['direction'] ?? { promise: null },
  );
  if (semantic.applicable)
    add(
      'semantic-readiness',
      semantic.status === 'PASS',
      semantic.issues.map((i) => `${i.message} [${i.code}]`).join('; ') ||
        'Rendered supporting context and promise verified',
    );
  else add('subtitle-present', creative.subtitle.trim().length > 8);
  if (forApproval)
    add(
      'no-existing-pin',
      !(await db.pin.findFirst({ where: { creativeId } })),
      'creative must not already have a Pin',
    );
  const base = process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://budgettrellis.com';
  const expectedDest = `${base.replace(/\/$/, '')}/article/${creative.article?.slug ?? ''}`;
  add('destination-matches-site', creative.article != null, expectedDest);
  add(
    'article-published-or-approved',
    creative.article ? ['READY', 'PUBLISHED'].includes(creative.article.status) : false,
    creative.article?.status ?? 'no article',
  );
  add(
    'no-placeholder-text',
    !/\bTODO\b|lorem ipsum|example\.com|\[insert/i.test(
      `${creative.headline} ${creative.subtitle} ${creative.cta}`,
    ),
  );

  const hash = creativeHash(specFromRow(creative));
  const renderStamp = meta['renderQa'] as { specHash?: string; mediaAssetId?: string } | undefined;
  add(
    'current-spec-qa',
    meta['qaSpecHash'] === hash,
    'QA is stale unless it matches the current spec',
  );
  add(
    'current-render-qa',
    renderStamp?.specHash === hash &&
      Boolean(creative.mediaAssetId) &&
      renderStamp?.mediaAssetId === creative.mediaAssetId,
    'render must certify current spec and asset',
  );
  add(
    'render-file-exists',
    Boolean(creative.mediaAsset?.storageKey) &&
      (context.renderFileExists
        ? context.renderFileExists(creative.mediaAsset!.storageKey)
        : await getStorage().exists(creative.mediaAsset!.storageKey)),
  );
  const boards = await db.board.findMany({
    where: { id: board?.boardId ?? '', projectId: creative.projectId, enabled: true },
  });
  add(
    'board-enabled',
    boards.some((b) => b.id === board?.boardId && b.enabled && b.projectId === creative.projectId),
  );
  const siblings = await db.creative.findMany({ where: { articleId: creative.articleId ?? '' } });
  // Required-PHOTO invariant: a batch stamped photoRequired must contain a
  // final PHOTO member before ANY of its creatives is approval-eligible.
  {
    const batchSeq = Number(meta['batchSeq'] ?? 0);
    const cohort = siblings.filter(
      (c) => Number((c.generationMeta as { batchSeq?: number } | null)?.batchSeq ?? 0) === batchSeq,
    );
    const stamp = cohort
      .map(
        (c) =>
          (
            c.generationMeta as {
              photoRequired?: { required?: boolean; satisfied?: boolean; reason?: string };
            } | null
          )?.photoRequired,
      )
      .find((r) => r?.required);
    if (stamp && !stamp.satisfied) {
      const hasPhoto = cohort.some(
        (c) => (c.generationMeta as { mediaTreatment?: string } | null)?.mediaTreatment === 'PHOTO',
      );
      if (!hasPhoto)
        add(
          'batch-photo-required',
          false,
          stamp.reason ?? 'this batch requires at least one final PHOTO creative',
        );
    }
  }
  const batch = currentCreativeBatch(siblings, creative.articleId ?? '');
  if (portfolio?.utilityRole === 'SECONDARY') {
    const primary = batch.creatives.some((row) => {
      const identity = certifiedPortfolioMember({
        spec: specFromRow(row),
        generationMeta: row.generationMeta,
      });
      const stamp = row.generationMeta as {
        batchId?: string;
        qaSpecHash?: string;
        mathGuard?: { status?: string };
        renderQa?: { passed?: boolean; specHash?: string; mediaAssetId?: string };
      } | null;
      const hash = creativeHash(specFromRow(row));
      return (
        ['RENDERED', 'APPROVED', 'NOT_SELECTED'].includes(row.status) &&
        identity?.utilityRole === 'PRIMARY' &&
        identity.sourceSeal === portfolio.sourceSeal &&
        identity.articleIdentity === portfolio.articleIdentity &&
        stamp != null &&
        stamp.batchId === meta['batchId'] &&
        stamp.mathGuard?.status === 'PASS' &&
        Boolean(row.mediaAssetId) &&
        stamp.qaSpecHash === hash &&
        stamp.renderQa?.passed === true &&
        stamp.renderQa.specHash === hash &&
        stamp.renderQa.mediaAssetId === row.mediaAssetId
      );
    });
    add(
      'portfolio-primary-candidate',
      primary,
      'Secondary candidates require a current QA-clean primary from the same sealed package and batch.',
    );
  }
  try {
    add(
      'current-batch-qa',
      evaluateCurrentBatch(
        batch.creatives.map((c) => ({
          id: c.id,
          spec: specFromRow(c),
          generationMeta: c.generationMeta,
        })),
      ).passed,
    );
  } catch {
    add(
      'current-batch-qa',
      false,
      'A current creative contains an invalid or unbound render specification.',
    );
  }
  const latest = siblings.reduce(
    (n, c) =>
      Math.max(n, Number((c.generationMeta as { batchSeq?: number } | null)?.batchSeq ?? 0)),
    0,
  );
  add(
    'current-review-batch',
    Number(meta['batchSeq'] ?? 0) === latest && !meta['supersededByCreativeId'],
  );
  const peers = await db.creative.findMany({
    where: {
      projectId: creative.projectId,
      id: { not: creative.id },
      status: { notIn: [...HISTORY_STATUSES] },
    },
    select: {
      id: true,
      articleId: true,
      headline: true,
      subtitle: true,
      family: true,
      hookType: true,
      templateKey: true,
      generationMeta: true,
      layout: true,
      data: true,
      cta: true,
    },
  });
  const comparable = (c: (typeof peers)[number]) => ({
    ...c,
    visualStrategy: (c.generationMeta as { visualStrategy?: string } | null)?.visualStrategy,
  });
  const currentSimilarity = assessSimilarity(
    comparable(creative),
    peers
      .filter(
        (p) =>
          p.id !== creative.id &&
          !(
            meta['batchId'] &&
            certifiedPortfolioSiblings(
              { spec: specFromRow(creative), generationMeta: creative.generationMeta },
              {
                spec: specFromRow(p as Parameters<typeof specFromRow>[0]),
                generationMeta: p.generationMeta,
              },
            )
          ),
      )
      .map(comparable),
  );
  const nearestHeadline = currentSimilarity.closestId
    ? peers.find((p) => p.id === currentSimilarity.closestId)?.headline
    : undefined;
  add(
    'current-similarity',
    currentSimilarity.state !== 'DUPLICATE_BLOCKED',
    currentSimilarity.state === 'DUPLICATE_BLOCKED'
      ? `too similar to an existing creative${nearestHeadline ? ` (“${nearestHeadline.slice(0, 48)}”)` : ''} — rework it into a genuinely different composition`
      : undefined,
  );
  const facts = creative.article ? factSheetFor(creative.article) : null;
  add('current-math', validateCreativeSpecMath(specFromRow(creative), facts).status === 'PASS');

  const issues = checks
    .filter((c) => !c.passed)
    .map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ''}`);
  return { ready: issues.length === 0, issues, checks, semantic };
}
