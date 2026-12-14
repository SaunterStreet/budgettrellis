import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { photoInfoReferenceHash } from '@budgettrellis/creative-engine';

const root = join(process.cwd(), 'audit-artifacts', 'v4-final', 'bt-v4-final-images');
const before = [
  [
    '86b3b1da-0fc2-4fbb-a881-c56455f65438.png',
    '4e12952421167b5a4f7eccc099acf47b075bc000b2f9f1da4400e4427194cc45',
  ],
  [
    '48a14f60-7d9e-4614-b22c-74bef55bad75.png',
    'def7875814e270dacc4d836797e3edc828867f329ec5841eb47a6dbd6711941d',
  ],
  [
    '309f3648-4ab7-4a6c-abca-cbc3ca99ab32.png',
    '8115aa7b7f208cd650355efe462a1b24b6f588f26ffa090cf4014303eef050e9',
  ],
  [
    'e5e51730-447c-43d3-81d6-97ca59002baf.png',
    '9e20490fc06c29099f8f2fa3877d23076443a271701ccc778194213fdcc19630',
  ],
  [
    '345366bc-0b09-4824-adb3-b4fe439acdb2.png',
    'b658cc1b96d13370bccaa0fbe05034d7a4922e748867907adf726b27d653c3ef',
  ],
  [
    '8940a7fb-323b-456a-b575-7036e9401aa5.png',
    '551aa24d914aaf675243b4e88995c5e9dbcc522548ff5f3c62c7ec2a3f43db29',
  ],
] as const;

describe('V4.5 immutable Batch 5 evidence', () => {
  // The evidence PNGs live in the git-ignored audit-artifacts folder of a local checkout.
  it.skipIf(!existsSync(root))('keeps all six production BEFORE PNG hashes unchanged', () => {
    for (const [file, expected] of before) {
      const path = join(root, file);
      expect(existsSync(path)).toBe(true);
      expect(createHash('sha256').update(readFileSync(path)).digest('hex')).toBe(expected);
    }
  });

  it('keeps certified V4.2 classic PHOTO reference hashes stable', () => {
    expect(photoInfoReferenceHash('PHOTO_FLOW')).toBe(
      'ddf99d9f8cac9732cecc1853b3b8a9070c0d515b0bdceed9cb4304f76dc0fede',
    );
    expect(photoInfoReferenceHash('PHOTO_LEDGER')).toBe(
      'f4604942680809f9d233d95444b648c4decfa91a48a37e49af70b322b79231b3',
    );
    expect(photoInfoReferenceHash('PHOTO_COMPARISON')).toBe(
      'd5fef3fbcf39d852ba2155420c9fea292c4e0aac67c5408d0bb163e961d76981',
    );
    expect(photoInfoReferenceHash('PHOTO_STEPS')).toBe(
      '7bd14c5722a42c136d86882b122e0e9c0cac81e037a89826624b052d60085ca2',
    );
  });
});
