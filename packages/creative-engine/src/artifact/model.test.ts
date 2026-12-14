import { describe, it, expect } from 'vitest';
import article from './fixtures/sinking-fund.json';
import productionIncident from './fixtures/production-jsonb-incident.json';
import {
  artifactHash,
  extractVisualArtifacts,
  validateArtifact,
  selectArtifactCandidates,
  type ArtifactCandidateEvidence,
  type VisualArtifact,
} from './model';
import { renderArtifact } from './presentation';
const artifacts = extractVisualArtifacts(article);
const evidence = (index: number, id = String(index)): ArtifactCandidateEvidence => ({
  id,
  artifact: artifacts[index]!,
  presentation: 'OBJECT',
  hardReasons: [],
  renderPassed: true,
  readableAt236: true,
  review: {
    standaloneValue: true,
    saveValue: true,
    visualThesis: true,
    explanation: 'Test editorial evidence; not approval',
  },
});
describe('source-bound visual artifacts and bounded recommendation', () => {
  it('renders the exact persisted production artifact behind digest 2656239106', () => {
    const persisted = productionIncident.creative.data.artifact as VisualArtifact;
    const source = productionIncident.article;
    const extracted = extractVisualArtifacts(source).find((a) => a.id === persisted.id)!;
    // This mismatch caused the old validator to throw despite identical JSON content.
    expect(artifactHash(extracted)).not.toBe(artifactHash(persisted));
    expect(persisted.articleIdentity).toBe(artifactHash(source));
    expect(persisted).toEqual(extracted);
    expect(validateArtifact(persisted, source)).toEqual([]);
    expect(renderArtifact(persisted, source).html).toBe(renderArtifact(extracted, source).html);
    expect(productionIncident.job.status).toBe('COMPLETED');
    expect(productionIncident.creative.status).toBe('RENDERED');
    expect(productionIncident.job.payload.artifactSelection.selected).toBe(1);
    const stale = structuredClone(source);
    stale.title += ' updated';
    expect(validateArtifact(persisted, stale)).toEqual(['STALE_ARTICLE']);
  });
  it('extracts distinct operations from real blocks, not six variants of a goal', () => {
    expect(artifacts.filter((a) => a.version === 'article-artifact@1').map((a) => a.kind)).toEqual([
      'COMPARISON',
      'CHECKLIST',
      'CALCULATION',
      'CALCULATION',
    ]);
    expect(artifacts.every((a) => validateArtifact(a, article).length === 0)).toBe(true);
    expect(artifacts[2]!.distinctnessKey).toBe(artifacts[3]!.distinctnessKey);
  });
  it('binds named expenses and exact checked monthly values', () => {
    const a = artifacts.find((a) => a.payload.facts?.goalDollars === 1200)!;
    expect(a.payload.expenseLabel).toBe('Annual insurance premium');
    expect(a.payload.facts!.targets.find((t) => t.cadence === 'MONTHLY')!.amount).toBe(100);
    expect(a.continuation.kind).toBe('CALCULATOR');
  });
  it('rejects invented facts and fake destination claims before rendering', () => {
    for (const mutate of [
      (a: (typeof artifacts)[number]) => {
        a.payload.facts!.goalDollars = 1300;
      },
      (a: (typeof artifacts)[number]) => {
        a.continuation.label = 'Download the worksheet';
      },
    ]) {
      const a = structuredClone(artifacts[3]!);
      mutate(a);
      expect(validateArtifact(a, article)).toContain('UNBOUND_ARTIFACT_OR_CONTINUATION');
      expect(() => renderArtifact(a, article)).toThrow();
    }
  });
  it('validates JSONB reordered artifact objects without changing their identities', () => {
    const reordered = JSON.parse(
      JSON.stringify(artifacts, (_key, value: unknown) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => b.localeCompare(a)))
          : value,
      ),
    ) as typeof artifacts;
    for (const [index, artifact] of reordered.entries()) {
      expect(artifact.id).toBe(artifacts[index]!.id);
      expect(validateArtifact(artifact, article)).toEqual([]);
      expect(renderArtifact(artifact, article).html).toBe(
        renderArtifact(artifacts[index]!, article).html,
      );
    }
  });
  it('still rejects changed identities, source bindings, and array ordering after JSON persistence', () => {
    for (const mutate of [
      (a: (typeof artifacts)[number]) => {
        a.id = 'forged-id';
      },
      (a: (typeof artifacts)[number]) => {
        a.sources[0]!.hash = 'forged-source';
      },
      (a: (typeof artifacts)[number]) => {
        a.payload.rows!.reverse();
      },
      (a: (typeof artifacts)[number]) => {
        a.continuation.blockIndices = [0];
      },
    ]) {
      const artifact = structuredClone(artifacts[0]!);
      mutate(artifact);
      expect(validateArtifact(artifact, article)).toEqual(['UNBOUND_ARTIFACT_OR_CONTINUATION']);
    }
  });
  it('rejects stale article and removed calculator', () => {
    const changed = structuredClone(article);
    changed.content.blocks = changed.content.blocks.filter((b) => b.type !== 'calculator');
    expect(validateArtifact(artifacts[3]!, changed)).toEqual(['STALE_ARTICLE']);
    expect(extractVisualArtifacts(changed).some((a) => a.kind === 'CALCULATION')).toBe(false);
  });
  it('does not extract a giant number poster or generic checklist as an artifact', () => {
    const a = {
      id: 'test',
      title: 'Save $1200',
      content: {
        blocks: [
          { type: 'paragraph', text: 'Save $1200 now!' },
          { type: 'list', items: ['Save money', 'Try harder', 'Stay motivated'] },
        ],
      },
    };
    expect(extractVisualArtifacts(a)).toEqual([]);
  });
  it('rejects wrong source arithmetic rather than treating source provenance as truth', () => {
    const a = structuredClone(article);
    for (const b of a.content.blocks)
      if ('check' in b && b.check?.kind === 'savings-goal' && 'monthlyDollars' in b.check.expect)
        b.check.expect.monthlyDollars = 777;
    expect(extractVisualArtifacts(a).some((x) => x.kind === 'CALCULATION')).toBe(false);
  });
  it('does not select another amount or skin of the same useful operation', () => {
    const out = selectArtifactCandidates([evidence(3, 'a'), evidence(2, 'b'), evidence(3, 'c')]);
    expect(out.selected).toHaveLength(1);
    expect(out.rejected.every((r) => r.reasons.includes('SAME_UNDERLYING_ARTIFACT'))).toBe(true);
  });
  it.each([1, 2, 3])('accepts %i qualified recommendations without a six-final quota', (n) => {
    const out = selectArtifactCandidates([evidence(0), evidence(1), evidence(3)].slice(0, n));
    expect(out.selected).toHaveLength(n);
    expect(out.outcome).toBe('RECOMMENDED_FOR_HUMAN_REVIEW');
    expect(out.approved).toBe(false);
  });
  it('returns honest zero without filling from blocked/weak/live duplicates', () => {
    const candidates = [
      { ...evidence(0), duplicateOfLive: 'live' },
      { ...evidence(1), renderPassed: false },
      { ...evidence(3), review: { ...evidence(3).review, saveValue: false } },
    ];
    const out = selectArtifactCandidates(candidates);
    expect(out.outcome).toBe('NO_QUALIFIED_OUTPUT');
    expect(out.selected).toHaveLength(0);
    expect(out.rejected).toHaveLength(3);
  });
  it('never lets a strong editorial opinion override factual or feed blockers', () => {
    const out = selectArtifactCandidates([
      { ...evidence(0), hardReasons: ['MATH_BLOCKED'] },
      { ...evidence(3), readableAt236: false },
    ]);
    expect(out.selected).toHaveLength(0);
  });
  it('renders reproducibly and binds claim markers to actual source nodes', () => {
    const a = artifacts[0]!;
    const r = renderArtifact(a, article);
    expect(renderArtifact(a, article).html).toBe(r.html);
    for (const id of r.claims) {
      expect(r.plan.nodes.some((n) => n.id === id)).toBe(true);
      expect(r.html).toContain(`data-region="${id}"`);
      expect(r.html).toContain(`data-artifact-claim="${a.id}:`);
    }
    expect(r.html).toContain('Sinking Fund');
    expect(r.html).toContain('True unknowns');
  });
  it('bounds candidate work rather than looping on mature history', () => {
    expect(() =>
      selectArtifactCandidates(Array.from({ length: 25 }, (_, i) => evidence(0, String(i)))),
    ).toThrow('ARTIFACT_SEARCH_BOUND');
    expect(() => selectArtifactCandidates([], 6)).toThrow();
  });
});

it('a sealed multi-row comparison does not require neighboring canonical prose', async () => {
  const { promisedSource } =
    await import('../../../content-engine/src/fixtures/reader-promise/helpers');
  const { compilePlanSelection } = await import('../../../content-engine/src/content-plan');
  const { buildPlanningCatalog } = await import('../../../content-engine/src/plan-catalog');
  const { compatibleRepresentations } = await import('../../../content-engine/src/content-package');
  const { artifactPromiseTier } = await import('../../../services/src/v4/reader-promise-selection');
  const f = promisedSource(
    {
      title: 'Shared Pot vs Separate Payments: A Household Comparison',
      primaryKeyword: 'household comparison',
    },
    [],
  );
  f.context.brief.contentPackage = {
    version: 'content-package@1',
    promiseId: f.promise.id,
    topicInputHash: f.promise.inputHash,
    readerIntent: 'Compare how shared and separate household bill payments work.',
    centralUtilityName: 'Shared and separate household bill payments',
    articleSections: [
      {
        sectionIndex: 0,
        role: 'CENTRAL',
        explanationGoal:
          'Explain how the payment methods differ and how to choose a suitable method.',
      },
    ],
    creativeRepresentations: compatibleRepresentations(f.promise),
    centralSource: {
      sectionIndex: 0,
      block: {
        type: 'table',
        columns: ['Dimension', 'Shared Pot', 'Separate Payments'],
        caption: 'Shared Pot vs Separate Payments',
        rows: [
          [
            'Money flow',
            'Contribute to one shared bill pot.',
            'Pay assigned bills from your account.',
          ],
          ['Visibility', 'Check the shared pool together.', 'Check your own payments and account.'],
        ],
      },
    },
  };
  const c = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  const source = {
    id: plan.owner.articleId,
    title: plan.topicTitle,
    content: {
      contentPlan: plan,
      blocks: [
        { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
        ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
        {
          type: 'paragraph',
          text: 'Compare how the methods work before deciding which arrangement suits your household. Agree on responsibility before changing payments.',
        },
      ],
    },
  };
  const found = extractVisualArtifacts(source, { sourceOperations: true }).filter(
    (a) => a.kind === 'COMPARISON',
  );
  expect(found).toHaveLength(1);
  expect(found[0]!.payload.rows).toEqual(
    f.context.brief.contentPackage.centralSource!.block.type === 'table'
      ? f.context.brief.contentPackage.centralSource!.block.rows
      : [],
  );
  expect(artifactPromiseTier(found[0]!, source).central).toBe(true);
  expect(validateArtifact(found[0]!, source)).toEqual([]);
});
