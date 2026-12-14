import { z } from 'zod';
import { project as defaultProjectConfig } from '@budgettrellis/config';
import {
  preserveArticlePlan,
  qualitativePlanRepair,
  PLACEHOLDER_PATTERNS,
  certifiedBiweeklyRepair,
  blockSchema,
  blocksToPlainText,
  buildQaRepairPrompt,
  classifyQaCheck,
  claimStillPresent,
  extractProtectedNumbers,
  findBlockForClaim,
  findBlocksMatching,
  normalizeGeneratedBlocks,
  numberPresentInText,
  recomputeExampleChecks,
  relevelHeadings,
  stripInvalidLinksFromBlocks,
  validateQaRepairPatch,
  type Block,
  type QaCheck,
  type QaRepairPatch,
  type RepairCategory,
} from '@budgettrellis/content-engine';
import { getDb, Prisma } from '@budgettrellis/database';
import { readingMinutes } from '@budgettrellis/shared';
import { createRoutedProvider } from './ai-settings';
import { runArticleQa } from './articles';

/**
 * QA Repair Loop services.
 *
 * Workflow: QA → targeted AI repair of repairable issues → deterministic
 * validation → new ArticleRevision → claim reconciliation → QA rerun →
 * human review → Approve. The AI is an editor for single blocks/fields; it
 * never regenerates the article and never approves or publishes anything.
 *
 * Phases are split deliberately: provider calls happen OUTSIDE the write
 * transaction (no locks held across a network call); the write transaction
 * re-verifies revision + target-block state and rejects stale patches.
 */

export const MAX_AI_REPAIR_PASSES = 1;
/** Token/cost bound per operator click — one pass repairs few, small targets. */
const MAX_AI_CALLS_PER_PASS = 4;

type Tx = Prisma.TransactionClient;

// ---------------------------------------------------------------------------
// Issue view (server-side classification for the admin QA page)
// ---------------------------------------------------------------------------

export interface QaIssueView {
  checkId: string;
  severity: 'critical' | 'warning' | 'info';
  message: string;
  category: RepairCategory;
  aiRepairable: boolean;
  deterministicRepairable?: boolean;
  repairLabel?: string;
  sourceRequired: boolean;
  /** Block index when the issue maps to a specific block, else null. */
  blockIndex: number | null;
  notRepairableReason?: string;
}

export interface QaRepairView {
  issues: QaIssueView[];
  aiEligibleCount: number;
  repairableCount: number;
  passesUsed: number;
  maxPasses: number;
  maxPassesReached: boolean;
  revisionVersion: number;
}

interface ArticleSnapshot {
  id: string;
  projectId: string;
  status: string;
  title: string;
  excerpt: string;
  seoDescription: string;
  blocks: Block[];
  content: unknown;
  sources: { id: string; claimType: string; claim: string; url: string | null; status: string }[];
}

async function loadSnapshot(db: Tx, articleId: string): Promise<ArticleSnapshot | null> {
  const article = await db.article.findUnique({
    where: { id: articleId },
    include: { sources: true },
  });
  if (!article) return null;
  return {
    id: article.id,
    projectId: article.projectId,
    status: article.status,
    title: article.title,
    excerpt: article.excerpt,
    seoDescription: article.seoDescription,
    content: article.content,
    blocks: ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[],
    sources: article.sources.map((s) => ({
      id: s.id,
      claimType: s.claimType,
      claim: s.claim,
      url: s.url,
      status: s.status,
    })),
  };
}

function latestRevisionVersion(revisions: { version: number }[]): number {
  return revisions.length > 0 ? Math.max(...revisions.map((r) => r.version)) : 0;
}

/** Per-check target location shared by the view and the repair pass. */
function locateIssueTargets(
  check: QaCheck,
  snap: ArticleSnapshot,
): { blockIndexes: number[]; fieldKinds: ('excerpt' | 'seo_description')[]; notes: string[] } {
  const blockIndexes: number[] = [];
  const fieldKinds: ('excerpt' | 'seo_description')[] = [];
  const notes: string[] = [];
  switch (check.id) {
    case 'claims-sourced': {
      const unverified = snap.sources.filter(
        (s) => s.claimType === 'SOURCE_REQUIRED_FACT' && !s.url,
      );
      for (const s of unverified) {
        const idx = findBlockForClaim(s.claim, snap.blocks);
        if (idx == null)
          notes.push(
            `Claim not locatable in content — verify it with a real source or edit the wording manually: "${s.claim.slice(0, 60)}"`,
          );
        else blockIndexes.push(idx);
      }
      break;
    }
    case 'placeholder-text':
      blockIndexes.push(...findBlocksMatching(snap.blocks, PLACEHOLDER_PATTERNS));
      break;
    case 'generation-artifacts':
      blockIndexes.push(...findArtifactBlocks(snap.blocks));
      break;
    case 'duplicate-headings': {
      const seen = new Map<string, number[]>();
      snap.blocks.forEach((b, i) => {
        if (b.type !== 'heading') return;
        const key = b.text.trim().toLowerCase();
        seen.set(key, [...(seen.get(key) ?? []), i]);
      });
      for (const indexes of seen.values())
        if (indexes.length > 1) blockIndexes.push(...indexes.slice(1));
      break;
    }
    case 'image-alt':
      snap.blocks.forEach((b, i) => {
        if (b.type === 'image' && b.alt.trim().length < 5) blockIndexes.push(i);
      });
      break;
    case 'description-present': {
      if (snap.excerpt.trim().length < 50) fieldKinds.push('excerpt');
      if (snap.seoDescription.trim().length < 50) fieldKinds.push('seo_description');
      break;
    }
    case 'excerpt-length':
      if (snap.excerpt.length > 165) fieldKinds.push('excerpt');
      break;
    default:
      break;
  }
  return { blockIndexes: [...new Set(blockIndexes)].sort((a, b) => a - b), fieldKinds, notes };
}

function findArtifactBlocks(blocks: Block[]): number[] {
  const patterns: [RegExp, string][] = [
    [/in this (?:article|post),? (?:we|i)? ?(?:will|you)/i, 'opener'],
    [/in today'?s world/i, 'world'],
    [/delve into/i, 'delve'],
    [/it'?s important to note/i, 'note'],
    [/as (?:an )?ai language model/i, 'ai model'],
    [/\*\*[^*]+\*\*/, 'markdown'],
  ];
  return findBlocksMatching(blocks, patterns);
}

export async function getQaRepairView(articleId: string): Promise<QaRepairView | null> {
  const db = getDb();
  const article = await db.article.findUnique({
    where: { id: articleId },
    include: { sources: true, revisions: { select: { version: true, source: true } } },
  });
  if (!article) return null;
  const snap: ArticleSnapshot = {
    id: article.id,
    projectId: article.projectId,
    status: article.status,
    title: article.title,
    excerpt: article.excerpt,
    seoDescription: article.seoDescription,
    content: article.content,
    blocks: ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[],
    sources: article.sources.map((s) => ({
      id: s.id,
      claimType: s.claimType,
      claim: s.claim,
      url: s.url,
      status: s.status,
    })),
  };
  const qa = article.qaReport as { checks?: QaCheck[] } | null;
  const failing = (qa?.checks ?? []).filter((c) => !c.passed);
  const certified = certifiedBiweeklyRepair(snap.blocks, snap.sources);
  // Illustrative unbound amounts ("I'm using $50 of this extra money…") are
  // deterministically rewritable to their qualitative equivalent; asserted
  // amounts and conflicts are not — qualitativePlanRepair reports that.
  const planRepair = qualitativePlanRepair({ id: snap.id, content: snap.content });
  const planQualitativeRepairable = Boolean(planRepair?.complete);
  const issues: QaIssueView[] = failing.map((check) => {
    const cls = classifyQaCheck(check.id);
    const { blockIndexes, fieldKinds, notes } = locateIssueTargets(check, snap);
    const locatable = blockIndexes.length > 0 || fieldKinds.length > 0;
    const deterministicRepairable =
      snap.status !== 'PUBLISHED' &&
      (check.id === 'internal-links' ||
        (check.id === 'claims-sourced' && Boolean(certified)) ||
        (check.id === 'content-plan' && planQualitativeRepairable) ||
        ['heading-hierarchy', 'calculations'].includes(check.id));
    let aiRepairable = cls.aiRepairable && locatable && !deterministicRepairable;
    let notRepairableReason: string | undefined;
    if (cls.aiRepairable && !locatable) {
      notRepairableReason = notes[0] ?? 'No locatable target found for this issue — edit manually.';
    }
    if (snap.status === 'PUBLISHED') {
      aiRepairable = false;
      notRepairableReason = 'Article is published — repairs are disabled.';
    }
    return {
      checkId: check.id,
      severity: check.severity,
      message: check.message,
      category: cls.category,
      aiRepairable,
      deterministicRepairable,
      repairLabel: deterministicRepairable
        ? check.id === 'internal-links'
          ? 'Broken internal link — can remove safely'
          : check.id === 'claims-sourced'
            ? 'Unsupported qualifier — verified math can replace it'
            : check.id === 'content-plan'
              ? 'Illustrative amount — qualitative rewrite is safe'
              : 'Can repair safely'
        : undefined,
      sourceRequired: cls.sourceRequired,
      blockIndex: blockIndexes.length === 1 ? blockIndexes[0]! : null,
      notRepairableReason: deterministicRepairable ? undefined : notRepairableReason,
    };
  });
  const passesUsed = article.revisions.filter((r) => r.source === 'AI_QA_REPAIR').length;
  const revisionVersion = latestRevisionVersion(article.revisions);
  const maxPassesReached = passesUsed >= MAX_AI_REPAIR_PASSES;
  return {
    issues,
    repairableCount: maxPassesReached
      ? 0
      : issues.filter((i) => i.aiRepairable || i.deterministicRepairable).length,
    aiEligibleCount: maxPassesReached ? 0 : issues.filter((i) => i.aiRepairable).length,
    passesUsed,
    maxPasses: MAX_AI_REPAIR_PASSES,
    maxPassesReached,
    revisionVersion,
  };
}

// ---------------------------------------------------------------------------
// Repair pass
// ---------------------------------------------------------------------------

export interface QaRepairChange {
  issueId: string;
  kind: 'block' | 'excerpt' | 'seo_description';
  blockIndex: number | null;
  before: string;
  after: string;
  reason: string;
}

export type QaRepairOutcome =
  | {
      ok: true;
      newRevisionVersion: number;
      repairPass: number;
      changes: QaRepairChange[];
      skipped: { issueId: string; error: string }[];
      provider: string;
      model: string;
      promptVersion: string;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number | null;
      qa: { score: number; criticalFailures: number; warnings: number; passed: boolean };
    }
  | { ok: false; reason: string };

interface AiTarget {
  issueId: string;
  sourceRequired: boolean;
  kind: 'block' | 'excerpt' | 'seo_description';
  blockIndex?: number;
  allowedOperations: string[];
}

function allowedOpsForBlock(block: Block): string[] {
  switch (block.type) {
    case 'paragraph':
      return ['replace_paragraph_text', 'replace_block'];
    case 'heading':
      return ['replace_heading_text', 'replace_block'];
    default:
      return ['replace_block'];
  }
}

function previousHeading(blocks: Block[], index: number): string | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b?.type === 'heading') return b.text;
  }
  return undefined;
}

/**
 * ONE operator-initiated repair pass: applies targeted AI patches plus
 * deterministic code repairs, creates a new revision, reconciles the claim
 * ledger, and reruns QA — all in one transaction. Never approves/publishes.
 */
export async function repairArticleQaIssues(
  articleId: string,
  opts: { expectedRevisionVersion?: number; actorId?: string } = {},
): Promise<QaRepairOutcome> {
  const db = getDb();

  // -- Gate: pass limit + published guard (read-only). --
  const pre = await db.article.findUnique({
    where: { id: articleId },
    select: { status: true, revisions: { select: { version: true, source: true } } },
  });
  if (!pre) return { ok: false, reason: 'Article not found.' };
  if (pre.status === 'PUBLISHED')
    return { ok: false, reason: 'Article is published — AI repair is disabled.' };
  const passesUsed = pre.revisions.filter((r) => r.source === 'AI_QA_REPAIR').length;
  if (passesUsed >= MAX_AI_REPAIR_PASSES) {
    return {
      ok: false,
      reason: `AI repair pass limit reached (${MAX_AI_REPAIR_PASSES}). Manual review is required — use "Edit article".`,
    };
  }
  // Stale-request gate BEFORE any paid provider call: if the revision the
  // operator saw has already been replaced, refuse without spending tokens.
  const maxRevBefore = latestRevisionVersion(pre.revisions);
  if (opts.expectedRevisionVersion != null && opts.expectedRevisionVersion !== maxRevBefore) {
    return {
      ok: false,
      reason: `Article changed since the repair was prepared (revision v${opts.expectedRevisionVersion} ≠ current v${maxRevBefore}). Review and retry.`,
    };
  }

  // -- Fresh QA so targets reflect CURRENT content (also refreshes the stored report). --
  const qaNow = await runArticleQa(articleId);
  const snap = await loadSnapshot(db, articleId);
  if (!snap) return { ok: false, reason: 'Article not found.' };
  const failing = qaNow.checks.filter((c) => !c.passed);

  // -- Build the repair plan. --
  const certified = certifiedBiweeklyRepair(snap.blocks, snap.sources);
  const planRepair = qualitativePlanRepair({ id: snap.id, content: snap.content });
  const runPlanQualitative =
    failing.some((c) => c.id === 'content-plan') && Boolean(planRepair?.complete);
  const aiTargets: AiTarget[] = [];
  let runLinkStrip = false;
  let runRelevel = false;
  let runRecompute = false;
  for (const check of failing) {
    const cls = classifyQaCheck(check.id);
    if (!cls.aiRepairable || (check.id === 'claims-sourced' && certified)) continue;
    const { blockIndexes, fieldKinds } = locateIssueTargets(check, snap);
    for (const idx of blockIndexes) {
      const block = snap.blocks[idx];
      if (!block) continue;
      aiTargets.push({
        issueId: check.id,
        sourceRequired: cls.sourceRequired,
        kind: 'block',
        blockIndex: idx,
        allowedOperations: allowedOpsForBlock(block),
      });
    }
    for (const field of fieldKinds) {
      aiTargets.push({
        issueId: check.id,
        sourceRequired: false,
        kind: field,
        allowedOperations: [field === 'excerpt' ? 'replace_excerpt' : 'replace_seo_description'],
      });
    }
    if (blockIndexes.length === 0 && fieldKinds.length === 0) {
      // aiRepairable classification but nothing locatable — nothing to do.
    }
  }
  for (const check of failing) {
    if (check.id === 'internal-links') runLinkStrip = true;
    if (check.id === 'heading-hierarchy') runRelevel = true;
    if (check.id === 'calculations') runRecompute = true;
  }
  if (
    aiTargets.length === 0 &&
    !runLinkStrip &&
    !runRelevel &&
    !runRecompute &&
    !certified &&
    !runPlanQualitative
  ) {
    return {
      ok: false,
      reason:
        'No AI-repairable or deterministically repairable issues found. Manual review is required.',
    };
  }

  // -- AI phase (outside any transaction; bounded call count). --
  const skipped: { issueId: string; error: string }[] = [];
  const acceptedPatches: { target: AiTarget; patch: QaRepairPatch }[] = [];
  let provider = 'deterministic';
  let model = 'safe-repair';
  let promptVersion = 'safe-repair@1';
  let inputTokens = 0;
  let outputTokens = 0;
  let estimatedCostUsd: number | null = aiTargets.length ? null : 0;

  if (aiTargets.length > 0) {
    let routed;
    try {
      routed = await createRoutedProvider('QA_REPAIR');
    } catch (error) {
      return {
        ok: false,
        reason: error instanceof Error ? error.message : 'AI provider unavailable.',
      };
    }
    const calculatedClaims = snap.sources
      .filter((s) => s.claimType === 'CALCULATED_FACT' && s.status === 'VERIFIED')
      .map((s) => s.claim);
    const protectedNumbers = extractProtectedNumbers(snap.blocks, calculatedClaims);
    const queued = aiTargets
      .filter((t) =>
        t.issueId === 'claims-sourced'
          ? true
          : failing.some((c) => c.id === t.issueId && c.severity === 'critical'),
      )
      .concat(
        aiTargets.filter(
          (t) =>
            t.issueId !== 'claims-sourced' &&
            failing.some((c) => c.id === t.issueId && c.severity !== 'critical'),
        ),
      )
      .slice(0, MAX_AI_CALLS_PER_PASS);
    const overflow = aiTargets.length - queued.length;
    if (overflow > 0)
      skipped.push({
        issueId: '(bounds)',
        error: `${overflow} target(s) deferred: max ${MAX_AI_CALLS_PER_PASS} AI calls per pass`,
      });

    for (const target of queued) {
      const targetJson =
        target.kind === 'block'
          ? JSON.stringify(snap.blocks[target.blockIndex!])
          : target.kind === 'excerpt'
            ? snap.excerpt
            : snap.seoDescription;
      const req = buildQaRepairPrompt(defaultProjectConfig, {
        articleTitle: snap.title,
        issueId: target.issueId,
        issueMessage: failing.find((c) => c.id === target.issueId)?.message ?? target.issueId,
        sourceRequired: target.sourceRequired,
        targetKind: target.kind,
        targetBlockIndex: target.blockIndex,
        targetJson,
        previousHeading:
          target.kind === 'block' ? previousHeading(snap.blocks, target.blockIndex!) : undefined,
        protectedNumbers,
        allowedOperations: target.allowedOperations,
      });
      promptVersion = req.promptVersion;
      try {
        const result = await routed.generateStructured<unknown>(req);
        // Coerce benign provider block-shape defaults (e.g. a replacement list
        // without `ordered`) with the SAME production normalizer the article
        // pipeline uses — the strict patch schema still applies afterwards.
        const candidate = result.data as Record<string, unknown> | null;
        if (candidate && typeof candidate === 'object' && candidate['replacement'] != null) {
          const normalized = (normalizeGeneratedBlocks([candidate['replacement']]) as unknown[])[0];
          if (normalized != null) candidate['replacement'] = normalized;
        }
        const validation = validateQaRepairPatch(candidate, {
          blocks: snap.blocks,
          protectedNumbers,
        });
        if (!validation.ok) {
          skipped.push({ issueId: target.issueId, error: validation.error });
          continue;
        }
        // The patch must edit exactly the block this target was planned for.
        if (
          target.kind === 'block' &&
          'targetBlockIndex' in validation.patch &&
          validation.patch.targetBlockIndex !== target.blockIndex
        ) {
          skipped.push({
            issueId: target.issueId,
            error: `patch targets block ${validation.patch.targetBlockIndex}, planned block ${target.blockIndex}`,
          });
          continue;
        }
        if (target.kind !== 'block' && 'targetBlockIndex' in validation.patch) {
          skipped.push({
            issueId: target.issueId,
            error: 'block patch returned for a field target',
          });
          continue;
        }
        if (!target.allowedOperations.includes(validation.patch.operation)) {
          skipped.push({
            issueId: target.issueId,
            error: `operation ${validation.patch.operation} not allowed for this target`,
          });
          continue;
        }
        acceptedPatches.push({ target, patch: validation.patch });
        provider = result.meta.provider;
        model = result.meta.model;
        inputTokens += result.meta.inputTokens ?? 0;
        outputTokens += result.meta.outputTokens ?? 0;
        if (result.meta.estimatedCostUsd != null) {
          estimatedCostUsd = (estimatedCostUsd ?? 0) + result.meta.estimatedCostUsd;
        }
      } catch (error) {
        // Provider/network failure or invalid JSON: record and skip. No blind retries.
        skipped.push({
          issueId: target.issueId,
          error: error instanceof Error ? error.message : 'provider call failed',
        });
      }
    }
  }

  if (
    acceptedPatches.length === 0 &&
    !runLinkStrip &&
    !runRelevel &&
    !runRecompute &&
    !certified &&
    !runPlanQualitative
  ) {
    return {
      ok: false,
      reason:
        `AI repair produced no valid patches. ${skipped.map((s) => `${s.issueId}: ${s.error}`).join(' | ')}`.trim(),
    };
  }

  // -- Write phase: one transaction, stale-checked. --
  const oldPlain = blocksToPlainText(snap.blocks);

  const result = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Article" WHERE id = ${articleId} FOR UPDATE`;
      const revisions = await tx.articleRevision.findMany({
        where: { articleId },
        select: { version: true, source: true },
      });
      const currentVersion = latestRevisionVersion(revisions);
      if (currentVersion !== maxRevBefore) {
        return {
          ok: false as const,
          reason: `Article was edited while the repair ran (v${maxRevBefore} → v${currentVersion}). No changes applied.`,
        };
      }

      // Stale-block check: every patched target must be byte-identical to what the AI saw.
      const freshSnap = await loadSnapshot(tx, articleId);
      if (!freshSnap) return { ok: false as const, reason: 'Article not found.' };
      if (freshSnap.status === 'PUBLISHED')
        return { ok: false as const, reason: 'Article is published — AI repair is disabled.' };
      const changes: QaRepairChange[] = [];
      let blocks = JSON.parse(JSON.stringify(freshSnap.blocks)) as Block[];
      let excerpt = freshSnap.excerpt;
      let seoDescription = freshSnap.seoDescription;

      for (const { target, patch } of acceptedPatches) {
        if (target.kind === 'block') {
          const idx = target.blockIndex!;
          if (JSON.stringify(blocks[idx]) !== JSON.stringify(snap.blocks[idx])) {
            skipped.push({
              issueId: target.issueId,
              error: `block ${idx} changed during repair — patch skipped`,
            });
            continue;
          }
        }
        switch (patch.operation) {
          case 'replace_paragraph_text': {
            const idx = patch.targetBlockIndex;
            const before = blocks[idx];
            if (before?.type !== 'paragraph') continue;
            blocks[idx] = { type: 'paragraph', text: patch.text };
            changes.push({
              issueId: target.issueId,
              kind: 'block',
              blockIndex: idx,
              before: before.text,
              after: patch.text,
              reason: patch.reason,
            });
            break;
          }
          case 'replace_heading_text': {
            const idx = patch.targetBlockIndex;
            const before = blocks[idx];
            if (before?.type !== 'heading') continue;
            blocks[idx] = { ...before, text: patch.text };
            changes.push({
              issueId: target.issueId,
              kind: 'block',
              blockIndex: idx,
              before: before.text,
              after: patch.text,
              reason: patch.reason,
            });
            break;
          }
          case 'replace_block': {
            const idx = patch.targetBlockIndex;
            const before = blocks[idx];
            if (!before) continue;
            blocks[idx] = patch.replacement;
            changes.push({
              issueId: target.issueId,
              kind: 'block',
              blockIndex: idx,
              before: JSON.stringify(before),
              after: JSON.stringify(patch.replacement),
              reason: patch.reason,
            });
            break;
          }
          case 'replace_excerpt':
            changes.push({
              issueId: target.issueId,
              kind: 'excerpt',
              blockIndex: null,
              before: excerpt,
              after: patch.excerpt,
              reason: patch.reason,
            });
            excerpt = patch.excerpt;
            break;
          case 'replace_seo_description':
            changes.push({
              issueId: target.issueId,
              kind: 'seo_description',
              blockIndex: null,
              before: seoDescription,
              after: patch.seoDescription,
              reason: patch.reason,
            });
            seoDescription = patch.seoDescription;
            break;
        }
      }

      // Re-prove from the locked current revision, before any ledger mutation.
      const certifiedNow = certified ? certifiedBiweeklyRepair(blocks, freshSnap.sources) : null;
      if (certifiedNow) {
        blocks = certifiedNow.blocks;
        for (const change of certifiedNow.changes)
          changes.push({
            issueId: 'claims-sourced',
            kind: 'block',
            ...change,
            reason:
              'Unsupported qualifier removed; arithmetic independently checked against the 52-week plan.',
          });
      }
      if (runPlanQualitative) {
        // Recomputed from the locked, post-patch blocks: no staleness window.
        // Only a COMPLETE rewrite (sealed plan re-validates clean) is applied;
        // asserted amounts keep their blocker and the repair is skipped.
        const pr = qualitativePlanRepair({
          id: articleId,
          content: { ...(freshSnap.content as Record<string, unknown>), blocks },
        });
        if (pr?.complete) {
          for (const change of pr.changes)
            changes.push({
              issueId: 'content-plan',
              kind: 'block',
              blockIndex: change.blockIndex,
              before: change.before,
              after: change.after,
              reason: `deterministic: illustrative ${change.token} → qualitative equivalent ("a set amount"), proposition preserved`,
            });
          blocks = pr.blocks;
        } else {
          skipped.push({
            issueId: 'content-plan',
            error: 'illustrative rewrite would not clear the plan blocker — no change applied',
          });
        }
      }
      if (runLinkStrip) {
        // Mirror the QA check's existence rule: /article/<slug> links are
        // valid only against published articles.
        const published = await tx.article.findMany({
          where: { projectId: freshSnap.projectId, status: 'PUBLISHED', id: { not: articleId } },
          select: { slug: true },
        });
        const r = stripInvalidLinksFromBlocks(blocks, new Set(published.map((a) => a.slug)));
        if (r.changed)
          changes.push({
            issueId: 'internal-links',
            kind: 'block',
            blockIndex: null,
            before: '(blocks with invalid internal links)',
            after: '(invalid link markup removed, anchor text preserved)',
            reason: 'deterministic: removed links to non-existent articles',
          });
        blocks = r.blocks;
      }
      if (runRelevel) {
        const r = relevelHeadings(blocks);
        if (r.changed)
          changes.push({
            issueId: 'heading-hierarchy',
            kind: 'block',
            blockIndex: null,
            before: '(heading levels with skipped hierarchy)',
            after: '(levels re-leveled)',
            reason: 'deterministic: fixed heading hierarchy',
          });
        blocks = r.blocks;
      }
      if (runRecompute) {
        const r = recomputeExampleChecks(blocks);
        if (r.changed)
          changes.push({
            issueId: 'calculations',
            kind: 'block',
            blockIndex: null,
            before: '(example expectations not matching computed math)',
            after: '(expectations recomputed from inputs)',
            reason: 'deterministic: recomputed check expectations from inputs',
          });
        blocks = r.blocks;
      }

      if (changes.length === 0) {
        return {
          ok: false as const,
          reason:
            `No valid repairs applied. ${skipped.map((s) => `${s.issueId}: ${s.error}`).join(' | ')}`.trim(),
        };
      }

      // Canonical block validation of the FINAL state, then the protected-values net check.
      const finalParse = blockSchema.array().safeParse(blocks);
      if (!finalParse.success) {
        return {
          ok: false as const,
          reason: `Combined repair would produce invalid content (${finalParse.error.issues[0]?.path.join('.') ?? 'schema'}). Original revision preserved.`,
        };
      }
      const newPlain = blocksToPlainText(blocks);
      const calculatedClaims = freshSnap.sources
        .filter((s) => s.claimType === 'CALCULATED_FACT' && s.status === 'VERIFIED')
        .map((s) => s.claim);
      const protectedNumbers = extractProtectedNumbers(snap.blocks, calculatedClaims);
      // A plan-authorized qualitative rewrite may legitimately remove a token
      // ("$50") that merely COINCIDES with a derived protected value (e.g. a
      // biweekly split of another goal). The sealed plan convicted that exact
      // token as UNBOUND — not owned by any verified calculation — so its
      // disappearance is authorized only when fully explained by the audited
      // rewrite; any other disappearance still vetoes the repair.
      const authorizedTexts = changes
        .filter((c) => c.issueId === 'content-plan')
        .map((c) => c.before);
      const oldPlainAuthorized = authorizedTexts.reduce(
        (plain, text) => plain.split(text).join(' '),
        oldPlain,
      );
      for (const n of protectedNumbers) {
        if (numberPresentInText(n, oldPlain) && !numberPresentInText(n, newPlain)) {
          if (!numberPresentInText(n, oldPlainAuthorized)) continue;
          return {
            ok: false as const,
            reason: `Repair would remove protected financial value ${n}. Patch rejected; original revision preserved.`,
          };
        }
      }

      let preservedContent;
      try {
        preservedContent = preserveArticlePlan(articleId, freshSnap.content, blocks);
      } catch (error) {
        return {
          ok: false as const,
          reason: `Repair would change verified plan information: ${String(error)}`,
        };
      }
      const newVersion = currentVersion + 1;
      await tx.articleRevision.create({
        data: {
          articleId,
          version: newVersion,
          content: JSON.parse(JSON.stringify(preservedContent)),
          note: `AI QA repair pass ${passesUsed + 1} (${provider}/${model})`,
          source: 'AI_QA_REPAIR',
          meta: {
            provider,
            model,
            promptVersion,
            repairPass: passesUsed + 1,
            issueIds: [...new Set(changes.map((change) => change.issueId))],
            certifiedProof: certifiedNow ? JSON.parse(JSON.stringify(certifiedNow.proof)) : null,
            priorSources: JSON.parse(JSON.stringify(freshSnap.sources)),
            inputTokens,
            outputTokens,
            estimatedCostUsd,
            actorId: opts.actorId ?? null,
            skipped: JSON.parse(JSON.stringify(skipped)),
            changes: JSON.parse(JSON.stringify(changes)),
          },
        },
      });
      await tx.article.update({
        where: { id: articleId },
        data: {
          content: JSON.parse(JSON.stringify(preservedContent)),
          status: 'QA',
          excerpt,
          seoDescription,
          readingMinutes: readingMinutes(newPlain),
          lastQaRepair: JSON.parse(
            JSON.stringify({
              at: new Date().toISOString(),
              repairPass: passesUsed + 1,
              provider,
              model,
              promptVersion,
              inputTokens,
              outputTokens,
              estimatedCostUsd,
              changes,
              skipped,
            }),
          ),
        },
      });
      if (certifiedNow) {
        // Retire only the proven replaced assertion; never relabel it VERIFIED.
        await tx.articleSource.delete({ where: { id: certifiedNow.sourceId } });
        await tx.articleSource.create({
          data: {
            articleId,
            claimType: 'CALCULATED_FACT',
            claim: certifiedNow.claim,
            status: 'VERIFIED',
            verifiedAt: new Date(),
            title: 'Verified 52-week planning arithmetic',
          },
        });
        await tx.auditLog.create({
          data: {
            userId: opts.actorId ?? null,
            action: 'claim.deterministic_repair',
            entityType: 'ArticleSource',
            entityId: certifiedNow.sourceId,
            meta: {
              originalClaim: certifiedNow.oldClaim,
              replacement: certifiedNow.claim,
              proof: certifiedNow.proof,
            },
          },
        });
      }
      await reconcileClaimLedger(tx, articleId, blocks, opts.actorId, freshSnap.blocks);
      const qa = await runArticleQa(articleId, tx);
      await tx.auditLog.create({
        data: {
          userId: opts.actorId ?? null,
          action: 'article.ai_repair',
          entityType: 'Article',
          entityId: articleId,
          meta: { revisionVersion: newVersion, changes: changes.length, provider, model },
        },
      });
      return {
        ok: true as const,
        newRevisionVersion: newVersion,
        repairPass: passesUsed + 1,
        changes,
        skipped,
        provider,
        model,
        promptVersion,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        qa: {
          score: qa.score,
          criticalFailures: qa.criticalFailures,
          warnings: qa.warnings,
          passed: qa.passed,
        },
      };
    },
    { timeout: 30_000 },
  );
  return result;
}

// ---------------------------------------------------------------------------
// Claim ledger reconciliation (Phase 8)
// ---------------------------------------------------------------------------

/**
 * Generic reconciliation: an unverified/rejected claim whose text is no
 * longer present in the article content is stale and must stop blocking QA.
 * VERIFIED claims always keep their source association. Nothing is ever
 * marked verified by reconciliation.
 */
export async function reconcileClaimLedger(
  tx: Tx,
  articleId: string,
  blocks: Block[],
  actorId?: string,
  priorBlocks?: Block[],
): Promise<{ removed: string[] }> {
  const sources = await tx.articleSource.findMany({ where: { articleId } });
  const removed: string[] = [];
  for (const s of sources) {
    if (s.status === 'VERIFIED') continue;
    // Unlocatable assertions stay blocked; an unrelated edit cannot erase their ledger entry.
    if (!priorBlocks || !claimStillPresent(s.claim, priorBlocks)) continue;
    if (claimStillPresent(s.claim, blocks)) continue;
    await tx.articleSource.delete({ where: { id: s.id } });
    await tx.auditLog.create({
      data: {
        userId: actorId ?? null,
        action: 'claim.reconciled',
        entityType: 'ArticleSource',
        entityId: s.id,
        meta: {
          articleId,
          claim: s.claim.slice(0, 300),
          reason: 'claim text no longer present in article content',
        },
      },
    });
    removed.push(s.claim);
  }
  return { removed };
}

// ---------------------------------------------------------------------------
// Manual editor save (Phase 11)
// ---------------------------------------------------------------------------

const manualEditSchema = z.object({
  expectedRevisionVersion: z.number().int().min(0),
  title: z.string().trim().min(8).max(200),
  excerpt: z.string().trim().min(50).max(300),
  seoTitle: z.string().trim().max(120),
  seoDescription: z.string().trim().min(50).max(320),
});

export interface ManualEditInput {
  expectedRevisionVersion: number;
  title: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  blocks: unknown[];
  actorId?: string;
}

export type ManualEditOutcome =
  { ok: true; newRevisionVersion: number } | { ok: false; reason: string };

export async function saveManualArticleEdit(
  articleId: string,
  input: ManualEditInput,
): Promise<ManualEditOutcome> {
  const db = getDb();
  const fields = manualEditSchema.safeParse(input);
  if (!fields.success) {
    return {
      ok: false,
      reason: `Invalid fields: ${fields.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    };
  }
  const blocksParse = blockSchema.array().min(1).safeParse(input.blocks);
  if (!blocksParse.success) {
    const issue = blocksParse.error.issues[0];
    return {
      ok: false,
      reason: `Invalid content blocks — ${issue ? `${issue.path.join('.') || '(root)'}: ${issue.message}` : 'schema error'}`,
    };
  }
  const blocks = blocksParse.data;
  const pre = await db.article.findUnique({
    where: { id: articleId },
    select: { status: true, content: true, revisions: { select: { version: true } } },
  });
  if (!pre) return { ok: false, reason: 'Article not found.' };
  if (pre.status === 'PUBLISHED')
    return { ok: false, reason: 'Article is published — edits are disabled.' };

  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Article" WHERE id = ${articleId} FOR UPDATE`;
      const current = await tx.article.findUnique({
        where: { id: articleId },
        select: { status: true, content: true },
      });
      if (!current) return { ok: false as const, reason: 'Article not found.' };
      if (current.status === 'PUBLISHED')
        return { ok: false as const, reason: 'Article is published — edits are disabled.' };
      const revisions = await tx.articleRevision.findMany({
        where: { articleId },
        select: { version: true },
      });
      const currentVersion =
        revisions.length > 0 ? Math.max(...revisions.map((r) => r.version)) : 0;
      if (input.expectedRevisionVersion !== currentVersion) {
        return {
          ok: false as const,
          reason: `This edit is stale (based on v${input.expectedRevisionVersion}; current is v${currentVersion}). Reload and reapply your changes.`,
        };
      }
      let preservedContent;
      try {
        preservedContent = preserveArticlePlan(articleId, current.content, blocks);
      } catch (error) {
        return {
          ok: false as const,
          reason: `Edit would change verified plan information: ${String(error)}`,
        };
      }
      const newVersion = currentVersion + 1;
      await tx.articleRevision.create({
        data: {
          articleId,
          version: newVersion,
          content: JSON.parse(JSON.stringify(preservedContent)),
          note: 'Manual edit',
          source: 'HUMAN_EDIT',
          meta: { actorId: input.actorId ?? null },
        },
      });
      await tx.article.update({
        where: { id: articleId },
        data: {
          title: fields.data.title,
          excerpt: fields.data.excerpt,
          seoTitle: fields.data.seoTitle,
          seoDescription: fields.data.seoDescription,
          content: JSON.parse(JSON.stringify(preservedContent)),
          readingMinutes: readingMinutes(blocksToPlainText(blocks)),
          qaReport: Prisma.JsonNull,
          qaScore: null,
          qaRevisionVersion: null,
          ...(pre.status === 'READY' || pre.status === 'QA' || pre.status === 'DRAFT'
            ? { status: 'QA' as const }
            : {}),
        },
      });
      await reconcileClaimLedger(
        tx,
        articleId,
        blocks,
        input.actorId,
        (pre.content as { blocks?: Block[] } | null)?.blocks ?? [],
      );
      await tx.auditLog.create({
        data: {
          userId: input.actorId ?? null,
          action: 'article.manual_edit',
          entityType: 'Article',
          entityId: articleId,
          meta: { revisionVersion: newVersion },
        },
      });
      return { ok: true as const, newRevisionVersion: newVersion };
    },
    { timeout: 30_000 },
  );
}
