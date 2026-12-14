import { expect, it } from 'vitest';
import incident from './fixtures/development-plain13-unit-repetition.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { reviewNarrativeBatch } from './narrative-slots';
import { proseUnitRepetitionIssues } from './prose-unit-repetition';
import { plainSlotNarrativePrompt } from './narrative-prompt';
function fixture() {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@15';
  const c = {
    ...old.owner,
    topicTitle: old.topicTitle,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, old.readerPromise!),
    internalLinks: old.internalLinks,
  };
  const catalog = buildPlanningCatalog(c, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
}
it('rejects the exact machine-clean development repetition without changing its retained seal or accepted main', () => {
  const before = JSON.stringify(incident.plan),
    old = readContentPlan(incident.plan),
    p = fixture(),
    s = compileArticleSkeleton(p);
  for (const section of [0, 2]) {
    const main = incident.prose[`section-${section}.main` as keyof typeof incident.prose],
      context = incident.prose[`section-${section}.context` as keyof typeof incident.prose];
    expect(proseUnitRepetitionIssues(main.join(' '), context.join(' '), old)).toEqual([]);
    expect(proseUnitRepetitionIssues(main.join(' '), context.join(' '), p)).not.toEqual([]);
    const id = `section-${section}.context`,
      kept = { [`section-${section}.main`]: main };
    const r = reviewNarrativeBatch(
      { slots: [{ id, paragraphs: context }] },
      [s.slots.find((x) => x.id === id)!],
      p,
      kept,
    );
    expect(r.valid[id]).toBeUndefined();
    expect(r.failed[id]!.boundary).toBe('NARRATIVE');
    expect(kept[`section-${section}.main`]).toEqual(main);
  }
  expect(JSON.stringify(incident.plan)).toBe(before);
});
it('permits new context using the same source term and does not confuse negation with an identical request', () => {
  const p = fixture();
  const main =
    'If you have a contribution record, locate the label wording and check which entry it describes. Keep that wording beside your own copy.';
  expect(
    proseUnitRepetitionIssues(
      main,
      'Ask the person receiving your copy which part of the context they need explained. If they want the date of your conversation, record the date you actually used.',
      p,
    ),
  ).toEqual([]);
  expect(
    proseUnitRepetitionIssues(
      'Ask the person who supplied this unclear record which term they intended.',
      'Do not ask that person to guess an unknown contribution amount. Ask where an existing copy of the record may be found.',
      p,
    ),
  ).toEqual([]);
});
it('allocates one writing operation to each short unit instead of contradictory whole-paragraph instructions', () => {
  const p = fixture(),
    s = compileArticleSkeleton(p);
  const main = s.slots.find((x) => x.id === 'section-0.main')!,
    context = s.slots.find((x) => x.id === 'section-0.context')!;
  const a = plainSlotNarrativePrompt(p, 0, main.prosePart),
    b = plainSlotNarrativePrompt(p, 0, context.prosePart);
  expect(a).toContain('Leave clarification questions');
  expect(a).not.toContain('a precise question to ask when it is unclear');
  expect(b).toContain('Ask one precise clarification question');
  expect(b).not.toContain('a place to locate information');
  expect(main.readerOperation).not.toEqual(context.readerOperation);
  expect(plainSlotNarrativePrompt(p, null)).toContain('one complete sentence');
});
