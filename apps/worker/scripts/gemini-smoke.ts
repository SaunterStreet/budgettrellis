/** One explicitly authorized connectivity request; never creates content or queue jobs. */
import assert from 'node:assert/strict';
import { getDb } from '@budgettrellis/database';
import { createContentTextProvider } from '../../../packages/content-engine/src/index';

assert.equal(process.env['GEMINI_SMOKE'], '1', 'Explicit GEMINI_SMOKE=1 required');
const db = getDb();
const operation = 'diagnostic.gemini.connectivity';
let auditId: string | undefined;
let recorded = false;
try {
  assert.equal(await db.article.count(), 0, 'Only run before first production content');
  assert.equal(await db.topic.count(), 0);
  assert.equal(await db.generationJob.count(), 0);
  assert.equal(
    await db.auditLog.count({ where: { action: operation } }),
    0,
    'A request was already attempted; inspect its record before any manual retry',
  );
  const provider = createContentTextProvider();
  assert.equal(provider.name, 'gemini');
  assert(provider.configured);
  const project = await db.project.findUniqueOrThrow({ where: { key: 'budgettrellis' } });
  const audit = await db.auditLog.create({
    data: { action: operation, meta: { status: 'started', automaticRetries: 0 } },
  });
  auditId = audit.id;
  const start = Date.now();
  // Gemini 3 cannot disable thinking and thinking tokens count toward the
  // output budget, so an 8-token cap yields an empty completion. 512 is the
  // smallest safe cap for gemini-3*; 2.5-style models keep the 8-token cap.
  const model = process.env['GEMINI_MODEL'] ?? 'gemini-3.6-flash';
  const maxOutputTokens = model.startsWith('gemini-3') ? 512 : 8;
  const result = await provider.generateText({
    task: operation,
    promptVersion: 'connectivity-v1',
    prompt: 'Return exactly the word OK.',
    temperature: 0,
    maxOutputTokens,
    thinkingBudget: 0,
  });
  // Record usage even when the completion is semantically unexpected.
  const correct = result.data.trim() === 'OK';
  await db.$transaction(async (tx) => {
    await tx.generationCost.create({
      data: {
        projectId: project.id,
        provider: result.meta.provider,
        model: result.meta.model,
        operation,
        inputTokens: result.meta.inputTokens ?? 0,
        outputTokens: result.meta.outputTokens ?? 0,
        estimatedCostUsd: result.meta.estimatedCostUsd ?? null,
      },
    });
    await tx.auditLog.update({
      where: { id: audit.id },
      data: {
        meta: JSON.parse(
          JSON.stringify({
            status: correct ? 'passed' : 'unexpected-output',
            elapsedMs: Date.now() - start,
            ...result.meta,
          }),
        ),
      },
    });
  });
  recorded = true;
  assert(correct, 'Unexpected connectivity completion; usage recorded');
  console.log(
    JSON.stringify({
      success: true,
      recorded: true,
      elapsedMs: Date.now() - start,
      ...result.meta,
    }),
  );
} catch (error) {
  const status =
    typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
  if (auditId && !recorded)
    await db.auditLog.update({
      where: { id: auditId },
      data: {
        meta: {
          status: 'failed',
          httpStatus: typeof status === 'number' ? status : null,
          usageUnknown: true,
        },
      },
    });
  console.error(
    JSON.stringify({
      success: false,
      httpStatus: status ?? null,
      errorType: error instanceof Error ? error.name : 'Error',
      automaticRetries: 0,
    }),
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
