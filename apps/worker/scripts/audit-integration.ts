import assert from 'node:assert/strict';
import { getDb } from '@budgettrellis/database';
import { enqueue, claimNext, heartbeat, complete, requeueStale, fail } from '@budgettrellis/queue';
import {
  approveArticle,
  runArticleQa,
  generateArticleForTopic,
  commitImport,
  previewCsv,
  planDailyQueue,
  createPinFromCreative,
} from '@budgettrellis/services';
const url = new URL(process.env['DATABASE_URL'] ?? '');
assert(
  ['127.0.0.1', 'localhost'].includes(url.hostname) && /_audit$/.test(url.pathname),
  'Use a disposable local *_audit database',
);
const db = getDb();
let checks = 0;
function pass(name: string) {
  checks++;
  console.log(`PASS ${name}`);
}
try {
  await db.generationJob.deleteMany();
  const created = await enqueue({
    type: 'QA_ARTICLE',
    payload: { articleId: 'test' },
    maxAttempts: 2,
  });
  const claims = await Promise.all(Array.from({ length: 12 }, (_, i) => claimNext(`audit-${i}`)));
  const owned = claims.filter((c) => c !== null);
  assert.equal(owned.length, 1);
  assert.equal(owned[0]!.id, created.id);
  pass('12 concurrent claims, exactly one owner');
  const first = owned[0]!;
  assert.equal(await heartbeat(first), true);
  await db.generationJob.update({ where: { id: first.id }, data: { lockedAt: new Date(0) } });
  assert.equal(await requeueStale(), 1);
  await db.generationJob.update({ where: { id: first.id }, data: { runAt: new Date(0) } });
  const second = (await claimNext('replacement'))!;
  assert.equal(second.attempts, 2);
  assert.equal(await heartbeat(first), false);
  await assert.rejects(() => complete(first), /lease/);
  await fail(first, new Error('late old worker'));
  assert.equal(
    (await db.generationJob.findUniqueOrThrow({ where: { id: first.id } })).status,
    'RUNNING',
  );
  pass('expired owner cannot heartbeat, complete or fail replacement');
  await db.generationJob.update({ where: { id: second.id }, data: { lockedAt: new Date(0) } });
  await requeueStale();
  assert.equal(
    (await db.generationJob.findUniqueOrThrow({ where: { id: second.id } })).status,
    'FAILED',
  );
  pass('repeated crashes exhaust attempts');
  const retry = await enqueue({ type: 'QA_ARTICLE', payload: { articleId: 'test' } });
  const job = (await claimNext('retry'))!;
  assert.equal(job.id, retry.id);
  await fail(job, new Error('injected'));
  assert.equal(
    (await db.generationJob.findUniqueOrThrow({ where: { id: retry.id } })).status,
    'PENDING',
  );
  assert.equal(await claimNext('early'), null);
  pass('retry backoff prevents immediate claim');
  await db.generationJob.deleteMany();
  const article = await db.article.findFirstOrThrow({
    where: { status: 'PUBLISHED' },
    include: { sources: true },
  });
  const originalContent = article.content;
  const costCount = await db.generationCost.count();
  const repeat = await generateArticleForTopic(article.topicId!);
  assert.equal(repeat.articleId, article.id);
  assert.equal(await db.generationCost.count(), costCount);
  pass('article retry reuses persisted result without duplicate costs');
  await db.article.update({
    where: { id: article.id },
    data: { content: { blocks: [] }, status: 'QA' },
  });
  assert.equal((await approveArticle(article.id, { publish: true })).ok, false);
  pass('failed QA blocks real publication service');
  await db.article.update({ where: { id: article.id }, data: { content: originalContent! } });
  const source = await db.articleSource.create({
    data: {
      articleId: article.id,
      claimType: 'SOURCE_REQUIRED_FACT',
      claim: 'A statistic requires human review',
      url: 'https://example.org/source',
      status: 'UNVERIFIED',
    },
  });
  assert.equal((await approveArticle(article.id, { publish: true })).ok, false);
  await db.articleSource.update({ where: { id: source.id }, data: { status: 'VERIFIED' } });
  assert.equal((await approveArticle(article.id, { publish: true })).ok, true);
  pass('source-required fact blocks approval until verified');
  await db.articleSource.delete({ where: { id: source.id } });
  await db.article.update({ where: { id: article.id }, data: { content: { blocks: [] } } });
  await runArticleQa(article.id);
  assert.equal((await db.article.findUniqueOrThrow({ where: { id: article.id } })).status, 'QA');
  pass('failed recurring QA withdraws published article');
  await db.article.update({
    where: { id: article.id },
    data: { content: originalContent!, status: 'PUBLISHED' },
  });
  const creative = await db.creative.findFirstOrThrow({ where: { articleId: article.id } });
  const board = await db.board.findFirstOrThrow();
  const p1 = await db.pin.create({
    data: {
      projectId: article.projectId,
      creativeId: creative.id,
      articleId: article.id,
      boardId: board.id,
      title: 'Ambiguous title',
      destinationUrl: 'https://budgettrellis.com',
      externalId: 'audit-pin-1',
    },
  });
  const p2 = await db.pin.create({
    data: {
      projectId: article.projectId,
      creativeId: creative.id,
      articleId: article.id,
      title: ' ambiguous   title ',
      destinationUrl: 'https://budgettrellis.com',
    },
  });
  const before = await db.analyticsImport.count();
  previewCsv('Date,Pin title,Impressions\n2026-09-16,Ambiguous title,10');
  assert.equal(await db.analyticsImport.count(), before);
  pass('CSV preview makes no writes');
  const ambiguous = await commitImport(
    'Date,Pin title,Impressions\n2026-09-16,Ambiguous title,10',
    { filename: 'audit.csv', source: 'PINTEREST', pinScoped: true },
  );
  assert.equal(ambiguous.rowsImported, 0);
  pass('ambiguous normalized title rejected');
  const csv = 'Date,Pin ID,Impressions,Saves\n2026-09-16,audit-pin-1,100,5';
  await commitImport(csv, { filename: 'audit.csv', source: 'PINTEREST', pinScoped: true });
  await commitImport(csv, { filename: 'audit.csv', source: 'PINTEREST', pinScoped: true });
  assert.equal(await db.pinAnalyticsDaily.count({ where: { pinId: p1.id } }), 1);
  assert.equal(
    (await db.pinAnalyticsDaily.findFirstOrThrow({ where: { pinId: p1.id } })).impressions,
    100,
  );
  pass('re-import is idempotent');
  await db.pin.deleteMany({ where: { id: { in: [p1.id, p2.id] } } });
  const asset = await db.mediaAsset.create({
    data: {
      projectId: article.projectId,
      kind: 'IMAGE',
      provider: 'local',
      storageKey: 'audit.png',
      url: '/audit.png',
      width: 1000,
      height: 1500,
      mimeType: 'image/png',
      bytes: 1,
    },
  });
  await db.pin.deleteMany({ where: { projectId: article.projectId } });
  await db.creative.updateMany({
    where: { articleId: article.id },
    data: { status: 'APPROVED', mediaAssetId: asset.id },
  });
  const results = await Promise.all([
    planDailyQueue(new Date('2030-03-10T12:00:00Z')),
    planDailyQueue(new Date('2030-03-10T12:00:00Z')),
  ]);
  assert.equal(results.filter((r) => r.created > 0).length, 1);
  assert(results.reduce((n, r) => n + r.created, 0) <= 3);
  pass('concurrent planner calls are idempotent and honor article cap');
  const ids = await Promise.all([
    createPinFromCreative(creative.id),
    createPinFromCreative(creative.id),
  ]);
  assert.equal(ids[0], ids[1]);
  pass('manual pin creation is idempotent');
  await db.article.update({ where: { id: article.id }, data: { status: 'DRAFT' } });
  await assert.rejects(() => createPinFromCreative(creative.id));
  await db.article.update({ where: { id: article.id }, data: { status: 'PUBLISHED' } });
  pass('pins cannot target draft articles');
  // Restore seed creatives for real rendering in worker E2E.
  await db.creative.updateMany({
    where: { mediaAssetId: asset.id },
    data: { mediaAssetId: null, status: 'CONCEPT' },
  });
  await db.mediaAsset.delete({ where: { id: asset.id } });
  console.log(`${checks} integration checks passed`);
} finally {
  await db.$disconnect();
}
