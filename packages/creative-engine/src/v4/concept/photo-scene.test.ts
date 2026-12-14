import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { buildFactSheet } from '../../facts';
import { renderPhotoScene, type PhotoSceneInput } from './photo-scene';
const bytes = Buffer.from('owned-source');
const input = (): PhotoSceneInput => ({
  sourceBytes: bytes,
  mime: 'image/jpeg',
  facts: buildFactSheet({ title: 'Save $1,200 in a year', blocks: [] })!,
  placement: {
    sourceSha256: createHash('sha256').update(bytes).digest('hex'),
    sourceWidth: 1280,
    sourceHeight: 1920,
    negativeSpace: { x: 0.05, y: 0.07, width: 0.88, height: 0.22 },
    subject: { x: 0.66, y: 0.6 },
  },
});
it('requires bound source and explicit compatible negative space rather than arbitrary photo assumptions', () => {
  const i = input();
  expect(() => renderPhotoScene({ ...i, sourceBytes: Buffer.from('changed') })).toThrow(
    'SOURCE_IDENTITY',
  );
  expect(() =>
    renderPhotoScene({
      ...i,
      placement: { ...i.placement, negativeSpace: { x: 0.6, y: 0.6, width: 0.2, height: 0.2 } },
    }),
  ).toThrow('PLACEMENT');
});
it('renders deterministic article-bound accumulation and preserves source bytes', () => {
  const i = input();
  const before = Buffer.from(i.sourceBytes);
  const a = renderPhotoScene(i);
  const b = renderPhotoScene(i);
  expect(a).toEqual(b);
  expect(i.sourceBytes).toEqual(before);
  expect(a.admitted).toBe(false);
  expect(a.manifest.checkpoints.map((v) => v.value)).toEqual(['$100', '$600', '$1,200']);
  expect(a.html).toContain('NOT CURRENT BALANCE');
  expect(a.densityUnits).toBe(4);
  expect(a.html).toContain(i.sourceBytes.toString('base64'));
});
it('rejects incompatible arithmetic instead of rendering persuasive false accumulation', () => {
  const i = input();
  i.facts.targets.find((f) => f.cadence === 'MONTHLY')!.amount = 200;
  expect(() => renderPhotoScene(i)).toThrow('FACT_CONTRACT');
});
