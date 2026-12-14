import { describe, expect, it } from 'vitest';
import fixture from './fixtures/batch3-rework.json';
import {
  buildBatchContext,
  planBatchRepair,
  replacementCandidates,
  validateReplacement,
  afterReplacement,
  violationScore,
} from './creative-repair';
import { factSheetFor } from './creative-state';
import { structuralSignature, type CreativeSpec } from '@budgettrellis/creative-engine';
const facts = factSheetFor(fixture.article);
const context = () => buildBatchContext(fixture.creatives, fixture.article.id);
const parent = (hook: string) =>
  context().active.find(
    (c) => c.spec.templateKey === 'number-hook.hero-timeline' && c.spec.hookType === hook,
  )!;
const candidate = (hook: string) =>
  replacementCandidates(context(), parent(hook).id, 'HOOK', fixture.article, facts).find(
    (c) => c.validation.ok,
  )!.spec;

describe('V3.1 exact production duplicate successors', () => {
  it('keeps STRUCT 1.00 and VIS 0.94 blocked; metadata cannot rename the grammar', () => {
    const ctx = context(),
      a = parent('NUMBER'),
      b = parent('CHALLENGE');
    const pair = ctx.qa.pairs.find((p) => [p.a, p.b].includes(a.id) && [p.a, p.b].includes(b.id))!;
    expect(pair.structural).toBe(1);
    expect(pair.perceptual).toBeCloseTo(0.94, 2);
    expect(ctx.qa.passed).toBe(false);
    expect(ctx.counts.archetypes.HERO_CARD_ROW).toBe(2);
    const renamed = { ...a.spec, data: { ...a.spec.data, compositionArchetype: 'NEW_NAME' } };
    expect(structuralSignature(renamed).compositionArchetype).toBe('HERO_CARD_ROW');
  });
  it.each(['NUMBER', 'CHALLENGE'])(
    '%s successor is forbidden when that hook is excessive',
    (hook) => {
      const spec = candidate(hook);
      const result = validateReplacement(
        context(),
        parent(hook).id,
        'HOOK',
        { ...spec, hookType: hook as CreativeSpec['hookType'] },
        facts,
      );
      expect(result.ok).toBe(false);
      expect(result.reasons).toContain('hook unchanged or exceeds cap');
    },
  );
  it('different words and claimed hook do not make hero-timeline a new mechanism', () => {
    const p = parent('NUMBER');
    const result = validateReplacement(
      context(),
      p.id,
      'HOOK',
      { ...p.spec, headline: 'Could a completely different promise work?', hookType: 'CURIOSITY' },
      facts,
    );
    expect(result.ok).toBe(false);
    expect(result.reasons).toContain('parent template forbidden');
    expect(result.reasons).toContain('hook mechanism does not match resolved grammar');
  });
  it('fixing a hook while introducing a structural duplicate is rejected', () => {
    const ctx = context(),
      p = parent('NUMBER');
    const other = ctx.active.find((c) => c.spec.templateKey.includes('calendar'))!;
    expect(
      validateReplacement(
        ctx,
        p.id,
        'HOOK',
        { ...other.spec, headline: 'A novel approach to your finances', hookType: 'LIST' },
        facts,
      ).ok,
    ).toBe(false);
  });
  it('fixing geometry while worsening another hook cap is rejected', () => {
    const p = parent('NUMBER');
    expect(
      validateReplacement(
        context(),
        p.id,
        'HOOK',
        { ...candidate('NUMBER'), hookType: 'CHALLENGE' },
        facts,
      ).ok,
    ).toBe(false);
  });
  it('perceptual duplicate blocks a candidate that passed deterministic preflight', () => {
    const ctx = context(),
      p = parent('NUMBER'),
      spec = candidate('NUMBER');
    const other = ctx.active.find((c) => c.id !== p.id && c.spec.templateKey.includes('calendar'))!;
    const fingerprint = (other.generationMeta as { renderQa: { perceptual: unknown } }).renderQa
      .perceptual;
    expect(validateReplacement(ctx, p.id, 'HOOK', spec, facts).ok).toBe(true);
    expect(validateReplacement(ctx, p.id, 'HOOK', spec, facts, fingerprint).ok).toBe(false);
  });
  it('math failure cannot pass replacement selection', () => {
    const spec = { ...candidate('NUMBER'), headline: 'Save $999.99 each month to reach $5,000' };
    expect(
      validateReplacement(context(), parent('NUMBER').id, 'HOOK', spec, facts).reasons,
    ).toContain('MATH_BLOCKED');
  });
  it('finds two targeted replacements, keeps four good renders and predicts six distinct slots', () => {
    const ctx = context(),
      plan = planBatchRepair(ctx, fixture.article, facts);
    expect(plan.satisfied).toBe(true);
    expect(plan.repairs).toHaveLength(2);
    expect(plan.keep).toHaveLength(4);
    expect(new Set(plan.repairs.map((r) => r.creativeId))).toEqual(
      new Set([parent('NUMBER').id, parent('CHALLENGE').id]),
    );
    let next = ctx;
    for (const r of plan.repairs) {
      expect(r.selectedArchetype).not.toBe('HERO_CARD_ROW');
      expect(r.spec.templateKey).not.toBe('number-hook.hero-timeline');
      const checked = validateReplacement(next, r.creativeId, 'HOOK', r.spec, facts);
      expect(checked.ok).toBe(true);
      next = checked.after;
    }
    expect(next.active).toHaveLength(6);
    expect(Object.keys(next.counts.archetypes)).toHaveLength(6);
    expect(next.qa.passed).toBe(true);
    expect(violationScore(next)).toBe(0);
  });
  it('history never contributes hard caps and acts only as a tie-breaker', () => {
    const rows = [
      ...fixture.creatives,
      ...fixture.creatives.map((c) => ({
        ...c,
        id: 'history-' + c.id,
        status: 'REJECTED',
        generationMeta: { ...c.generationMeta, batchSeq: 2 },
      })),
    ];
    const ctx = buildBatchContext(rows, fixture.article.id, { CHECKLIST: 100 });
    expect(ctx.active).toHaveLength(6);
    expect(ctx.deficits).toEqual(context().deficits);
    expect(planBatchRepair(ctx, fixture.article, facts).satisfied).toBe(true);
    expect(
      structuralSignature(
        replacementCandidates(ctx, parent('NUMBER').id, 'HOOK', fixture.article, facts).find(
          (c) => c.validation.ok,
        )!.spec,
      ).compositionArchetype,
    ).not.toBe('CHECKLIST');
  });
  it('second stale selection cannot reserve the first replacement grammar', () => {
    const ctx = context(),
      a = parent('NUMBER'),
      b = parent('CHALLENGE'),
      spec = candidate('NUMBER');
    expect(validateReplacement(ctx, b.id, 'HOOK', spec, facts).ok).toBe(true);
    const fresh = afterReplacement(ctx, a.id, spec);
    expect(validateReplacement(fresh, b.id, 'HOOK', spec, facts).ok).toBe(false);
    expect(fresh.identity).not.toBe(ctx.identity);
  });
  it('LAYOUT rejects same geometry and color-only metadata changes', () => {
    const p = parent('NUMBER');
    expect(
      validateReplacement(context(), p.id, 'LAYOUT', { ...p.spec, palette: 'rose' }, facts).ok,
    ).toBe(false);
  });
  it('COPY allows material wording changes in the same composition without worse QA', () => {
    const plan = planBatchRepair(context(), fixture.article, facts);
    let ctx = context();
    for (const r of plan.repairs) ctx = afterReplacement(ctx, r.creativeId, r.spec);
    const p = ctx.active.find((c) => c.spec.templateKey.includes('giant-number'))!;
    const spec = { ...p.spec, headline: 'Set Aside $13.70 Each Day for Your Savings Goal' };
    expect(validateReplacement(ctx, p.id, 'COPY', spec, facts).ok).toBe(true);
    expect(validateReplacement(ctx, p.id, 'COPY', p.spec, facts).ok).toBe(false);
  });
  it('FULL_REWORK requires actual hard-score improvement', () => {
    const p = parent('NUMBER');
    expect(validateReplacement(context(), p.id, 'FULL_REWORK', p.spec, facts).ok).toBe(false);
    expect(validateReplacement(context(), p.id, 'FULL_REWORK', candidate('NUMBER'), facts).ok).toBe(
      true,
    );
  });
  it('empty/missing parent fails safely and bounds search without any provider', () => {
    expect(replacementCandidates(context(), 'missing', 'HOOK', fixture.article, facts)).toEqual([]);
    expect(validateReplacement(context(), 'missing', 'HOOK', candidate('NUMBER'), facts).ok).toBe(
      false,
    );
    expect(
      replacementCandidates(context(), parent('NUMBER').id, 'HOOK', fixture.article, facts).every(
        (c) => c.spec.data.visualMode === 'CODE' && !c.spec.data.backgroundImage,
      ),
    ).toBe(true);
  });
  it('measures deterministic planner/preflight/current comparisons on six creatives', () => {
    const start = performance.now();
    const ctx = context(),
      plan = planBatchRepair(ctx, fixture.article, facts);
    const planMs = performance.now() - start;
    const t = performance.now();
    for (let i = 0; i < 20; i++)
      validateReplacement(ctx, parent('NUMBER').id, 'HOOK', candidate('NUMBER'), facts);
    console.log(
      JSON.stringify({
        planMs,
        preflightWithPoolMs: (performance.now() - t) / 20,
        searchNodes: plan.explored,
      }),
    );
    expect(plan.explored).toBeLessThanOrEqual(3000);
    expect(planMs).toBeLessThan(2000);
  });
});

it('VISUAL cannot pass by relabelling strategy or colors only', () => {
  const ctx = context(),
    p = parent('NUMBER');
  expect(
    validateReplacement(
      ctx,
      p.id,
      'VISUAL',
      { ...p.spec, palette: 'rose', data: { ...p.spec.data, visualStrategy: 'CODE_CHART' } },
      facts,
    ).reasons,
  ).toContain('visual geometry/image unchanged; metadata is not a treatment');
});
it('cannot treat five active members of a six-root batch as repaired', () => {
  const rows = fixture.creatives.map((c) => ({
    ...c,
    generationMeta: { ...c.generationMeta, parentCreativeId: null },
  }));
  rows[0]!.status = 'REJECTED';
  const ctx = buildBatchContext(rows, fixture.article.id);
  expect(ctx.expectedCount).toBe(6);
  expect(ctx.deficits.BATCH_INCOMPLETE).toBe(1);
  expect(planBatchRepair(ctx, fixture.article, facts).satisfied).toBe(false);
});
