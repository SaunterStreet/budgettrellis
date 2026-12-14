import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getDb } from '@budgettrellis/database';
import { renderCreativeById } from '@budgettrellis/services';

const target = new URL(process.env['DATABASE_URL'] ?? '');
if (
  !['localhost', '127.0.0.1'].includes(target.hostname) ||
  !/_audit$|_test$/.test(target.pathname)
)
  throw new Error('Use a disposable local audit/test database');
const db = getDb();
const creative = await db.creative.findFirstOrThrow({
  where: { status: 'RENDERED', mediaAssetId: { not: null }, article: { status: 'PUBLISHED' } },
  include: { mediaAsset: true },
});
const user = await db.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
const token = randomUUID();
await db.session.create({
  data: { token, userId: user.id, expiresAt: new Date(Date.now() + 60_000) },
});
const url = `http://localhost:3000${creative.mediaAsset!.url}`;
try {
  assert.equal((await fetch(url)).status, 404);
  const privateImage = await fetch(url, { headers: { cookie: `bt_admin_session=${token}` } });
  assert.equal(privateImage.status, 200);
  assert.equal(privateImage.headers.get('content-type'), 'image/png');
  const before = await db.mediaAsset.count({
    where: { storageKey: creative.mediaAsset!.storageKey },
  });
  const repeated = await renderCreativeById(creative.id, {
    render: async () => {
      throw new Error('Retry should reuse the existing PNG');
    },
  });
  assert.equal(repeated.mediaAssetId, creative.mediaAssetId);
  assert.equal(
    await db.mediaAsset.count({ where: { storageKey: creative.mediaAsset!.storageKey } }),
    before,
  );
  await db.creative.update({ where: { id: creative.id }, data: { status: 'APPROVED' } });
  const publicImage = await fetch(url);
  assert.equal(publicImage.status, 200);
  assert.equal(publicImage.headers.get('cache-control'), 'private, no-store');
  assert.equal((await fetch('http://localhost:3000/media/does-not-exist.png')).status, 404);
  console.log(
    'PASS media: private denial, admin PNG, idempotent render, published PNG, private caching, missing asset',
  );
} finally {
  await db.creative.update({ where: { id: creative.id }, data: { status: creative.status } });
  await db.session.deleteMany({ where: { token } });
  await db.$disconnect();
}
