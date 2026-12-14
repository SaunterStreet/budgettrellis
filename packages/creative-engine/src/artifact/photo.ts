/** PHOTO is a presentation input. It can never supply article facts or useful artifact content. */
import { createHash } from 'node:crypto';
import { validateArtifact, type ArtifactArticle, type VisualArtifact } from './model';
export interface ArtifactPhotoSource {
  bytes: Buffer;
  expectedSha256: string;
  /** Local provenance evidence, not an ownership inference from image appearance. */
  provenance: { kind: 'OWNED_LOCAL_FIXTURE'; reference: string };
  exactTextSource: 'DETERMINISTIC_ARTIFACT_OVERLAY' | 'SOURCE_IMAGE_TEXT';
}
/** Gate only; does not certify geometry, readability or whether PHOTO earns its area. */
export function validateArtifactPhotoSource(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  source: ArtifactPhotoSource,
): string[] {
  const reasons = validateArtifact(artifact, article);
  if (
    !source.bytes.length ||
    !/^[a-f0-9]{64}$/.test(source.expectedSha256) ||
    createHash('sha256').update(source.bytes).digest('hex') !== source.expectedSha256
  )
    reasons.push('PHOTO_SOURCE_IDENTITY_MISMATCH');
  if (source.provenance.kind !== 'OWNED_LOCAL_FIXTURE' || !source.provenance.reference.trim())
    reasons.push('PHOTO_PROVENANCE_MISSING');
  if (source.exactTextSource !== 'DETERMINISTIC_ARTIFACT_OVERLAY')
    reasons.push('PHOTO_TEXT_CANNOT_SUPPLY_ARTIFACT_FACTS');
  return reasons;
}
