/**
 * Worker E2E: start the real worker against the dev DB, then enqueue
 * GENERATE_CREATIVES + RENDER_CREATIVE for the seeded article and verify
 * a 1000x1500 PNG lands in storage and the Creative status becomes RENDERED.
 * Prerequisite: dev postgres up, DB seeded, worker not already running.
 */
process.env.DATABASE_URL ??=
  'postgresql://budgettrellis:budgettrellis@127.0.0.1:54329/budgettrellis';
process.env.STORAGE_DIR ??= new URL('../../storage/', import.meta.url).pathname;

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { getDb } from '@budgettrellis/database';
import { enqueue } from '@budgettrellis/queue';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const target = new URL(process.env['DATABASE_URL'] ?? '');
  if (
    !['127.0.0.1', 'localhost'].includes(target.hostname) ||
    !/_audit$|_test$/.test(target.pathname)
  )
    throw new Error('Worker E2E mutates data; use a disposable local *_audit or *_test database');
  const db = getDb();
  const article = await db.article.findFirstOrThrow({
    where: { slug: 'how-to-save-5000-in-a-year' },
    include: { creatives: true },
  });
  // wipe the article's creatives so GENERATE_CREATIVE produces fresh ones
  await db.creative.deleteMany({ where: { articleId: article.id } });
  await db.pin.deleteMany({ where: { creative: { articleId: article.id } } });
  console.log(`article: ${article.title} (creatives cleared)`);

  // run the actual worker process (tsx resolves the generated prisma client)
  const worker = spawn('pnpm', ['start'], {
    cwd: new URL('../', import.meta.url).pathname,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  worker.stdout.on('data', (d) => process.stdout.write(`[worker] ${d}`));
  worker.stderr.on('data', (d) => process.stderr.write(`[worker:err] ${d}`));

  let failures = 0;
  const check = (name: string, ok: boolean, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
    if (!ok) failures++;
  };

  try {
    await sleep(2500);
    const health = await fetch('http://127.0.0.1:3100/health')
      .then((r) => r.json())
      .catch(() => null);
    check('worker health endpoint', !!health, JSON.stringify(health));

    await enqueue({ type: 'GENERATE_CREATIVE', payload: { articleId: article.id, count: 6 } });
    console.log('enqueued GENERATE_CREATIVE');

    let fresh: { id: string; templateKey: string }[] = [];
    for (let i = 0; i < 30 && fresh.length === 0; i++) {
      await sleep(1000);
      const rows = await db.creative.findMany({
        where: { articleId: article.id },
        orderBy: { createdAt: 'desc' },
        take: 6,
      });
      if (rows.length > 0) fresh = rows.map((r) => ({ id: r.id, templateKey: r.templateKey }));
    }
    check('new creatives generated', fresh.length > 0, `${fresh.length} rows`);

    if (fresh[0]) {
      await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId: fresh[0].id } });
      console.log('enqueued RENDER_CREATIVE for', fresh[0].templateKey);
    }

    // RENDER jobs are enqueued by the creative service; give the worker a beat
    for (
      let i = 0;
      i < 20 &&
      (await db.creative.count({ where: { articleId: article.id, status: 'RENDERED' } })) === 0;
      i++
    ) {
      await sleep(1000);
    }

    // wait for at least one creative to be RENDERED with a PNG
    let rendered: { id: string; png?: string } | null = null;
    for (let i = 0; i < 60 && !rendered; i++) {
      await sleep(1000);
      const row = await db.creative.findFirst({
        where: { articleId: article.id, status: 'RENDERED' },
        include: { mediaAsset: true },
      });
      if (row?.mediaAsset) rendered = { id: row.id, png: row.mediaAsset.storageKey };
    }
    check('a creative reached RENDERED with media asset', !!rendered, rendered?.png ?? '');
    const pngPath = `${process.env['STORAGE_DIR'] ?? './storage'}/${rendered?.png ?? ''}`;
    if (rendered?.png && existsSync(pngPath)) {
      const buf = readFileSync(pngPath);
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const size = statSync(pngPath).size;
      check('PNG exists with magic bytes', isPng, `${(size / 1024).toFixed(0)} KB`);
      // verify dimensions from IHDR
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      check('PNG is exactly 1000x1500', w === 1000 && h === 1500, `${w}x${h}`);
    } else {
      check('PNG file on disk', false, rendered?.png ?? 'no path');
    }

    // an article-generation job through the queue for a fresh topic
    const topic = await db.topic.findFirst({ where: { status: 'IDEA', article: { is: null } } });
    if (topic) {
      console.log('generating article for topic:', topic.title);
      await enqueue({ type: 'GENERATE_ARTICLE', payload: { topicId: topic.id } });
      let articleId: string | null = null;
      for (let i = 0; i < 90 && !articleId; i++) {
        await sleep(1000);
        const a = await db.article.findFirst({
          where: { topicId: topic.id },
          orderBy: { createdAt: 'desc' },
        });
        articleId = a?.id ?? null;
      }
      check('GENERATE_ARTICLE produced article for topic', !!articleId, articleId ?? '');
      if (articleId) {
        const gen = await db.article.findUniqueOrThrow({ where: { id: articleId } });
        const qa = gen.qaReport as { passed?: boolean; criticalFailures?: number } | null;
        check(
          'generated article has QA report',
          !!qa && typeof qa.passed === 'boolean',
          `score ${gen.qaScore}`,
        );
        // cleanup E2E article + restore topic so re-runs stay clean
        await db.articleSource.deleteMany({ where: { articleId } });
        await db.articleRevision.deleteMany({ where: { articleId } });
        await db.article.delete({ where: { id: articleId } });
        await db.topic.update({ where: { id: topic.id }, data: { status: 'IDEA' } });
        console.log('cleaned up E2E article');
      }
    }
  } finally {
    worker.kill('SIGTERM');
    await sleep(1000);
  }
  if (failures > 0) {
    console.error(`\n${failures} FAILURES`);
    process.exit(1);
  }
  console.log('\nAll worker E2E checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
