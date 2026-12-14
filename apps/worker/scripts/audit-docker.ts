/** Run only inside an explicitly disposable, seeded Compose rehearsal worker. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { getDb } from '@budgettrellis/database';
import { enqueue } from '@budgettrellis/queue';
import { approveCreative } from '@budgettrellis/services';

if (
  process.env['REHEARSAL_DISPOSABLE'] !== '1' ||
  new URL(process.env['DATABASE_URL'] ?? '').hostname !== 'postgres'
)
  throw new Error('Requires explicit disposable Compose rehearsal');
const db = getDb();
const marker = '/data/storage/docker-rehearsal.json';
async function waitJob(id: string) {
  for (let attempt = 0; attempt < 90; attempt++) {
    const job = await db.generationJob.findUniqueOrThrow({ where: { id } });
    if (job.status === 'COMPLETED') return;
    assert.notEqual(job.status, 'FAILED', job.error ?? 'Worker job failed');
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('Worker job timeout');
}
try {
  if (process.argv.includes('--create')) {
    const article = await db.article.findFirstOrThrow({
      where: { slug: 'how-to-save-5000-in-a-year', status: 'PUBLISHED' },
    });
    await waitJob(
      (await enqueue({ type: 'GENERATE_CREATIVE', payload: { articleId: article.id, count: 6 } }))
        .id,
    );
    const creative = await db.creative.findFirstOrThrow({ where: { articleId: article.id } });
    await waitJob(
      (await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId: creative.id } })).id,
    );
    await approveCreative(creative.id);
    const row = await db.creative.findUniqueOrThrow({
      where: { id: creative.id },
      include: { mediaAsset: true },
    });
    assert(row.mediaAsset);
    const png = await readFile(`/data/storage/${row.mediaAsset.storageKey}`);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 1000);
    assert.equal(png.readUInt32BE(20), 1500);
    await writeFile(
      marker,
      JSON.stringify({
        creativeId: creative.id,
        assetId: row.mediaAsset.id,
        url: row.mediaAsset.url,
        sha256: createHash('sha256').update(png).digest('hex'),
      }),
    );
  }
  const recorded = JSON.parse(await readFile(marker, 'utf8'));
  const creative = await db.creative.findUniqueOrThrow({ where: { id: recorded.creativeId } });
  assert.equal(creative.mediaAssetId, recorded.assetId);
  assert.equal(creative.status, 'APPROVED');
  const response = await fetch(`http://web:3000${recorded.url}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(
    createHash('sha256')
      .update(Buffer.from(await response.arrayBuffer()))
      .digest('hex'),
    recorded.sha256,
  );
  console.log(
    'PASS: real worker job, 1000x1500 PNG, persisted database identity, shared volume, web PNG byte equality',
  );
} finally {
  await db.$disconnect();
}
