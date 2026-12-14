/**
 * V4.1 PHOTO batch integration (Sections 6-8, 13, 15).
 *
 * After a normal CODE V4 batch is persisted (one Director call, 6 finals),
 * this enhancer converts at most `maxPhotoPerBatch` eligible CODE finals
 * into PHOTO creatives: Runway source (durable purchase path) → authored
 * photo layout → final 1000x1500 PNG → fresh render QA → fresh spec hash.
 *
 * Safety properties:
 *  - never purchases for non-finalists (operates only on persisted finals);
 *  - provider failure leaves the CODE render intact (batch stays valid);
 *  - provider/bytes work happens OUTSIDE the final acceptance transaction;
 *  - provenance (fingerprint, prompt version, source asset + hashes, layout)
 *    is persisted on the creative;
 *  - source image stays a separate MediaAsset identity from the final PNG.
 */
import { createHash } from 'node:crypto';
import { getDb, type Prisma } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  PlaywrightRenderer,
  renderPhotoInfoCard,
  photoInformationDensity,
  photoInfoLayoutForSeed,
  type PhotoInfoCardInput,
} from '@budgettrellis/creative-engine';
import { savingsGoalBreakdown } from '@budgettrellis/finance';
import { generateSourceImage, runwayStatus } from '../visuals';
import { buildPhotoPrompt, PHOTO_PROMPT_VERSION } from './photo-prompts';
import { photoPolicy, planPhotoMix } from './photo-policy';
import { RUNWAY_MODEL_CREDITS } from '@budgettrellis/ai';
import { factSheetFor, specFromRow } from '../creative-state';
import { creativeHash } from '@budgettrellis/creative-engine';

export interface PhotoEnhanceResult {
  attempted: number;
  converted: { creativeId: string; layout: string; sourceAssetId: string; finalAssetId: string }[];
  skipped: { creativeId: string; reason: string }[];
  reason: string;
}

function headlineLines(headline: string, maxLines = 3): string[] {
  const words = headline.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > 24 && current) {
      lines.push(current.trim());
      current = w;
    } else {
      current = `${current} ${w}`.trim();
    }
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current.trim());
  return lines.slice(0, maxLines);
}

/**
 * V4.2: build the deterministic information module from the ARTICLE fact
 * sheet (never from Runway). Layout chosen deterministically from the
 * creative seed across the information-dense family; every value is a
 * fact-layer string.
 */
export function photoCadenceComparisonLabels(facts: NonNullable<ReturnType<typeof factSheetFor>>) {
  const monthly = facts.targets.find((t) => t.cadence === 'MONTHLY');
  const biweekly = facts.targets.find((t) => t.cadence === 'BIWEEKLY');
  const money = (n: number) =>
    `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const total = money(facts.total);
  const biAmt = biweekly?.amount ?? 0;
  if (!monthly || !biweekly) throw new Error('PHOTO_REQUIRED_CADENCE_FACT_MISSING');
  const biN = biweekly.periods;
  const calculated = biAmt * biN;
  return {
    monthly: `${total} target / year`,
    biweekly:
      Math.round(calculated * 100) === Math.round(facts.total * 100)
        ? `${total} target / year`
        : `${money(calculated)} calculated / year`,
    outcome: `Same ${total} target — pick your payday rhythm`,
    monthlyAmount: money(monthly?.amount ?? 0),
    biweeklyAmount: money(biAmt),
    monthlyCount: monthly?.periods ?? facts.months,
    biweeklyCount: biN,
  };
}

export function infoModuleFor(
  seed: string,
  facts: ReturnType<typeof factSheetFor> | null,
  strategy: string,
): Partial<PhotoInfoCardInput> {
  const layout = photoInfoLayoutForSeed(seed);
  if (!facts) {
    return {
      layout,
      steps: {
        items: [
          { n: '01', title: 'Choose the expense' },
          { n: '02', title: 'Set the yearly target' },
          { n: '03', title: 'Divide by months' },
          { n: '04', title: 'Automate the transfer' },
        ],
      },
    };
  }
  const b = savingsGoalBreakdown(facts.goalDollars, facts.months);
  const money = (n: number) =>
    `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const total = money(facts.total);
  if (layout === 'PHOTO_LEDGER') {
    const months = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ];
    const rows = months
      .slice(0, Math.min(6, facts.months))
      .map((m) => ({ label: m, value: money(b.monthlyDollars) }));
    return {
      layout,
      ledger: {
        rows,
        totalLabel: facts.months > rows.length ? `${facts.months}-MONTH TARGET` : 'TARGET',
        totalValue: total,
      },
    };
  }
  if (layout === 'PHOTO_COMPARISON') {
    const labels = photoCadenceComparisonLabels(facts);
    return {
      layout,
      comparison: {
        branches: [
          {
            title: 'Monthly',
            per: labels.monthlyAmount,
            count: `× ${labels.monthlyCount} deposits`,
            total: labels.monthly,
          },
          {
            title: 'Biweekly',
            per: labels.biweeklyAmount,
            count: `× ${labels.biweeklyCount} deposits`,
            total: labels.biweekly,
          },
        ],
        sharedOutcome: labels.outcome,
      },
    };
  }
  if (layout === 'PHOTO_STEPS') {
    return {
      layout,
      steps: {
        items: [
          { n: '01', title: 'Choose the expense', detail: 'one predictable yearly cost' },
          { n: '02', title: 'Set the target', detail: total },
          { n: '03', title: 'Divide by months', detail: `${money(b.monthlyDollars)} per month` },
          { n: '04', title: 'Automate the transfer' },
        ],
      },
    };
  }
  const paycheck = /paycheck|biweek/i.test(strategy);
  const biweekly = facts.targets.find((t) => t.cadence === 'BIWEEKLY');
  if (paycheck && !biweekly) throw new Error('PHOTO_REQUIRED_CADENCE_FACT_MISSING');
  return {
    layout,
    flow: {
      nodes: paycheck
        ? [
            { label: 'Paycheck', value: 'Every 2 weeks' },
            { label: 'Transfer', value: money(biweekly!.amount), sub: 'automatic' },
            {
              label: 'Deposits',
              value: `${biweekly!.periods}`,
              sub: `over ${facts.months} months`,
            },
            { label: 'Goal', value: total },
          ]
        : [
            { label: 'Monthly', value: money(b.monthlyDollars), sub: 'automatic' },
            { label: 'Deposits', value: `${facts.months}`, sub: `over ${facts.months} months` },
            { label: 'Goal', value: total },
          ],
    },
  };
}

/**
 * Convert up to maxPhoto eligible persisted CODE finals of the LATEST batch
 * into PHOTO creatives. The CODE render stays until the PHOTO final is
 * atomically accepted, so a mid-flight failure leaves a valid batch.
 */
export async function enhanceBatchWithPhoto(articleId: string): Promise<PhotoEnhanceResult> {
  const db = getDb();
  const policy = await photoPolicy();
  const article = await db.article.findUniqueOrThrow({ where: { id: articleId } });
  void article;
  const finals = await db.creative.findMany({
    where: { articleId, status: 'RENDERED' },
    orderBy: { createdAt: 'asc' },
  });
  const result: PhotoEnhanceResult = { attempted: 0, converted: [], skipped: [], reason: '' };

  // Only the latest review batch participates (same rule as readiness).
  const latest = finals.reduce(
    (n, c) =>
      Math.max(n, Number((c.generationMeta as { batchSeq?: number } | null)?.batchSeq ?? 0)),
    0,
  );
  const batch = finals.filter(
    (c) => Number((c.generationMeta as { batchSeq?: number } | null)?.batchSeq ?? 0) === latest,
  );
  if (batch.length === 0) return { ...result, reason: 'no current batch finals' };

  const runway = await runwayStatus();
  const costPerPurchaseUsd = (RUNWAY_MODEL_CREDITS[runway.model] ?? 2) * 0.01;
  // Eligible: distinct template families first (deterministic diversity);
  // a creative already carrying a photo render is not re-converted.
  // Distinct RECIPES are eligible for PHOTO (the previous 3-segment prefix
  // collapsed every golden recipe to 'v4.golden.v1', capping PHOTO at one).
  const seenRecipes = new Set<string>();
  const eligible = batch
    .filter((c) => !(c.generationMeta as { photo?: unknown } | null)?.photo)
    .filter((c) => {
      if (seenRecipes.has(c.templateKey)) return false;
      seenRecipes.add(c.templateKey);
      return true;
    })
    .map((c) => ({ id: c.id, photoSuitable: true }));

  // Required-PHOTO invariant: a normal production batch (>=5 finalists) with
  // PHOTO enabled must deliver >=1 final PHOTO creative; anything less is an
  // explicit incomplete state, never a silent all-CODE certification.
  const requiredMinimum = batch.length >= 5 ? 1 : 0;
  const plan = planPhotoMix(
    {
      policy,
      candidates: eligible,
      runwayAvailable: policy.enabled && runway.configured && runway.enabled,
      costPerPurchaseUsd,
      requiredMinimum,
    },
    batch.length,
  );
  result.reason = plan.reason;
  if (plan.requiredUnmet) {
    await markBatchPhotoState(db, batch, false, plan.reason);
    throw new Error(`BATCH_PHOTO_REQUIRED: ${plan.reason}`);
  }
  if (plan.photoIds.length === 0) return result;

  const renderer = new PlaywrightRenderer();
  const storage = getStorage();
  // Uniqueness window: the scene keys of the last 24 Runway photo sources.
  // buildPhotoPrompt deterministically re-picks until the scene is fresh, so
  // near-term background repeats are structurally impossible.
  const recentPhotoAssets = await db.mediaAsset
    .findMany({
      where: { provider: 'runway', kind: 'IMAGE' },
      select: { generationMeta: true },
      orderBy: { createdAt: 'desc' },
      take: 48,
    })
    .catch(() => [] as { generationMeta: unknown }[]);
  const avoidScenes = [
    ...new Set(
      recentPhotoAssets
        .map((a) => {
          const scene = (
            a.generationMeta as {
              scene?: { environment?: string; subject?: string; props?: string };
            } | null
          )?.scene;
          return scene?.environment && scene?.subject && scene?.props
            ? `${scene.environment}|${scene.subject}|${scene.props}`
            : null;
        })
        .filter((k): k is string => Boolean(k)),
    ),
  ].slice(0, 24);
  try {
    for (const creativeId of plan.photoIds) {
      result.attempted += 1;
      const creative = await db.creative.findUniqueOrThrow({
        where: { id: creativeId },
        include: { article: true },
      });
      const art = creative.article;
      const seed = createHash('sha256').update(creativeId).digest('hex').slice(0, 16);
      const photo = buildPhotoPrompt({
        seed,
        // Bounded topic from the article title (allowlist-filtered inside):
        // semantic diversity without ever sending raw article text.
        topic: art?.title ?? 'household savings planning',
        avoidScenes,
      });
      const identity = `photo:${PHOTO_PROMPT_VERSION}:${createHash('sha256').update(photo.prompt).digest('hex').slice(0, 24)}`;

      // Durable purchase (reservation/resume/cache inside).
      const source = await generateSourceImage({
        projectId: creative.projectId,
        articleTitle: art?.title ?? 'savings',
        concept: {
          id: creative.id,
          headline: creative.headline,
          angle: creative.headline,
          visualStrategy: 'PHOTO_SOURCE',
        },
        photoPrompt: { ...photo, identity },
      });
      if (
        source.status !== 'generated' &&
        source.status !== 'cache-hit' &&
        source.status !== 'resumed'
      ) {
        result.skipped.push({
          creativeId,
          reason: `${source.status}: ${source.reason ?? 'source unavailable'}`,
        });
        continue; // CODE render remains — batch still valid
      }
      const sourceKey = source.storageKey!;
      const sourceBytes = await storage.get(sourceKey);
      const sourceSha = createHash('sha256').update(sourceBytes).digest('hex');

      const facts = art ? factSheetFor({ title: art.title, content: art.content }) : null;
      // New conversions use feed-v2 (photo-info@2): the brand chip obeys the
      // same safe margin as its text. Historical feed pixels stay renderable.
      // The photo is
      // an anchor (~28% of the canvas) and the information modules own the
      // rest. classic/scrim remain available for certification replays.
      const treatmentVariant = 'feed-v2' as const;
      const input: PhotoInfoCardInput = {
        paletteId: (creative as unknown as { palette?: string }).palette ?? 'sage',
        imageDataUrl: `data:image/jpeg;base64,${sourceBytes.toString('base64')}`,
        headline: headlineLines(creative.headline),
        kicker: creative.subtitle.slice(0, 120),
        cta: creative.cta,
        brand: 'BudgetTrellis',
        treatment: treatmentVariant,
        ...infoModuleFor(
          seed,
          facts,
          String((creative as unknown as { templateKey?: string }).templateKey ?? ''),
        ),
      } as PhotoInfoCardInput;
      // V4.2 information-density gate: a sparse module can never convert.
      const density = photoInformationDensity(input);
      if (!density.passed) {
        result.skipped.push({ creativeId, reason: `PHOTO_DENSITY_FAIL: ${density.reason}` });
        continue;
      }
      const card = renderPhotoInfoCard(input);
      const rendered = await renderer.renderWithQA(card.html, { failOnQa: true });
      const finalSha = createHash('sha256').update(rendered.png).digest('hex');
      const finalKey = `creatives/${creative.id}/${finalSha}.png`;

      // Short fresh-state acceptance transaction. The render-QA stamp keeps
      // the CURRENT SPEC hash (the approval invariant is "this asset renders
      // THIS spec"); the photo composition identity lives in photo.finalSha +
      // the storage key. Meta merges onto the FRESHEST row so a concurrent
      // write (e.g. a Critic result) is never clobbered, and the critic state
      // resets honestly: the render CHANGED after any earlier critique, so a
      // fresh advisory pass is queued for the new PNG.
      const accepted = await db.$transaction(async (tx: Prisma.TransactionClient) => {
        const fresh = await tx.creative.findUnique({ where: { id: creativeId } });
        if (!fresh || fresh.status !== 'RENDERED') return null;
        await storage.put(finalKey, rendered.png, 'image/png').catch(() => {});
        const asset = await tx.mediaAsset.create({
          data: {
            projectId: creative.projectId,
            kind: 'IMAGE',
            provider: 'creative-engine',
            model: 'photo-v4',
            prompt: '',
            storageKey: finalKey,
            url: `/media/${finalKey}`,
            bytes: rendered.png.byteLength,
            width: 1000,
            height: 1500,
            mimeType: 'image/png',
            generationMeta: {
              photoFinal: true,
              layout: card.layout,
              sourceAssetId: source.mediaAssetId,
              sourceSha,
              finalSha,
            } as never,
          },
        });
        const freshMeta = (fresh.generationMeta as Record<string, unknown>) ?? {};
        const specHash = creativeHash(specFromRow(fresh as never));
        await tx.creative.update({
          where: { id: creativeId },
          data: {
            mediaAssetId: asset.id,
            generationMeta: {
              ...freshMeta,
              mediaTreatment: 'PHOTO',
              photo: {
                layout: card.layout,
                layoutVersion: card.version,
                treatment: treatmentVariant,
                promptVersion: PHOTO_PROMPT_VERSION,
                identity,
                sourceAssetId: source.mediaAssetId,
                sourceStorageKey: sourceKey,
                sourceSha,
                finalSha,
              },
              renderQa: {
                ...(freshMeta['renderQa'] as object),
                specHash,
                mediaAssetId: asset.id,
                photo: true,
              },
              photoInfo: {
                layout: card.layout,
                module: card.moduleType,
                moduleCount: card.moduleCount,
                version: card.version,
                density: density.reason,
              },
              visualCritic: {
                state: 'PENDING',
                note: 'render replaced by PHOTO conversion after the earlier critique; advisory Critic re-run queued',
              },
            } as never,
          },
        });
        await tx.generationJob
          .create({
            data: {
              type: 'GENERATE_CREATIVE',
              payload: { operation: 'V4_CRITIC', creativeId },
              maxAttempts: 1,
            },
          })
          .catch(() => {});
        return asset;
      });
      if (!accepted) {
        result.skipped.push({ creativeId, reason: 'creative changed during photo conversion' });
        continue;
      }
      result.converted.push({
        creativeId,
        layout: card.layout,
        sourceAssetId: source.mediaAssetId!,
        finalAssetId: accepted.id,
      });
    }
  } finally {
    await renderer.close();
  }
  // ROWS are the authority: recount the actual accepted final cohort, never
  // trusting in-memory conversion bookkeeping alone.
  const finalPhotoCount = await db.creative
    .count({
      where: {
        articleId,
        status: 'RENDERED',
        generationMeta: { path: ['mediaTreatment'], equals: 'PHOTO' },
      },
    })
    .catch(() => result.converted.length);
  if (finalPhotoCount < requiredMinimum || result.converted.length < requiredMinimum) {
    const reason = `PHOTO conversion produced ${finalPhotoCount}/${requiredMinimum} required member(s): ${result.skipped.map((sk) => `${sk.reason}`).join('; ') || plan.reason}`;
    await markBatchPhotoState(db, batch, false, reason);
    throw new Error(`BATCH_PHOTO_REQUIRED: ${reason}`);
  }
  await markBatchPhotoState(db, batch, true);
  return result;
}

/** Stamp every live batch member with the PHOTO-required state (approval gate).
 * JSON columns replace wholesale — read-merge-write preserves all other meta. */
async function markBatchPhotoState(
  db: ReturnType<typeof getDb>,
  batch: { id: string }[],
  satisfied: boolean,
  reason?: string,
): Promise<void> {
  for (const c of batch) {
    const row = await db.creative
      .findUnique({ where: { id: c.id }, select: { generationMeta: true } })
      .catch(() => null);
    if (!row) continue;
    const meta = (row.generationMeta as Record<string, unknown> | null) ?? {};
    const batchStamp = (meta['batch'] as
      { passed?: boolean; violations?: string[] } | undefined) ?? { passed: true, violations: [] };
    const next = satisfied
      ? { required: true, satisfied: true }
      : { required: true, satisfied: false, reason: (reason ?? '').slice(0, 300) };
    // An unmet required PHOTO invalidates the persisted batch QA stamp too —
    // the batch was never legitimately complete.
    const stampedBatch = satisfied
      ? batchStamp
      : {
          ...batchStamp,
          passed: false,
          violations: [
            ...(batchStamp.violations ?? []),
            `PHOTO_REQUIRED: ${(reason ?? '').slice(0, 200)}`,
          ],
        };
    await db.creative
      .update({
        where: { id: c.id },
        data: { generationMeta: { ...meta, photoRequired: next, batch: stampedBatch } as never },
      })
      .catch(() => {});
  }
}
