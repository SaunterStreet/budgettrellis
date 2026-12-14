import { expect, it } from 'vitest';
import { promisedSource } from '../../content-engine/src/fixtures/reader-promise/helpers';
import { compatibleRepresentations } from '../../content-engine/src/content-package';
import { compilePlanSelection } from '../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../content-engine/src/plan-catalog';
import { sourcePackageReadiness } from './source-package-readiness';
function source(n: number) {
  const f = promisedSource(
    { title: `${n} Household Categories`, primaryKeyword: 'household categories' },
    Array.from({ length: n }, (_, i) => `Household record ${String.fromCharCode(65 + i)}`),
  );
  f.context.brief.contentPackage = {
    version: 'content-package@1',
    promiseId: f.promise.id,
    topicInputHash: f.promise.inputHash,
    readerIntent: 'Find the complete household categories for a practical reference.',
    centralUtilityName: 'Household reference categories',
    articleSections: [
      {
        sectionIndex: 0,
        role: 'CENTRAL',
        explanationGoal:
          'Explain how these categories help a reader find the right household record.',
      },
    ],
    creativeRepresentations: compatibleRepresentations(f.promise),
  };
  const c = buildPlanningCatalog(f.context, 5);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 5,
  });
}
it('does not claim representation readiness merely from a complete sealed count', () => {
  const p = source(13),
    before = JSON.stringify(p);
  expect(sourcePackageReadiness(p).state).toBe('STRUCTURE_LIMIT');
  expect(JSON.stringify(p)).toBe(before);
});
it('permits the actual complete compatible source without rendering or providers', () => {
  const result = sourcePackageReadiness(source(12));
  expect(result.state).toBe('COMPATIBLE');
  expect(result.candidates.some((c) => c.topologies.includes('category-grid'))).toBe(true);
});
it('legacy source plans keep their retained path', () => {
  const f = promisedSource({ title: '3 Household Categories' }, [
    'Kitchen supplies',
    'Cleaning supplies',
    'Garden supplies',
  ]);
  expect(sourcePackageReadiness(f.plan).state).toBe('LEGACY');
});

it('a poor source encoding is an authoring failure rather than an honest capacity zero', () => {
  const f = promisedSource(
    { title: '3 Household Categories', primaryKeyword: 'household categories' },
    Array.from(
      { length: 3 },
      (_, i) =>
        `Household category ${String.fromCharCode(65 + i)} with an excessively verbose name that cannot fit the source label contract without redesigning its wording`,
    ),
  );
  f.context.brief.contentPackage = source(3).briefSnapshot.contentPackage;
  f.context.brief.contentPackage!.promiseId = f.promise.id;
  f.context.brief.contentPackage!.topicInputHash = f.promise.inputHash;
  const c = buildPlanningCatalog(f.context, 5);
  const p = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 5,
  });
  expect(sourcePackageReadiness(p)).toMatchObject({
    state: 'STRUCTURE_LIMIT',
    blockerKind: 'SOURCE_ENCODING',
  });
  expect(sourcePackageReadiness(source(13))).toMatchObject({
    state: 'STRUCTURE_LIMIT',
    blockerKind: 'CAPACITY_OR_TOPOLOGY',
  });
});

it('does not promise standalone reference readiness when meanings are only hidden in metadata', async () => {
  const { default: sources } =
    await import('../../creative-engine/src/artifact/fixtures/live-package-presentation.json');
  const source = sources.find((x) => x.id === 'ap-reference-2')!;
  const result = sourcePackageReadiness(source.content.contentPlan as never);
  expect(result.state).toBe('STRUCTURE_LIMIT');
  expect('blockerKind' in result ? result.blockerKind : undefined).toBe('CAPACITY_OR_TOPOLOGY');
});

it('a multi-section new source preview does not mistake its repeated placement markers for writer repetition', async () => {
  const { designCases } = await import('../../content-engine/src/fixtures/designed-package');
  const f = designCases.reference();
  f.context.brief.outline.push({
    heading: 'Apply this household reference',
    points: ['Explain how to use this reference in practice.'],
    blockTypes: [],
  });
  f.context.brief.contentPackage!.articleSections.push({
    sectionIndex: 1,
    role: 'APPLICATION',
    explanationGoal: 'Explain an application of the reference without restating its members.',
  });
  const c = buildPlanningCatalog(f.context, 7),
    p = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    });
  expect(sourcePackageReadiness(p).state).toBe('COMPATIBLE');
});

it('the retained development three-section preview does not trigger writer-purpose or repeated-context failures', async () => {
  const { default: incidents } =
    await import('../../content-engine/src/fixtures/development-plain11-delivery.json');
  const { readContentPlan, articlePlanIssues } =
    await import('../../content-engine/src/content-plan');
  const old = readContentPlan(incidents.cases.find((c) => c.id.endsWith('-01'))!.plan);
  const before = JSON.stringify(old);
  expect(sourcePackageReadiness(old).state).toBe('COMPATIBLE');
  expect(JSON.stringify(old)).toBe(before);
  const blocks: import('../../content-engine/src/blocks').Block[] = [
    {
      type: 'paragraph',
      text: 'Review this reader reference alongside your own records before deciding what action to take.',
    },
  ];
  for (const [i, section] of old.briefSnapshot.outline.entries()) {
    blocks.push({ type: 'heading', level: 2, text: section.heading });
    for (const object of old.objects.filter((o) => o.sourceSections[0] === i))
      blocks.push({ ...object.block, sourceObjectId: object.id });
    blocks.push({
      type: 'paragraph',
      text: 'Use this reference alongside your own records before acting.',
    });
  }
  expect(
    articlePlanIssues({
      id: old.owner.articleId,
      title: old.topicTitle,
      content: { contentPlan: old, blocks },
    }).join(' '),
  ).toContain('actual requested subject');
  const changed = structuredClone(old);
  changed.owner.articleId = 'foreign-article';
  expect(() => sourcePackageReadiness(changed)).toThrow();
  const forged = structuredClone(old);
  (forged.objects[0]!.block as { items: string[] }).items[0] = 'Forged retained record';
  expect(() => sourcePackageReadiness(forged)).toThrow();
});
