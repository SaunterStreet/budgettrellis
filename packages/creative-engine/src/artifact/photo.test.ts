import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { extractVisualArtifacts, type ArtifactArticle } from './model';
import { validateArtifactPhotoSource, type ArtifactPhotoSource } from './photo';
const article: ArtifactArticle = {
  id: 'fixture',
  title: 'Plan an annual expense',
  content: {
    blocks: [
      {
        type: 'example',
        title: 'Annual insurance',
        check: {
          kind: 'savings-goal',
          inputs: { goalDollars: 1200, months: 12 },
          expect: { monthlyDollars: 100 },
        },
      },
      { type: 'calculator', calculatorId: 'savings-goal' },
    ],
  },
};
const artifact = extractVisualArtifacts(article)[0]!;
const bytes = Buffer.from('fixture image: banknote text says $99999 (not authority)');
const source = (): ArtifactPhotoSource => ({
  bytes,
  expectedSha256: createHash('sha256').update(bytes).digest('hex'),
  provenance: { kind: 'OWNED_LOCAL_FIXTURE', reference: 'owned fixture receipt' },
  exactTextSource: 'DETERMINISTIC_ARTIFACT_OVERLAY',
});
describe('artifact-first PHOTO source boundary', () => {
  it('validates article facts independently from source text and preserves exact bytes', () => {
    const before = Buffer.from(bytes);
    expect(validateArtifactPhotoSource(artifact, article, source())).toEqual([]);
    expect(bytes).toEqual(before);
    expect(artifact.payload.facts!.goalDollars).toBe(1200);
  });
  it('rejects generated/photographed text as financial authority', () => {
    expect(
      validateArtifactPhotoSource(artifact, article, {
        ...source(),
        exactTextSource: 'SOURCE_IMAGE_TEXT',
      }),
    ).toContain('PHOTO_TEXT_CANNOT_SUPPLY_ARTIFACT_FACTS');
  });
  it('rejects modified bytes under an existing source identity', () => {
    expect(
      validateArtifactPhotoSource(artifact, article, {
        ...source(),
        bytes: Buffer.from('altered'),
      }),
    ).toContain('PHOTO_SOURCE_IDENTITY_MISMATCH');
  });
  it('rejects unknown provenance instead of inferring ownership from appearance', () => {
    expect(
      validateArtifactPhotoSource(artifact, article, {
        ...source(),
        provenance: { kind: 'OWNED_LOCAL_FIXTURE', reference: '' },
      }),
    ).toContain('PHOTO_PROVENANCE_MISSING');
  });
  it('cannot launder an invented financial fact or a stale article through PHOTO', () => {
    const invented = structuredClone(artifact);
    invented.payload.facts!.goalDollars = 99999;
    expect(validateArtifactPhotoSource(invented, article, source())).toContain(
      'UNBOUND_ARTIFACT_OR_CONTINUATION',
    );
    expect(
      validateArtifactPhotoSource(artifact, { ...article, title: 'Different revision' }, source()),
    ).toContain('STALE_ARTICLE');
  });
});
