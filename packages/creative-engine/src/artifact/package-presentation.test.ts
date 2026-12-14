import { expect, it } from 'vitest';
import fixtures from './fixtures/live-package-presentation.json';
import { extractVisualArtifacts } from './model';
import { renderArtifact } from './presentation';
import { buildArtifactSpec, validateArtifactCurrentSource } from './spec';
import { packagePresentationIssues } from './package-presentation';
for (const source of fixtures)
  it(`keeps real live package identity and visible utility: ${source.id}`, () => {
    const artifacts = extractVisualArtifacts(source, { sourceOperations: true });
    const artifact = artifacts.find((a) =>
      source.id === 'ap-tracker-2'
        ? !!a.payload.tracker
        : source.id === 'ap-worksheet-4'
          ? !!a.payload.worksheet
          : !!a.payload.planSource,
    )!;
    expect(artifact).toBeDefined();
    const rendered = renderArtifact(artifact, source, 'OBJECT');
    const name = source.content.contentPlan.briefSnapshot.contentPackage.centralUtilityName;
    expect(
      rendered.plan.nodes
        .filter((n) => n.role === 'headline')
        .map((n) => n.text ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    ).toBe(name);
    if (source.id === 'ap-reference-2') {
      expect(
        packagePresentationIssues(artifact, source, ['Emergency Fund', 'Sinking Fund']),
      ).toContain('PACKAGE_REFERENCE_MEANING_NOT_VISIBLE');
      expect((rendered.quality as { packageSourceIssues: string[] }).packageSourceIssues).toContain(
        'PACKAGE_REFERENCE_MEANING_NOT_VISIBLE',
      );
      const spec = buildArtifactSpec(artifact, source);
      expect(validateArtifactCurrentSource(spec, source)).toContain(
        'PACKAGE_REFERENCE_MEANING_NOT_VISIBLE',
      );
    } else if (source.id === 'ap-tracker-2') {
      expect(packagePresentationIssues(artifact, source, ['1', '2', '3', '4', '5'])).toContain(
        'PACKAGE_PERIOD_NOT_VISIBLE',
      );
      for (let i = 1; i <= 5; i++) expect(rendered.texts.join(' ')).toContain('Week ' + i);
      expect((rendered.quality as { packageSourceIssues: string[] }).packageSourceIssues).toEqual(
        [],
      );
    }
  });
