import { expect, it } from 'vitest';
import { project } from '@budgettrellis/config';
import { buildPackageBriefPrompt } from './package-brief-prompt';
import { briefOutputContract, briefOutputSchema } from './contracts';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { designedPackage, designCases } from './fixtures/designed-package';
import { derivePackageReaderPromise } from './reader-promise';
import type { BriefVariables } from './prompts';
import { compileSemanticClaims } from './semantic-claims';
import {
  assembleSourceBrief,
  semanticSourcePlanningOutputSchema,
  renderSemanticMemberContext,
} from './source-planning';

function fixture() {
  const f = designedPackage(
    {
      title: '3 Records for a Shared Appliance Purchase Conversation',
      pinterestIntent: 'COUNTED_LIST',
    },
    {
      type: 'list',
      ordered: false,
      items: [
        'Appliance price quote record',
        'Purchase date and receipt copy',
        'Maintenance and warranty history record',
      ],
    },
  );
  const vars: BriefVariables = {
    semanticClaims: 'semantic-claims@1',
    readerPromise: f.promise,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: f.context.topicTitle,
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'COUNTED_LIST',
    internalLinks: [],
  };
  const source = f.context.brief.contentPackage!.centralSource!.block;
  if (source.type !== 'list') throw Error('fixture');
  const raw = {
    centralUtilityName: '3 Appliance Purchase Conversation Records',
    centralSource: source,
    memberContext: source.items.map((member) => ({
      member,
      kind: 'CHECK_PERSONAL_INFORMATION' as const,
      focus: member,
    })),
  };
  return { f, vars, raw };
}

it('compiler-generated personal inquiries seal and rebuild through the ordinary source lifecycle', () => {
  const { f, vars, raw } = fixture();
  raw.memberContext[1]!.focus = 'Purchase date';
  const brief = briefOutputSchema.parse(assembleSourceBrief(raw, vars));
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  expect(brief.contentPackage!.semanticContext).toEqual({
    version: 'semantic-context@1',
    inputs: { topicTitle: f.promise.topicSnapshot.title, notes: f.promise.topicSnapshot.notes },
    entries: raw.memberContext,
  });
  const graph = compileSemanticClaims(brief);
  expect(graph.claims.some((c) => c.modality === 'PERSONAL_OPTIONAL')).toBe(true);
  const context = { ...f.context, brief };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.objects[0]!.block).toEqual(raw.centralSource);
  const support = plan.objects[1]!.block;
  if (support.type !== 'table') throw Error('fixture');
  expect(support.rows[1]).toEqual([
    'Purchase date and receipt copy',
    'If useful to you, check what information you personally have about Purchase date.',
  ]);
  expect(support.rows.flat().join(' ')).not.toContain('who contributed');
  expect(buildPlanningCatalog({ ...context, brief: plan.briefSnapshot }, 7).entries).toEqual(
    catalog.entries,
  );
  const forged = structuredClone(plan);
  if (forged.objects[1]!.block.type !== 'table') throw Error('fixture');
  forged.objects[1]!.block.rows[1]![1] = 'The receipt proves who paid.';
  expect(() => readContentPlan(forged)).toThrow();
  const foreign = structuredClone(plan);
  foreign.owner.articleId = 'foreign';
  expect(() => readContentPlan(foreign)).toThrow();
});

it('the retained invented relation and frequency cannot enter through a free detail or new focus', () => {
  const { vars, raw } = fixture();
  for (const detail of [
    'If the receipt shows the amount paid and purchase date, it clarifies who contributed what',
    'Receipts are often filed separately',
    'The bank statement shows the amount earmarked for the goal',
  ]) {
    const changed = structuredClone(raw);
    Object.assign(changed.memberContext[1]!, { detail });
    expect(() => assembleSourceBrief(changed, vars)).toThrow();
    delete (changed.memberContext[1] as Record<string, unknown>).detail;
    changed.memberContext[1]!.focus = detail;
    expect(() => assembleSourceBrief(changed, vars)).toThrow();
  }
  const oldShape = {
    ...raw,
    memberContext: raw.memberContext.map(({ member }) => ({ member, detail: 'A factual claim.' })),
  };
  expect(semanticSourcePlanningOutputSchema.safeParse(oldShape).success).toBe(false);
  const shortRelation = structuredClone(raw);
  shortRelation.memberContext[1]!.focus = 'Receipt identifies payer';
  expect(() => assembleSourceBrief(shortRelation, vars)).toThrow(/exact span/);
});

it('missing, foreign, reordered and partial-token sources cannot acquire personal bindings', () => {
  const { vars, raw } = fixture();
  for (const mutate of [
    (r: typeof raw) => r.memberContext.pop(),
    (r: typeof raw) => r.memberContext.reverse(),
    (r: typeof raw) => (r.memberContext[1]!.member = 'Foreign receipt record'),
    (r: typeof raw) => (r.memberContext[1]!.focus = 'paid'),
    (r: typeof raw) => (r.memberContext[1]!.focus = 'ceipt'),
  ]) {
    const changed = structuredClone(raw);
    mutate(changed);
    expect(() => assembleSourceBrief(changed, vars)).toThrow();
  }
});

it('optional category examples quote retained inputs and cannot manufacture content or capabilities', () => {
  const f = designCases.categories();
  const source = f.context.brief.contentPackage!.centralSource!.block;
  if (source.type !== 'list') throw Error('fixture');
  const promise = derivePackageReaderPromise({
    ...f.promise.topicSnapshot,
    notes: 'Personal examples: dish soap; washing powder.',
  });
  expect(
    renderSemanticMemberContext(
      {
        member: source.items[0]!,
        kind: 'PERSONAL_EXAMPLES',
        examples: [{ value: 'dish soap', source: 'NOTES' }],
      },
      source.items,
      promise,
    ),
  ).toBe('Optional examples for your own grouping: dish soap.');
  expect(() =>
    renderSemanticMemberContext(
      {
        member: source.items[0]!,
        kind: 'PERSONAL_EXAMPLES',
        examples: [{ value: 'The spreadsheet automatically totals costs', source: 'NOTES' }],
      },
      source.items,
      promise,
    ),
  ).toThrow(/exact retained/);
  for (const examples of [
    [{ value: 'dish soap', source: 'TOPIC' as const }],
    [{ value: 'dish soap', source: 'CENTRAL_MEMBER' as const, memberIndex: 999 }],
    [{ value: 'dish soap', source: 'NOTES' as const, memberIndex: 0 }],
    [
      { value: 'dish soap', source: 'NOTES' as const },
      { value: 'dish soap', source: 'NOTES' as const },
    ],
  ])
    expect(() =>
      renderSemanticMemberContext(
        { member: source.items[0]!, kind: 'PERSONAL_EXAMPLES', examples },
        source.items,
        promise,
      ),
    ).toThrow();
});

it('the new prompt offers typed personal operations while the legacy response contract and seals stay unchanged', () => {
  const { f, vars, raw } = fixture();
  const prompt = buildPackageBriefPrompt(project, vars, briefOutputContract);
  expect(prompt.promptVersion).toBe('brief-semantic-source-design@1');
  expect(prompt.prompt).toContain('Never return detail or any free explanatory assertion');
  expect(JSON.stringify(prompt.schemaHint)).not.toContain('"detail"');
  const legacyVars = { ...vars, semanticClaims: undefined };
  const legacyPrompt = buildPackageBriefPrompt(project, legacyVars, briefOutputContract);
  expect(legacyPrompt.promptVersion).toBe('brief-source-design@24');
  expect(JSON.stringify(legacyPrompt.schemaHint)).toContain('"detail"');
  const legacyRaw = {
    ...raw,
    memberContext: raw.memberContext.map(({ member }) => ({
      member,
      detail: 'Reader-owned supporting copy retained under its historical contract.',
    })),
  };
  const legacyBrief = briefOutputSchema.parse(assembleSourceBrief(legacyRaw, legacyVars));
  expect(legacyBrief.contentPackage!.secondarySources![0]!.block).toMatchObject({
    caption: 'Optional examples and uses for the complete named set.',
    rows: legacyRaw.memberContext.map(({ member, detail }) => [member, detail]),
  });
  expect(readContentPlan(f.plan)).toEqual(f.plan);
});

it('a byte-valid legacy source cannot acquire new semantic authority without positive typed proof', () => {
  const { f, vars, raw } = fixture();
  const legacyRaw = {
    ...raw,
    memberContext: raw.memberContext.map(({ member }, i) => ({
      member,
      detail:
        i === 1
          ? 'If the receipt shows the amount paid and purchase date, it clarifies who contributed what'
          : 'If entries are present, use them as context for your own conversation.',
    })),
  };
  const brief = briefOutputSchema.parse(
    assembleSourceBrief(legacyRaw, { ...vars, semanticClaims: undefined }),
  );
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const context = { ...f.context, brief };
  const catalog = buildPlanningCatalog(context, 7);
  const legacyPlan = compilePlanSelection(
    { objectIds: catalog.entries.map((e) => e.id) },
    context,
    {
      catalogSemantics: 7,
    },
  );
  expect(readContentPlan(legacyPlan)).toEqual(legacyPlan);
  expect(() => compileSemanticClaims(legacyPlan.briefSnapshot)).toThrow(
    /typed personal-context proof/,
  );
  const fresh = briefOutputSchema.parse(assembleSourceBrief(raw, vars));
  const forged = structuredClone(fresh);
  const block = forged.contentPackage!.secondarySources![0]!.block;
  if (block.type !== 'table') throw Error('fixture');
  block.rows[1]![1] = legacyRaw.memberContext[1]!.detail;
  expect(() => compileSemanticClaims(forged)).toThrow(/complete typed context compiler/);
  const changed = structuredClone(fresh);
  const entry = changed.contentPackage!.semanticContext!.entries[1]!;
  if (entry.kind === 'PERSONAL_EXAMPLES') throw Error('fixture');
  entry.kind = 'NOTE_PERSONAL_CONTEXT';
  expect(() => compileSemanticClaims(changed)).toThrow(/complete typed context compiler/);
});
