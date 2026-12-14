import { normalizeExactHeading } from './plain-text-representation';
import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { designCases } from './fixtures/designed-package';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
import { narrativeQualityIssues } from './narrative-quality';
function fixture(plain = true) {
  const f = designCases.worksheet();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  if (plain) f.context.brief.contentPackage!.narrativeOutput = 'plain-slot@1';
  const c = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
const opening =
  'You are preparing a written household handoff and want the payment information beside you while you discuss the arrangement.';
const detail =
  'If you have a receipt for the relevant expense, you can keep it beside your record and locate the description before entering the information. Check any unclear detail against that receipt.';
function provider(
  text: (r: TextGenerationRequest) => string,
  review: (r: TextGenerationRequest) => unknown = () => ({ issues: [null] }),
): TextGenerationProvider {
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  return {
    name: 'fixture',
    configured: true,
    generateText: async (r) => ({ data: text(r), meta: meta(r) }),
    generateStructured: async (r) => ({ data: review(r) as never, meta: meta(r) }),
  };
}
it('plain prose is requested for one code-owned slot, source-reviewed and resumed without duplicate spend', async () => {
  const p = fixture(),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const result = await generateSkeletonNarrative(
    provider(
      (r) => {
        writes.push(r);
        return writes.length === 1 ? opening : detail;
      },
      (r) => {
        reviews.push(r);
        return { issues: [null] };
      },
    ),
    p,
  );
  expect(writes).toHaveLength(2);
  expect(writes.every((r) => (r.variables!.slots as unknown[]).length === 1 && !r.schemaHint)).toBe(
    true,
  );
  expect(writes[0]!.system).toContain('prose only: no JSON');
  expect(reviews.every((r) => r.promptVersion === 'article-source-review@5')).toBe(true);
  expect(
    result.checkpoint.calls
      .filter((c) => !c.kind)
      .every((c) => c.textReturned && c.jsonParsed === undefined),
  ).toBe(true);
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  const noSpend = provider(() => {
    throw Error('duplicate spend');
  });
  expect(
    (await generateSkeletonNarrative(noSpend, p, { checkpoint: result.checkpoint })).narrative,
  ).toEqual(result.narrative);
  expect(() => readNarrativeCheckpoint(result.checkpoint, fixture(false))).toThrow(/stale/);
});
it('a source rejection retries only that plain paragraph and preserves the accepted opening', async () => {
  const p = fixture();
  let writes = 0,
    reviews = 0;
  const result = await generateSkeletonNarrative(
    provider(
      () =>
        ++writes === 1
          ? opening
          : writes === 2
            ? detail
            : detail + ' Keep the description beside the entry you make.',
      () =>
        ++reviews === 2
          ? {
              issues: [
                {
                  kind: 'UNSUPPORTED_CLAIM',
                  quote: 'receipt',
                  reason: 'Fixture quote identifies a missing factual source boundary.',
                },
              ],
            }
          : { issues: [null] },
    ),
    p,
  );
  expect(result.narrative.opening).toEqual([opening]);
  expect(result.checkpoint.attempts).toEqual({ opening: 1, 'section-0': 2 });
  expect(writes).toBe(3);
});
it('pending source review survives crash without rewriting the returned plain paragraph', async () => {
  const p = fixture();
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(
      provider(
        () => opening,
        () => {
          throw Error('review disconnected');
        },
      ),
      p,
      {
        onCheckpoint: async (s) => {
          saved = s;
        },
      },
    ),
  ).rejects.toThrow('review disconnected');
  expect(saved!.pendingReview!.opening).toEqual([opening]);
  let writes = 0;
  const resumed = await generateSkeletonNarrative(
    provider(() => {
      writes++;
      return detail;
    }),
    p,
    { checkpoint: saved },
  );
  expect(writes).toBe(1);
  expect(resumed.narrative.opening).toEqual([opening]);
});
it('returned JSON and multi-paragraph wrappers cannot be hidden as plain copy', async () => {
  const p = fixture();
  await expect(
    generateSkeletonNarrative(
      provider(() => JSON.stringify({ prose: [opening] })),
      p,
    ),
  ).rejects.toThrow(/exhausted/);
});
it('fresh source-boundary padding fails assembled QA without changing old sealed guidance', () => {
  const plain = fixture(),
    old = fixture(false);
  expect(compileArticleSkeleton(plain).reviewContract!.promptVersion).toBe(
    'article-source-review@5',
  );
  expect(compileArticleSkeleton(old).reviewContract!.promptVersion).toBe('article-source-review@4');
  for (const text of [
    'The printed rows do not limit how many transactions you record.',
    'Your personal copy is yours to extend if you need more space.',
    'The tracker does not verify the entries against an outside source.',
    'Keep the all and every qualifiers intact when following the list.',
  ])
    expect(narrativeQualityIssues([{ type: 'paragraph', text }], plain)).not.toEqual([]);
  expect(narrativeQualityIssues([{ type: 'paragraph', text: detail }], plain)).toEqual([]);
});
it.each(['plain-slot@2', 'plain-slot@3', 'plain-slot@4'] as const)(
  '%s removes quantities from the writing view while the critic retains exact source evidence',
  async (output) => {
    const f = designCases.tracker();
    f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
    f.context.brief.contentPackage!.narrativeOutput = output;
    const c = buildPlanningCatalog(f.context, 7);
    const p = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    });
    const sourceBefore = JSON.stringify(p.objects);
    const writes: TextGenerationRequest[] = [],
      reviews: TextGenerationRequest[] = [];
    const result = await generateSkeletonNarrative(
      provider(
        (r) => {
          writes.push(r);
          return writes.length === 1 ? opening : detail;
        },
        (r) => {
          reviews.push(r);
          return { issues: [null] };
        },
      ),
      p,
    );
    expect(writes.every((r) => r.promptVersion === `article-narrative-${output}`)).toBe(true);
    const view = JSON.parse(writes[0]!.prompt);
    expect(view.requestedParagraph).toBeDefined();
    expect(view.requestedSlots).toBeUndefined();
    expect(view.preservedNarrative).toBeUndefined();
    if (output === 'plain-slot@4') expect(view.canonicalSources).toEqual([]);
    else expect(JSON.stringify(view.canonicalSources[0].block)).not.toMatch(/\d/);
    if (output !== 'plain-slot@4')
      expect(writes[0]!.system).toContain('must never appear in your output');
    else expect(writes[0]!.system).toContain('Source members are withheld deliberately');
    expect(JSON.stringify(JSON.parse(reviews[0]!.prompt).canonicalSources[0].block)).toMatch(/\d/);
    expect(JSON.stringify(p.objects)).toBe(sourceBefore);
    expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
    if (output === 'plain-slot@3' || output === 'plain-slot@4') {
      expect(
        reviews.every(
          (r) =>
            r.promptVersion ===
            (output === 'plain-slot@4' ? 'article-source-review@7' : 'article-source-review@6'),
        ),
      ).toBe(true);
      const focused = compileArticleSkeleton(p).slots.find((s) => s.sourceFocus)!;
      expect(focused.sourceFocus!.objectId).toBe(p.objects[0]!.id);
      expect(JSON.parse(writes[1]!.prompt).requestedParagraph.sourceFocus).toEqual(
        focused.sourceFocus,
      );
      expect(JSON.parse(reviews[1]!.prompt).candidates[0].sourceFocus).toEqual(focused.sourceFocus);
      const forged = structuredClone(result.checkpoint);
      forged.calls.find((c) => c.kind)!.meta!.promptVersion = 'article-source-review@5';
      expect(() => readNarrativeCheckpoint(forged, p)).toThrow('inconsistent');
    }
    if (output === 'plain-slot@2')
      expect(compileArticleSkeleton(p).slots.every((s) => !s.sourceFocus)).toBe(true);
    expect(compileArticleSkeleton(p).reviewContract).toMatchObject({
      narrativeOutput: output,
      writerPromptVersion: `article-narrative-${output}`,
    });
  },
);

it.each([
  'plain-slot@5',
  'plain-slot@6',
  'plain-slot@7',
  'plain-slot@8',
  'plain-slot@9',
  'plain-slot@10',
  'plain-slot@11',
  'plain-slot@12',
] as const)(
  '%s exact code-heading normalization preserves paid raw copy and requires a fresh checkpoint representation',
  async (output) => {
    const f = designCases.worksheet();
    f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
    f.context.brief.contentPackage!.narrativeOutput = output;
    const c = buildPlanningCatalog(f.context, 7);
    const p = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    });
    const skeleton = compileArticleSkeleton(p);
    const heading = skeleton.sections[0]!.heading;
    let writes = 0;
    const requests: TextGenerationRequest[] = [];
    const raw = heading + '\n\n' + detail;
    const result = await generateSkeletonNarrative(
      provider((r) => {
        requests.push(r);
        return ++writes === 1 ? opening : raw;
      }),
      p,
    );
    expect(writes).toBe(2);
    if (output === 'plain-slot@11' || output === 'plain-slot@12') {
      const openingView = JSON.parse(requests[0]!.prompt).requestedParagraph.sourceUseContext;
      expect(Object.keys(openingView)).toEqual(['mode']);
      const beforeView = JSON.parse(requests[1]!.prompt).requestedParagraph.sourceUseContext;
      expect(beforeView.fieldLabels).toBeDefined();
      expect(beforeView.fieldRoles).toBeUndefined();
      expect(beforeView.readerOperation).toBeUndefined();
    }
    expect(result.narrative['section-0']).toEqual([detail]);
    expect(result.checkpoint.calls.filter((c) => !c.kind).map((c) => c.rawText)).toEqual([
      opening,
      raw,
    ]);
    expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
    expect(
      result.checkpoint.calls
        .filter((call) => call.kind)
        .every(
          (call) =>
            call.meta!.promptVersion ===
            (output === 'plain-slot@11' || output === 'plain-slot@12'
              ? 'article-source-review@14'
              : output === 'plain-slot@10'
                ? 'article-source-review@13'
                : output === 'plain-slot@9'
                  ? 'article-source-review@12'
                  : output === 'plain-slot@8'
                    ? 'article-source-review@11'
                    : output === 'plain-slot@7'
                      ? 'article-source-review@10'
                      : output === 'plain-slot@6'
                        ? 'article-source-review@9'
                        : 'article-source-review@8'),
        ),
    ).toBe(true);
    const staleReview = structuredClone(result.checkpoint);
    staleReview.calls.find((call) => call.kind)!.meta!.promptVersion = 'article-source-review@7';
    expect(() => readNarrativeCheckpoint(staleReview, p)).toThrow(/inconsistent/);
    const forged = structuredClone(result.checkpoint);
    delete forged.calls[0]!.rawText;
    expect(() => readNarrativeCheckpoint(forged, p)).toThrow(/inconsistent/);
    await generateSkeletonNarrative(
      provider(() => {
        throw Error('duplicate spend');
      }),
      p,
      { checkpoint: result.checkpoint },
    );
  },
);
it('representation normalization never strips another heading, joins paragraphs, removes punctuation or parses markup', () => {
  const heading = 'Prepare your information';
  for (const raw of [
    'Other heading\n\n' + detail,
    heading + '\n\n' + detail + '\n\n' + opening,
    '# ' + heading + '\n\n' + detail,
    heading + ': ' + detail,
    heading + '\n' + detail,
  ])
    expect(normalizeExactHeading(raw, heading)).toBe(raw);
  expect(normalizeExactHeading(heading + '\n\n' + detail, heading)).toBe(detail);
  expect(normalizeExactHeading(heading + '\n\n' + detail, null)).toBe(heading + '\n\n' + detail);
});
