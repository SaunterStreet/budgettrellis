import { assertArtifactSelectionForPromisedPlan } from './reader-promise-selection';
import { factSheetFor } from '../creative-state';
import { noV4Progress, type V4ProgressCallback } from './jobs';
/** Expensive candidate work outside transactions; no provider calls in render search. */
import { randomUUID } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  PlaywrightRenderer,
  validateCreativeSemanticReadiness,
  semanticSummary,
  type CreativeFactSheet,
  renderCreative,
  recipeById,
  CERTIFIED_RECIPE_IDS,
  renderConceptSpec,
  contentBudgetFor,
  OPERATOR_CERTIFIED_PALETTES,
  validateRecipeCapacity,
  evaluateCurrentBatch,
  creativeHash,
  structuralSignature,
  GRAMMAR_VERSION,
  DESIGN_VERSION,
  type CreativeSpec,
  type RenderQaReport,
} from '@budgettrellis/creative-engine';
import { buildBatchContext } from '../creative-repair';
import { newCreativePublicId } from '../attribution';
import { recommendBoardForCreative } from '../creative-guard';
import type { GeneratedCreativeResult } from '../creatives';
import { getV4Policy } from './settings';
import { directV4Article } from './orchestration';
import { assignV4Recipes } from './planning';
import {
  planV43ConceptBatch,
  renderV43ConceptCohort,
  conceptCandidateHashes,
  type ConceptCandidate,
} from './concept-planning';
import { planBatchPalettes } from '@budgettrellis/creative-engine';
import { palettePolicy } from './photo-policy';
import { goldenFallbackDirections } from './fixture-directions';
import { fingerprint } from './contracts';

/** Indexed exact lookup for actual assigned palettes and bounded fallback
 * variants. Called outside locks; never loads unrelated creative history. */
export async function findConceptRenderDuplicates(
  db: Pick<Prisma.TransactionClient, 'creative'>,
  projectId: string,
  candidates: readonly ConceptCandidate[],
) {
  const hashes = conceptCandidateHashes(candidates);
  if (!hashes.length) return [];
  return db.creative.findMany({
    where: { projectId, contentHash: { in: hashes } },
    select: { contentHash: true },
  });
}

type Candidate = ReturnType<typeof assignV4Recipes>['selected'][number];
type Render = (spec: CreativeSpec) => Promise<{ png: Buffer; qa: RenderQaReport }>;
export async function renderV4Finalists(
  candidates: Candidate[],
  render: Render,
  recipes: readonly string[] = CERTIFIED_RECIPE_IDS,
  progress: V4ProgressCallback = noV4Progress,
  alternateCandidates: readonly Candidate[] = [],
  facts?: CreativeFactSheet | null,
) {
  const accepted: (Candidate & { png: Buffer; generationMeta: { renderQa: RenderQaReport } })[] =
    [];
  const attempts: { directionId: string; recipeId: string; reasons: string[] }[] = [];
  let totalRenders = 0;
  for (const candidate of [...candidates, ...alternateCandidates.slice(0, 4)]) {
    if (accepted.length === candidates.length || totalRenders >= candidates.length + 4) break;
    if (candidate.spec.templateKey.startsWith('v4.3.')) {
      // V4.3 concept candidate: the compiled design plan IS the recipe. The
      // same semantic preflight, render QA and batch distinctness apply.
      if (facts !== undefined) {
        const semantic = validateCreativeSemanticReadiness(
          candidate.spec,
          facts,
          candidate.direction,
        );
        if (semantic.status === 'BLOCKED') {
          attempts.push({
            directionId: candidate.id,
            recipeId: 'v4.3.concept',
            reasons: semantic.issues.map((i) => `${i.code}: ${i.message}`),
          });
          continue;
        }
      }
      const preflight = evaluateCurrentBatch([...accepted, candidate]);
      if (!preflight.passed) continue;
      totalRenders++;
      try {
        const out = await render(candidate.spec);
        const withRender = { ...candidate, png: out.png, generationMeta: { renderQa: out.qa } };
        const qa = evaluateCurrentBatch([...accepted, withRender]);
        if (!out.qa.passed || !out.qa.perceptual || !qa.passed) {
          attempts.push({
            directionId: candidate.id,
            recipeId: 'v4.3.concept',
            reasons: [
              ...out.qa.issues.map((x) => x.kind),
              ...qa.violations,
              ...(!out.qa.perceptual ? ['missing fingerprint'] : []),
            ],
          });
          continue;
        }
        accepted.push(withRender);
      } catch {
        attempts.push({
          directionId: candidate.id,
          recipeId: 'v4.3.concept',
          reasons: ['RENDER_BLOCKED: concept compile or render failure'],
        });
      }
      await progress('RENDERING', accepted.length, candidates.length);
      continue;
    }
    const original = recipeById(candidate.spec.templateKey);
    if (!recipes.includes(original.id))
      throw new Error('NO_COMPATIBLE_RECIPE: candidate is not in admitted registry');
    const alternatives = [
      original,
      ...recipes
        .map(recipeById)
        .filter(
          (r) =>
            r.id !== original.id && r.archetype === original.archetype && r.hook === original.hook,
        ),
    ];
    let renders = 0;
    for (const recipe of alternatives) {
      const spec = {
        ...candidate.spec,
        templateKey: recipe.id,
        layout: recipe.id,
        data: { ...candidate.spec.data, recipeId: recipe.id },
      };
      if (facts !== undefined) {
        const semantic = validateCreativeSemanticReadiness(spec, facts, candidate.direction);
        if (semantic.status === 'BLOCKED') {
          attempts.push({
            directionId: candidate.direction.id,
            recipeId: recipe.id,
            reasons: semantic.issues.map((i) => `${i.code}: ${i.message}`),
          });
          continue;
        }
      }
      const capacity = validateRecipeCapacity(recipe, spec);
      if (capacity.length) continue;
      const member = { ...candidate, spec };
      const preflight = evaluateCurrentBatch([...accepted, member]);
      if (!preflight.passed) continue;
      if (renders++ >= 4 || totalRenders >= candidates.length + 4) break;
      totalRenders++;
      try {
        const out = await render(spec);
        const withRender = { ...member, png: out.png, generationMeta: { renderQa: out.qa } };
        const qa = evaluateCurrentBatch([...accepted, withRender]);
        if (!out.qa.passed || !out.qa.perceptual || !qa.passed) {
          attempts.push({
            directionId: candidate.id,
            recipeId: recipe.id,
            reasons: [
              ...out.qa.issues.map((x) => x.kind),
              ...qa.violations,
              ...(!out.qa.perceptual ? ['missing fingerprint'] : []),
            ],
          });
          continue;
        }
        accepted.push(withRender);
        break;
      } catch {
        attempts.push({
          directionId: candidate.id,
          recipeId: recipe.id,
          reasons: ['RENDER_BLOCKED: capacity or render failure'],
        });
      }
    }
    await progress('RENDERING', accepted.length, candidates.length);
  }
  return {
    renderAttempts: totalRenders,
    complete: accepted.length === candidates.length,
    accepted,
    attempts,
    qa: evaluateCurrentBatch(accepted),
  };
}
export async function generateV4Batch(
  articleId: string,
  count: number,
  requestId: string,
  progress: V4ProgressCallback = noV4Progress,
  expectedArticleIdentity?: string,
): Promise<GeneratedCreativeResult> {
  const db = getDb(),
    policy = await getV4Policy();
  if (!policy.grammar) throw new Error('V4_DISABLED');
  if (!requestId || requestId.length > 100)
    throw new Error('Stable worker request identity required');
  const existing = await db.creative.findMany({
    where: { articleId, generationMeta: { path: ['v4RequestId'], equals: requestId } },
  });
  if (existing.length)
    return {
      created: existing,
      duplicatesSkipped: 0,
      similarityWarnings: [],
      summary: 'Already committed for this request',
    };
  const article = await db.article.findUniqueOrThrow({ where: { id: articleId } });
  assertArtifactSelectionForPromisedPlan(article);
  if (
    expectedArticleIdentity &&
    fingerprint({ id: article.id, title: article.title, content: article.content }) !==
      expectedArticleIdentity
  )
    throw new Error('STALE_STATE: article changed after enqueue');
  await progress('PLANNING', 0, count);
  const rows = await db.creative.findMany({ where: { articleId }, orderBy: { createdAt: 'asc' } });
  const snapshot = buildBatchContext(rows, articleId);
  const directed = await directV4Article(articleId, requestId);
  const identity = fingerprint({ id: article.id, title: article.title, content: article.content });
  if (
    identity !== directed.context.articleIdentity ||
    snapshot.identity !== directed.context.batch.identity
  )
    throw new Error('STALE_STATE: Director context changed');
  // Structural-novelty pressure: usage of composition families in recent
  // HUMAN-APPROVED / published creatives counts extra against reuse, so a
  // new batch prefers unseen/underused certified structures. Palette/copy
  // differences never affect this map — STRUCT signatures only.
  const approvedUsage = new Map<string, number>();
  try {
    const approved = await db.creative.findMany({
      where: {
        projectId: article.projectId,
        status: { in: ['APPROVED', 'SUPERSEDED'] },
        updatedAt: { gte: new Date(Date.now() - 90 * 86_400_000) },
      },
      select: { generationMeta: true, pins: { select: { id: true } } },
      take: 200,
    });
    for (const row of approved) {
      const meta =
        (row.generationMeta as {
          compositionArchetype?: string;
          structuralSignature?: { compositionArchetype?: string };
        } | null) ?? {};
      const family = meta.structuralSignature?.compositionArchetype ?? meta.compositionArchetype;
      if (!family) continue;
      // Published-pin creatives weigh double — they define the feed identity.
      approvedUsage.set(family, (approvedUsage.get(family) ?? 0) + (row.pins.length > 0 ? 2 : 1));
    }
  } catch {
    /* novelty pressure is best-effort; planning never crashes on it */
  }
  const planningInput = {
    article,
    count,
    history: new Map([
      ...directed.context.history.map((h) => [h.composition, h.uses] as [string, number]),
      ...[...approvedUsage.entries()].map(
        ([k, v]) =>
          [
            k,
            (new Map(
              directed.context.history.map((h) => [h.composition, h.uses] as [string, number]),
            ).get(k) ?? 0) +
              v * 2,
          ] as [string, number],
      ),
    ]),
    directions:
      directed.source === 'AI_DIRECTOR' ? directed.directions : goldenFallbackDirections(),
  };
  const v43RejectionLog: { conceptId: string; reason: string; collisionTarget?: string }[] = [];
  // V4.3 concept path: the concept layer replaces recipe assignment. The
  // same downstream hard QA (render/math/semantic/similarity/batch) runs;
  // concept candidates carry their fingerprint for recency + analytics.
  let conceptPlan: Awaited<ReturnType<typeof planV43ConceptBatch>> | null = null;
  let plan: ReturnType<typeof assignV4Recipes>;
  if (policy.conceptDirector.enabled) {
    conceptPlan = await planV43ConceptBatch({
      articleId,
      article,
      count,
      requestId,
      projectId: article.projectId,
    });
    if (!conceptPlan.complete)
      throw new Error(conceptPlan.reasons.join('; ') || 'DIVERSITY_CAPACITY');
    plan = {
      selected: conceptPlan.selected as never,
      complete: true,
      reasons: [],
      explored: 0,
      candidateHashes: conceptPlan.candidateHashes,
      alternates: conceptPlan.alternates as never,
      qa: evaluateCurrentBatch(
        conceptPlan.selected.map((c) => ({ id: c.id, spec: c.spec, generationMeta: {} as never })),
      ),
    };
    for (const selected of plan.selected)
      (selected as { planningNote?: string }).planningNote =
        `concept/${(selected as unknown as ConceptCandidate).concept.territory}/${
          (selected as unknown as ConceptCandidate).concept.composition
        } (${(selected as unknown as ConceptCandidate).source})`;
  } else {
    plan = assignV4Recipes(planningInput);
  }
  // Record why each recipe was selected (novel / recently-used / fallback)
  // for operator-visible planning transparency.
  const usesOf = (family: string) => planningInput.history.get(family) ?? 0;
  for (const selected of plan.selected) {
    (selected as { planningNote?: string }).planningNote =
      usesOf(selected.spec.family) === 0
        ? 'structural-novel: family unused in recent approved/published history'
        : usesOf(selected.spec.family) <= 2
          ? 'structural-light-reuse'
          : 'structural-recently-used: diversity pressure applied';
  }
  // Exact content identity is project-unique, including history. Query only this
  // bounded candidate pool before any render/storage, rather than scanning history.
  const existingContent = await db.creative.findMany({
    where: { projectId: article.projectId, contentHash: { in: plan.candidateHashes } },
    select: { contentHash: true },
  });
  if (existingContent.length) {
    const forbiddenHashes = new Set(existingContent.map((c) => c.contentHash));
    if (conceptPlan) {
      const survivors = conceptPlan.selected.filter(
        (c) => !forbiddenHashes.has(creativeHash(c.spec)),
      );
      const refill = conceptPlan.alternates.filter(
        (c) => !forbiddenHashes.has(creativeHash(c.spec)) && !survivors.some((s) => s.id === c.id),
      );
      const refreshed = [...survivors, ...refill].slice(0, count);
      if (refreshed.length < count)
        throw new Error(
          `DIVERSITY_CAPACITY: exact-content exclusion leaves ${refreshed.length}/${count} concept candidates`,
        );
      plan = { ...plan, selected: refreshed as never };
    } else {
      plan = assignV4Recipes({
        ...planningInput,
        forbiddenContentHashes: forbiddenHashes,
      });
    }
  }
  if (!plan.complete) throw new Error(plan.reasons.join('; '));
  // Curated palette assignment (Section 4): deterministic per batch identity.
  // Disabled policy (default) assigns the legacy 'sage' to every finalist —
  // byte-identical to the pre-palette-system renders.
  const palPolicy = await palettePolicy();
  const paletteAssignment = planBatchPalettes({
    batchIdentity: directed.context.batch.identity,
    count: plan.selected.length,
    pool: conceptPlan
      ? [
          ...new Set([
            ...(palPolicy.enabled ? palPolicy.certifiedPool : []),
            ...OPERATOR_CERTIFIED_PALETTES,
          ]),
        ]
      : palPolicy.enabled
        ? palPolicy.certifiedPool
        : [],
    history: directed.context.history
      .map((h) => h.composition)
      .filter((c) => c.startsWith('palette:'))
      .map((c) => c.slice(8)),
  });
  plan.selected.forEach((candidate, i) => {
    candidate.spec = { ...candidate.spec, palette: paletteAssignment[i] ?? 'sage' };
  });
  if (conceptPlan) {
    // Palette participates in content identity. Refresh the bounded lookup
    // after assignment, including variants used by the legacy retry path.
    const actualDuplicates = await findConceptRenderDuplicates(db, article.projectId, [
      ...conceptPlan.pool,
      ...(plan.selected as unknown as ConceptCandidate[]),
    ]);
    existingContent.push(...actualDuplicates);
  }
  await progress('RENDERING', 0, count);
  const renderer = new PlaywrightRenderer();
  let rendered: Awaited<ReturnType<typeof renderV4Finalists>>;
  let conceptCohort: Awaited<ReturnType<typeof renderV43ConceptCohort>> | null = null;
  try {
    if (conceptPlan) {
      // V4.3 concept path: the bounded render search carries per-batch
      // rejection memory and replans from the FULL plannable pool,
      // maximizing distance from accepted members, rejected neighborhoods
      // and recent history. Same hard QA (render probe, batch
      // distinctness, semantic preflight) on every attempt.
      const cohort = await (async () => {
        conceptCohort = await renderV43ConceptCohort(
          conceptPlan.pool,
          plan.selected as never,
          count,
          async (spec) => {
            // The design renderer emits deterministic style counters with the
            // HTML; the critic consumes them (borders/labels/rows/fidelity).
            const concept = renderConceptSpec(spec);
            const out = await renderer.renderWithQA(concept.html, { failOnQa: false });
            return { png: out.png, qa: out.qa, quality: concept.quality };
          },
          {
            forbiddenContentHashes: existingContent
              ? new Set(existingContent.map((c) => c.contentHash))
              : undefined,
            facts: factSheetFor(article),
          },
        );
        return conceptCohort;
      })();
      for (const rejection of cohort.rejections)
        v43RejectionLog.push({
          conceptId: rejection.conceptId,
          reason: rejection.reason,
          collisionTarget: rejection.collisionTarget,
        });
      rendered = {
        renderAttempts: cohort.attempts.length,
        complete: cohort.complete,
        accepted: cohort.accepted as never,
        attempts: cohort.rejections.map((r) => ({
          directionId: r.conceptId,
          recipeId: 'v4.3.concept',
          reasons: [r.reason],
        })),
        qa: evaluateCurrentBatch(cohort.accepted as never),
      };
      if (!cohort.complete) throw new Error(`BATCH_INCOMPLETE: ${cohort.capacityReason}`);
    } else {
      rendered = await renderV4Finalists(
        plan.selected,
        (s) => renderer.renderWithQA(renderCreative(s), { failOnQa: false }),
        CERTIFIED_RECIPE_IDS,
        progress,
        plan.alternates,
        factSheetFor(article),
      );
    }
  } finally {
    await renderer.close();
  }
  if (!rendered.complete || !rendered.qa.passed)
    throw new Error(
      `BATCH_INCOMPLETE: ${rendered.accepted.length}/${count} passed render/distinctness after bounded search`,
    );
  const storage = getStorage();
  const prepared: ((typeof rendered.accepted)[number] & {
    id: string;
    hash: string;
    file: Awaited<ReturnType<typeof storage.put>>;
    url: string;
  })[] = [];
  for (const c of rendered.accepted) {
    const id = randomUUID(),
      hash = creativeHash(c.spec),
      key = `creatives/${id}/${hash}.png`;
    const file = await storage.put(key, c.png, 'image/png');
    prepared.push({ ...c, id, hash, file, url: storage.publicUrl(key) });
  }
  // No I/O or provider calls below: only fresh state checks and writes using tx.
  const result = await db
    .$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${articleId}`}))`;
      await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${articleId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId"=${articleId} ORDER BY id FOR UPDATE`;
      const freshArticle = await tx.article.findUniqueOrThrow({ where: { id: articleId } });
      const freshRows = await tx.creative.findMany({
        where: { articleId },
        orderBy: { createdAt: 'asc' },
      });
      const previous = freshRows.filter(
        (c) => (c.generationMeta as { v4RequestId?: string })?.v4RequestId === requestId,
      );
      if (previous.length) return { created: previous, stale: false };
      if (
        fingerprint({
          id: freshArticle.id,
          title: freshArticle.title,
          content: freshArticle.content,
        }) !== identity ||
        buildBatchContext(freshRows, articleId).identity !== snapshot.identity
      )
        return { created: [], stale: true };
      if (
        prepared.some(
          (c) =>
            validateCreativeSemanticReadiness(c.spec, factSheetFor(freshArticle), c.direction)
              .status !== 'PASS',
        )
      )
        throw new Error('SEMANTIC_FIDELITY_BLOCKED: fresh commit');
      const batchQa = evaluateCurrentBatch(prepared);
      if (!batchQa.passed || prepared.length !== count)
        throw new Error('BATCH_INCOMPLETE: commit QA failed');
      const batchId = randomUUID(),
        batchSeq = snapshot.batchSeq + 1,
        created = [];
      for (const c of prepared) {
        const asset = await tx.mediaAsset.create({
          data: {
            projectId: article.projectId,
            kind: 'IMAGE',
            provider: 'local',
            model: 'html-renderer',
            storageKey: c.file.key,
            url: c.url,
            bytes: c.file.bytes,
            width: 1000,
            height: 1500,
            mimeType: 'image/png',
            altText: `${c.spec.headline}. ${c.spec.subtitle}`.slice(0, 240),
          },
        });
        const board = await recommendBoardForCreative(
          {
            projectId: article.projectId,
            articleId,
            headline: c.spec.headline,
            subtitle: c.spec.subtitle,
            hookType: c.spec.hookType,
          },
          tx,
        );
        const nearest = batchQa.pairs
          .filter((p) => p.a === c.id || p.b === c.id)
          .sort(
            (a, b) =>
              Math.max(b.semantic, b.structural, b.perceptual ?? 0) -
              Math.max(a.semantic, a.structural, a.perceptual ?? 0),
          )[0];
        const similarity = {
          state: nearest && nearest.semantic >= 0.62 ? 'SIMILAR_WARNING' : 'UNIQUE',
          score: nearest
            ? Math.max(nearest.semantic, nearest.structural, nearest.perceptual ?? 0)
            : 0,
          layers: nearest ?? null,
          reason: 'Current rendered batch passed authoritative QA',
          checkedAt: new Date().toISOString(),
        };
        const semantic = validateCreativeSemanticReadiness(
          c.spec,
          factSheetFor(freshArticle),
          c.direction,
        );
        const generationMeta = {
          semantic: {
            ...semanticSummary(semantic),
            identity: semantic.identity,
            status: semantic.status,
          },
          board,
          similarity,
          creativeRootId: c.id,
          source: directed.source,
          directorFallbackReason:
            directed.source === 'DETERMINISTIC_FALLBACK' ? directed.reason : null,
          planningNote: (c as { planningNote?: string }).planningNote ?? null,
          direction: c.direction,
          articleIdentity: identity,
          directorRequestId: directed.source === 'AI_DIRECTOR' ? directed.requestId : null,
          grammarVersion: GRAMMAR_VERSION,
          designVersion: DESIGN_VERSION,
          recipeId: c.spec.templateKey,
          palette: c.spec.palette,
          paletteId: c.spec.palette,
          batchId,
          batchSeq,
          v4RequestId: requestId,
          batchRequestedCount: count,
          batchCompletedCount: prepared.length,
          structuralSignature: structuralSignature(c.spec),
          mathGuard: { status: 'PASS', issues: [] },
          qaSpecHash: c.hash,
          renderQa: { ...c.generationMeta.renderQa, specHash: c.hash, mediaAssetId: asset.id },
          batch: { passed: true, violations: [] },
          v4Attempts: rendered.attempts,
          visualCritic: { state: policy.critic ? 'PENDING' : 'AI_VISUAL_QA_UNAVAILABLE' },
          repairCount: 0,
          ...((c as unknown as { concept?: ConceptCandidate }).concept
            ? {
                concept: {
                  conceptId: (c as unknown as ConceptCandidate).concept.conceptId,
                  source: (c as unknown as ConceptCandidate).source,
                  version: 'concept-plan@1',
                  compilerReason: (c as unknown as ConceptCandidate).compilerReason ?? null,
                  compilerRejection: (c as unknown as ConceptCandidate).compilerRejection ?? null,
                  fingerprint: (c as unknown as ConceptCandidate).fingerprint,
                },
              }
            : {}),
          ...(conceptPlan
            ? {
                conceptDiversity: {
                  passed: conceptCohort!.diversity.passed,
                  metrics: conceptCohort!.diversity.metrics,
                  directorSource: conceptPlan.directorSource,
                },
              }
            : {}),
          ...(v43RejectionLog.length ? { conceptRejections: v43RejectionLog.slice(0, 24) } : {}),
          ...((c as unknown as { concept?: ConceptCandidate }).concept
            ? {
                communication: {
                  mode:
                    (c as unknown as ConceptCandidate).concept.communicationMode ??
                    'PARTIAL_REVEAL',
                  primaryHookType:
                    (c as unknown as ConceptCandidate).concept.primaryHookKind ?? 'STATEMENT',
                  ctaType: (c as unknown as ConceptCandidate).concept.ctaType ?? null,
                  contentBudget: contentBudgetFor(
                    (c as unknown as ConceptCandidate).concept.communicationMode ??
                      'PARTIAL_REVEAL',
                  ),
                },
                visualQuality:
                  (
                    conceptCohort?.visualQuality.get((c as unknown as ConceptCandidate).id) as
                      { dimensions?: Record<string, number> } | undefined
                  )?.dimensions ?? null,
              }
            : {}),
        };
        const row = await tx.creative.create({
          data: {
            id: c.id,
            publicId: newCreativePublicId(),
            projectId: article.projectId,
            articleId,
            status: 'RENDERED',
            family: c.spec.family,
            hookType: c.spec.hookType,
            templateKey: c.spec.templateKey,
            layout: c.spec.layout,
            headline: c.spec.headline,
            subtitle: c.spec.subtitle,
            cta: c.spec.cta,
            data: JSON.parse(JSON.stringify(c.spec.data)),
            contentHash: c.hash,
            mediaAssetId: asset.id,
            width: 1000,
            height: 1500,
            generationMeta: JSON.parse(JSON.stringify(generationMeta)) as Prisma.InputJsonValue,
          },
        });
        if (policy.critic)
          await tx.generationJob.create({
            data: {
              type: 'GENERATE_CREATIVE',
              payload: { operation: 'V4_CRITIC', creativeId: row.id },
              maxAttempts: 1,
            },
          });
        created.push(row);
      }
      return { created, stale: false };
    })
    .catch(async (error: unknown) => {
      // PostgreSQL has definitely rolled this transaction back on a uniqueness
      // race. Only our candidate files can be removed; ambiguous commit errors
      // retain artifacts for recovery.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        for (const c of prepared) await storage.delete(c.file.key);
        throw new Error(
          'BATCH_INCOMPLETE: another request already created this exact creative content. Preview a different direction.',
        );
      }
      throw error;
    });
  if (result.stale) {
    for (const c of prepared) await storage.delete(c.file.key);
    throw new Error('STALE_STATE: batch or article changed before commit');
  }
  for (const c of prepared)
    if (!result.created.some((r) => r.id === c.id)) await storage.delete(c.file.key);
  await progress(policy.critic ? 'CRITIQUING' : 'READY_FOR_REVIEW', count, count);
  // Ambiguous database errors retain owned artifacts, never delete possibly committed media.
  return {
    created: result.created,
    duplicatesSkipped: 0,
    similarityWarnings: [],
    summary: `V4: ${count} rendered finalists. Human review required.`,
  };
}
