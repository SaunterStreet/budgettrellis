import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { deriveReaderPromise } from './reader-promise';
import { readerTaskOutline } from './reader-task-outline';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import { centralReadingIntroduction } from './narrative-guidance';
import {
  packageArticleIssues,
  packageProseIssues,
  packageOperationInstructions,
} from './content-package';

function fresh(make = designCases.decision) {
  const f = make();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  f.context.brief = readerTaskOutline(
    { ...f.context.brief, claims: f.context.brief.claims ?? [] },
    f.promise,
  );
  const c = buildPlanningCatalog(f.context, 7);
  return {
    f,
    plan: compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    }),
  };
}
it('fresh executable central introductions are code-owned without changing exact sealed objects', () => {
  for (const make of Object.values(designCases)) {
    const { plan } = fresh(make);
    expect(readContentPlan(plan)).toEqual(plan);
    const skeleton = compileArticleSkeleton(plan);
    expect(skeleton.slots.map((s) => s.id)).toEqual(['opening', 'section-0', 'section-2']);
    const guide = centralReadingIntroduction(plan)!;
    expect(guide.length).toBeGreaterThan(100);
    if (plan.readerPromise?.kind === 'DECISION_RULE') {
      expect(packageOperationInstructions(plan)).not.toContain('last Otherwise row applies');
    }
    const prose = {
      opening: ['Use your own information to review this household choice before deciding.'],
      'section-0': [
        'Bring the records you already keep and mark information that needs another check.',
      ],
      'section-2': [
        'Keep the outcome beside its supporting record so an unresolved detail stays visible.',
      ],
    };
    const blocks = assembleArticleSkeleton(skeleton, plan, prose);
    expect(blocks.filter((b) => b.type === 'paragraph' && b.text === guide)).toHaveLength(1);
    expect(blocks.filter((b) => 'sourceObjectId' in b)).toEqual(
      plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    );
    expect(packageArticleIssues(blocks, plan)).toEqual([]);
    expect(() =>
      assembleArticleSkeleton(skeleton, plan, {
        ...prose,
        'section-1': ['Forge a central interpretation that is not requested.'],
      }),
    ).toThrow();
    const changed = structuredClone(skeleton);
    changed.sections[1]!.readerIntroduction += ' Invent another rule.';
    expect(() => assembleArticleSkeleton(changed, plan, prose)).toThrow('stale');
  }
});
it('historical promises keep their narrative central slot and previously sealed identities', () => {
  const { f } = fresh();
  const old = deriveReaderPromise(f.promise.topicSnapshot, 'TOPIC', 'reader-promise@5');
  f.context.readerPromise = old;
  const source = f.context.brief.contentPackage!.centralSource!.block;
  if (source.type !== 'table') throw Error('decision fixture');
  source.rows[source.rows.length - 1]![0] = 'Otherwise';
  f.context.brief.utilityPlan!.promiseId = old.id;
  f.context.brief.contentPackage!.promiseId = old.id;
  const c = buildPlanningCatalog(f.context, 7);
  const p = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(p)).toEqual(p);
  expect(centralReadingIntroduction(p)).toBeUndefined();
  expect(packageOperationInstructions(p)).toContain('Code displays every complete branch');
  expect(compileArticleSkeleton(p).slots.map((s) => s.id)).toContain('section-1');
});
it('changed code copy does not receive a source-quality exemption', () => {
  const { plan } = fresh();
  const guide = centralReadingIntroduction(plan)!;
  expect(
    packageProseIssues(
      [
        {
          type: 'paragraph',
          text: `${guide} If no other row matches, choose the default outcome.`,
        },
      ],
      plan,
    ),
  ).not.toEqual([]);
});
