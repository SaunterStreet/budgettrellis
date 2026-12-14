/** Durable request fence + budget reservation. External work never occurs under locks. */
import { modelSupportsImages } from '@budgettrellis/ai';
import { getDb, Prisma } from '@budgettrellis/database';
import type { CostRecorder, TextGenerationRequest, GenerationMetadata } from '@budgettrellis/ai';
import { createRoutedProvider, getRouting, listProviderConfigs } from '../ai-settings';
import { fingerprint, type V4Policy } from './contracts';

type Task = 'CREATIVE_DIRECTION' | 'CREATIVE_VISUAL_QA';
export type CreativeAiOutcome<T> =
  | { ok: true; data: T; requestId: string; cacheHit: boolean; meta: unknown }
  | { ok: false; reason: string; requestId: string };
/** Injectable for fixture proofs. Production defaults use the existing Control Plane. */
export async function creativeAiRequest<T>(input: {
  projectId: string;
  scope: string;
  task: Task;
  context: unknown;
  request: TextGenerationRequest;
  policy: V4Policy;
  validate: (value: unknown) => T;
}): Promise<CreativeAiOutcome<T>> {
  const { projectId, scope, task, policy } = input;
  const routes = await getRouting(),
    configs = await listProviderConfigs();
  const route = routes.find((r) => r.task === task);
  if (!route)
    return {
      ok: false,
      reason: 'CREATIVE_AI_ROUTE_UNAVAILABLE',
      requestId: fingerprint({ projectId, task, context: input.context }),
    };
  const routeIdentity = [route.primary, ...route.fallbacks].map((p, i) => ({
    provider: p,
    model:
      i === 0 && route.model ? route.model : (configs.find((c) => c.provider === p)?.model ?? ''),
  }));
  const requestId = fingerprint({
    projectId,
    task,
    context: input.context,
    prompt: input.request.prompt,
    system: input.request.system,
    promptVersion: input.request.promptVersion,
    route: routeIdentity,
  });
  const db = getDb();
  const cachedResult = (row: { output: unknown; metadata: unknown }): CreativeAiOutcome<T> => {
    try {
      return {
        ok: true,
        data: input.validate(row.output),
        requestId,
        cacheHit: true,
        meta: row.metadata,
      };
    } catch {
      return { ok: false, reason: 'CREATIVE_AI_CACHED_OUTPUT_INVALID', requestId };
    }
  };
  // Reading an already-paid result requires no new budget or provider credentials.
  // The transaction below still checks again before claiming a new request.
  const previous = await db.creativeAiRequest.findUnique({ where: { id: requestId } });
  if (previous) {
    if (previous.state === 'SUCCEEDED') return cachedResult(previous);
    const metadata = (previous.metadata ?? {}) as Record<string, unknown>;
    // A fully received, paid structured response can be revalidated locally after
    // a validator fix. Transport-uncertain/reserved requests still fail closed.
    if (
      previous.state === 'FAILED' &&
      metadata['validationFailure'] === true &&
      previous.output !== null
    ) {
      const recovered = cachedResult(previous);
      if (recovered.ok) {
        await db.creativeAiRequest.updateMany({
          where: { id: requestId, state: 'FAILED' },
          data: {
            state: 'SUCCEEDED',
            metadata: JSON.parse(
              JSON.stringify({ ...metadata, revalidatedWithoutTransport: true }),
            ),
          },
        });
      }
      return recovered;
    }
    return { ok: false, reason: 'CREATIVE_AI_SUBMISSION_ALREADY_ATTEMPTED', requestId };
  }
  if (
    !routeIdentity.some((r) =>
      configs.some((c) => c.provider === r.provider && c.configured && c.enabled !== false),
    )
  )
    return { ok: false, reason: 'CREATIVE_AI_UNCONFIGURED', requestId };
  if (
    task === 'CREATIVE_VISUAL_QA' &&
    routeIdentity.some((r) => !modelSupportsImages(r.provider, r.model))
  )
    return { ok: false, reason: 'CREATIVE_AI_IMAGE_CAPABILITY_REQUIRED', requestId };
  // Bound against the existing configured estimate model, never claim actual billing.
  // Unknown-price routes cannot spend against a monetary budget silently.
  const inputTokenCeiling =
    Buffer.byteLength(input.request.prompt + (input.request.system ?? ''), 'utf8') +
    (input.request.images?.length ?? 0) * 1024;
  const ceiling = routeIdentity
    .slice(0, 3)
    .reduce<number | null>(
      (sum, r) =>
        sum === null || r.provider !== 'deepseek' || r.model !== 'deepseek-flash'
          ? null
          : sum +
            (inputTokenCeiling / 1e6) * 0.3 +
            ((input.request.maxOutputTokens ?? 8192) / 1e6) * 1.2,
      0,
    );
  if (ceiling === null) return { ok: false, reason: 'CREATIVE_AI_PRICING_UNAVAILABLE', requestId };
  if (ceiling > policy.perRequestUsd)
    return { ok: false, reason: 'CREATIVE_AI_REQUEST_BUDGET_EXCEEDED', requestId };
  const claim = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-ai-budget:${projectId}`}))`;
    const existing = await tx.creativeAiRequest.findUnique({ where: { id: requestId } });
    if (existing)
      return existing.state === 'SUCCEEDED'
        ? { kind: 'CACHED' as const, row: existing }
        : { kind: 'DENIED' as const, reason: 'CREATIVE_AI_SUBMISSION_ALREADY_ATTEMPTED' };
    const enabled = task === 'CREATIVE_DIRECTION' ? policy.director : policy.critic;
    if (!enabled) return { kind: 'DENIED' as const, reason: 'CREATIVE_AI_DISABLED' };
    const count = await tx.creativeAiRequest.count({ where: { projectId, scope, task } });
    if (count >= (task === 'CREATIVE_DIRECTION' ? 1 : policy.maxCriticPasses))
      return { kind: 'DENIED' as const, reason: 'CREATIVE_AI_PASS_LIMIT' };
    const now = new Date(),
      day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())),
      month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const sums = await Promise.all(
      [day, month].map((since) =>
        tx.creativeAiRequest.aggregate({
          where: { projectId, createdAt: { gte: since } },
          _sum: { reservedUsd: true },
        }),
      ),
    );
    // Reservations stay charged conservatively even on ambiguous errors. Operator
    // limits are envelopes, not claims of actual provider billing.
    if (
      (sums[0]?._sum.reservedUsd ?? 0) + policy.perRequestUsd > policy.dailyUsd ||
      (sums[1]?._sum.reservedUsd ?? 0) + policy.perRequestUsd > policy.monthlyUsd
    )
      return { kind: 'DENIED' as const, reason: 'CREATIVE_AI_BUDGET_EXHAUSTED' };
    await tx.creativeAiRequest.create({
      data: {
        id: requestId,
        projectId,
        scope,
        task,
        provider: route.primary,
        model: routeIdentity[0]!.model,
        promptVersion: input.request.promptVersion,
        reservedUsd: policy.perRequestUsd,
        metadata: { route: routeIdentity },
      },
    });
    return { kind: 'CLAIMED' as const };
  });
  if (claim.kind === 'DENIED') return { ok: false, reason: claim.reason, requestId };
  if (claim.kind === 'CACHED') {
    return cachedResult(claim.row);
  }
  let attempt = 0;
  let lastMeta: GenerationMetadata | undefined;
  const cost: CostRecorder = {
    record: async (entry) => {
      const idempotencyKey = `${requestId}:${attempt++}`;
      if (entry.meta) lastMeta = entry.meta;
      await db.generationCost.upsert({
        where: { idempotencyKey },
        update: {},
        create: {
          idempotencyKey,
          projectId,
          provider: entry.provider,
          model: entry.model,
          operation: task.toLowerCase(),
          inputTokens: entry.meta?.inputTokens ?? 0,
          outputTokens: entry.meta?.outputTokens ?? 0,
          imageTokens: entry.meta?.imageTokens,
          imageEvaluations: entry.meta?.imageEvaluations,
          promptVersion: input.request.promptVersion,
          estimatedCostUsd: entry.meta?.estimatedCostUsd ?? null,
          tokenUsageSource: entry.meta?.tokenUsageSource ?? 'estimated',
          costSource: 'estimated',
          latencyMs: entry.latencyMs,
          success: entry.success,
          fallbackReason: entry.fallbackReason,
        },
      });
    },
  };
  let received: { data: unknown; meta: GenerationMetadata } | undefined;
  try {
    const provider = await createRoutedProvider(task, {
      cost,
      images: task === 'CREATIVE_VISUAL_QA',
    });
    const response = await provider.generateStructured<unknown>(input.request);
    received = response;
    const data = input.validate(response.data);
    const meta = JSON.parse(JSON.stringify(response.meta));
    await db.creativeAiRequest.update({
      where: { id: requestId },
      data: {
        state: 'SUCCEEDED',
        // Store the schema input, not a transformed validation result. Director
        // validation returns an array but expects a {directions} envelope on replay.
        output: JSON.parse(JSON.stringify(response.data)) as Prisma.InputJsonValue,
        metadata: meta,
      },
    });
    return { ok: true, data, requestId, cacheHit: false, meta };
  } catch {
    // Do not expose raw provider/output exceptions (could contain sensitive data).
    // If the process dies before this write, RESERVED still bars repeat submission.
    await db.creativeAiRequest.update({
      where: { id: requestId },
      data: {
        state: 'FAILED',
        ...(received
          ? { output: JSON.parse(JSON.stringify(received.data)) as Prisma.InputJsonValue }
          : {}),
        metadata: JSON.parse(
          JSON.stringify(
            received
              ? { ...received.meta, validationFailure: true, reason: 'SCHEMA_FAILURE' }
              : { reason: 'PROVIDER_OR_SCHEMA_FAILURE', usage: lastMeta ?? null },
          ),
        ),
      },
    });
    return { ok: false, reason: 'CREATIVE_AI_UNAVAILABLE_OR_INVALID_OUTPUT', requestId };
  }
}
