/** Scoped fixtures for an initially empty installation, before public ingress is enabled. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { getDb } from '@budgettrellis/database';
import { enqueue } from '@budgettrellis/queue';
import { approveCreative } from '@budgettrellis/services';

if (process.env['DEPLOYMENT_SMOKE'] !== '1')
  throw new Error('Explicit DEPLOYMENT_SMOKE=1 required; never run fixtures on a live site');
const db = getDb();
const path = '/data/storage/deployment-smoke.json';
type Marker = {
  articleId: string;
  draftId: string;
  jobs: string[];
  creativeId?: string;
  assetId?: string;
  url?: string;
  sha256?: string;
};
let marker: Marker;
async function job(
  type: 'GENERATE_CREATIVE' | 'RENDER_CREATIVE',
  payload: Record<string, unknown>,
) {
  const queued = await enqueue({ type, payload });
  marker.jobs.push(queued.id);
  await writeFile(path, JSON.stringify(marker));
  for (let i = 0; i < 120; i++) {
    const row = await db.generationJob.findUniqueOrThrow({ where: { id: queued.id } });
    if (row.status === 'COMPLETED') return;
    assert.notEqual(
      row.status,
      'FAILED',
      'Deployment worker job failed; inspect scoped worker logs',
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error('Deployment worker job timed out');
}
try {
  if (process.argv.includes('--create')) {
    assert.equal(
      await db.article.count(),
      0,
      'Fixture creation requires an empty content database',
    );
    const project = await db.project.findFirstOrThrow();
    const category = await db.category.findFirstOrThrow({
      where: { projectId: project.id, slug: 'saving-money' },
    });
    const author = await db.author.findFirstOrThrow();
    const article = await db.article.create({
      data: {
        projectId: project.id,
        categoryId: category.id,
        authorId: author.id,
        slug: 'deployment-smoke-savings',
        title: 'Deployment verification: Save $5,000 in a Year',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        excerpt: 'Disposable deployment verification fixture.',
        content: {
          blocks: [
            { type: 'heading', level: 2, text: 'Deployment verification' },
            {
              type: 'paragraph',
              text: 'Disposable test content, removed before public ingress is enabled.',
            },
          ],
        },
      },
    });
    const draft = await db.article.create({
      data: {
        projectId: project.id,
        title: 'Disposable draft verification',
        slug: 'deployment-smoke-draft',
        status: 'DRAFT',
      },
    });
    marker = { articleId: article.id, draftId: draft.id, jobs: [] };
    await writeFile(path, JSON.stringify(marker));
    await job('GENERATE_CREATIVE', { articleId: article.id, count: 6 });
    const creative = await db.creative.findFirstOrThrow({ where: { articleId: article.id } });
    await job('RENDER_CREATIVE', { creativeId: creative.id });
    await approveCreative(creative.id);
    const rendered = await db.creative.findUniqueOrThrow({
      where: { id: creative.id },
      include: { mediaAsset: true },
    });
    assert(rendered.mediaAsset);
    const bytes = await readFile(`/data/storage/${rendered.mediaAsset.storageKey}`);
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.equal(bytes.readUInt32BE(16), 1000);
    assert.equal(bytes.readUInt32BE(20), 1500);
    Object.assign(marker, {
      creativeId: creative.id,
      assetId: rendered.mediaAsset.id,
      url: rendered.mediaAsset.url,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    await writeFile(path, JSON.stringify(marker));
  } else marker = JSON.parse(await readFile(path, 'utf8')) as Marker;
  const article = await db.article.findUniqueOrThrow({ where: { id: marker.articleId } });
  assert.equal(article.slug, 'deployment-smoke-savings');
  if (process.argv.includes('--cleanup')) {
    const creatives = await db.creative.findMany({ where: { articleId: article.id } });
    const assetIds = creatives.flatMap((c) => (c.mediaAssetId ? [c.mediaAssetId] : []));
    // Optional article relations use SET NULL, so remove scoped dependents first.
    await db.generationCost.deleteMany({
      where: {
        OR: [
          { articleId: { in: [marker.articleId, marker.draftId] } },
          { creativeId: { in: creatives.map((c) => c.id) } },
        ],
      },
    });
    await db.creative.deleteMany({ where: { id: { in: creatives.map((c) => c.id) } } });
    await db.article.deleteMany({
      where: {
        id: { in: [marker.articleId, marker.draftId] },
        slug: { in: ['deployment-smoke-savings', 'deployment-smoke-draft'] },
      },
    });
    await db.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
    await db.generationJob.deleteMany({ where: { id: { in: marker.jobs } } });
    for (const c of creatives) {
      assert(/^[a-z0-9]+$/.test(c.id));
      await rm(`/data/storage/creatives/${c.id}`, { recursive: true, force: true });
    }
    await rm(path);
    console.log('PASS scoped deployment fixtures removed');
  } else {
    const creative = await db.creative.findUniqueOrThrow({ where: { id: marker.creativeId! } });
    assert.equal(creative.status, 'APPROVED');
    assert.equal(creative.mediaAssetId, marker.assetId);
    // Caddy is deliberately on edge only; verify ingress separately from the host.
    for (const origin of ['http://web:3000']) {
      const response = await fetch(origin + marker.url, { headers: { Host: 'budgettrellis.com' } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.equal(
        createHash('sha256')
          .update(Buffer.from(await response.arrayBuffer()))
          .digest('hex'),
        marker.sha256,
      );
    }
    console.log('PASS AMD64 worker PNG, DB identity, volume persistence and web SHA-256 equality');
  }
} finally {
  await db.$disconnect();
}
