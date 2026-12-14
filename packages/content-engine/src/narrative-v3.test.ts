import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { designCases } from './fixtures/designed-package';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
function plan() {
  const f = designCases.worksheet();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const c = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
const opening =
  'Bring your existing records and identify the information you still need to verify.';
const paragraph =
  'Use the field labels to record your own information, leaving unresolved entries for a later check against the original record.';
function provider(fn: (req: TextGenerationRequest) => unknown) {
  return {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('unused');
    },
    generateStructured: async (req: TextGenerationRequest) => ({
      data: fn(req),
      meta: {
        provider: 'fixture',
        model: 'fixture',
        promptVersion: req.promptVersion,
        timestamp: 'now',
      },
    }),
  } as TextGenerationProvider;
}
it('quoted source violation repairs only its paragraph and retains a review receipt across resume', async () => {
  const p = plan(),
    reqs: TextGenerationRequest[] = [];
  const result = await generateSkeletonNarrative(
    provider((req) => {
      reqs.push(req);
      if (req.task === 'article.source-review') {
        expect(req.system).toMatch(/JSON/i);
        expect(req.system).toContain('their own personal copy of a blank form');
        const prompt = JSON.parse(req.prompt);
        expect(prompt.responseShape.issues).toHaveLength(prompt.candidates.length);
        expect(
          prompt.candidates.map((c: { responsePosition: number }) => c.responsePosition),
        ).toEqual(prompt.candidates.map((_: unknown, i: number) => i));
      }
      if (req.task === 'article.source-review')
        return {
          issues:
            reqs.length === 2
              ? [
                  null,
                  {
                    kind: 'UNSUPPORTED_CLAIM',
                    quote: 'Use the field labels',
                    reason: 'Fixture reviewer identifies an unsupported source claim.',
                  },
                ]
              : [null],
        };
      return {
        prose:
          reqs.length === 1
            ? [opening, paragraph]
            : [paragraph + ' You can check an unresolved entry against your own records.'],
      };
    }),
    p,
  );
  expect(reqs.map((r) => r.task)).toEqual([
    'article.from-plan',
    'article.source-review',
    'article.from-plan',
    'article.source-review',
  ]);
  expect(reqs[2]!.variables!.slots).toHaveLength(1);
  expect(result.narrative.opening).toEqual([opening]);
  expect(result.checkpoint.attempts).toEqual({ opening: 1, 'section-0': 2 });
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  const resumed = await generateSkeletonNarrative(
    provider(() => {
      throw Error('duplicate spend');
    }),
    p,
    { checkpoint: result.checkpoint },
  );
  expect(resumed.narrative).toEqual(result.narrative);
  const forged = structuredClone(result.checkpoint);
  forged.calls = forged.calls.filter((c) => !c.kind);
  expect(() => readNarrativeCheckpoint(forged, p)).toThrow();
});
it('a malformed reviewer retries the verdict without rewriting successful prose', async () => {
  const p = plan();
  let writes = 0,
    reviews = 0;
  const result = await generateSkeletonNarrative(
    provider((req) => {
      if (req.task === 'article.from-plan') {
        writes++;
        return { prose: [opening, paragraph] };
      }
      reviews++;
      return {
        issues:
          reviews === 1
            ? [
                null,
                {
                  kind: 'SOURCE_SCOPE',
                  quote: 'absent quote',
                  reason: 'This quote is not in the proposed narrative.',
                },
              ]
            : [null, null],
      };
    }),
    p,
  );
  expect(writes).toBe(1);
  expect(reviews).toBe(2);
  expect(result.checkpoint.calls.map((c) => c.status)).toEqual(['RETURNED', 'FAILED', 'RETURNED']);
});
it('pending written copy resumes review after checkpoint interruption without a second write', async () => {
  const p = plan();
  let pending: NarrativeCheckpoint | undefined,
    writes = 0;
  await expect(
    generateSkeletonNarrative(
      provider(() => {
        writes++;
        return { prose: [opening, paragraph] };
      }),
      p,
      {
        onCheckpoint: async (cp) => {
          if (cp.pendingReview) {
            pending = cp;
            throw Error('lease interrupted');
          }
        },
      },
    ),
  ).rejects.toThrow('lease interrupted');
  expect(writes).toBe(1);
  expect(pending).toBeDefined();
  const result = await generateSkeletonNarrative(
    provider((req) => {
      expect(req.task).toBe('article.source-review');
      return { issues: [null, null] };
    }),
    p,
    { checkpoint: pending },
  );
  expect(result.narrative.opening).toEqual([opening]);
  expect(result.checkpoint.attempts.opening).toBe(1);
});
it('unresolved review refuses duplicate spend and exhausted malformed reviews remain exhausted on resume', async () => {
  const p = plan();
  let cp: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(
      provider((req) =>
        req.task === 'article.from-plan' ? { prose: [opening, paragraph] } : { issues: [] },
      ),
      p,
      {
        onCheckpoint: async (state) => {
          cp = state;
        },
      },
    ),
  ).rejects.toThrow('source-review schema recovery exhausted');
  await expect(
    generateSkeletonNarrative(
      provider(() => {
        throw Error('duplicate spend');
      }),
      p,
      { checkpoint: cp },
    ),
  ).rejects.toThrow('source-review schema recovery exhausted');
  const unresolved = structuredClone(cp!);
  unresolved.calls[unresolved.calls.length - 1]! = {
    ...unresolved.calls.at(-1)!,
    status: 'IN_FLIGHT',
    meta: undefined,
    jsonParsed: undefined,
  };
  await expect(
    generateSkeletonNarrative(
      provider(() => {
        throw Error('duplicate spend');
      }),
      p,
      { checkpoint: unresolved },
    ),
  ).rejects.toThrow('outcome is unresolved');
});

it('returned source-review receipt survives interruption before admission without paid re-review', async () => {
  const p = plan();
  let saved: NarrativeCheckpoint | undefined,
    calls = 0;
  await expect(
    generateSkeletonNarrative(
      provider((req) => {
        calls++;
        return req.task === 'article.source-review'
          ? { issues: [null, null] }
          : { prose: [opening, paragraph] };
      }),
      p,
      {
        onCheckpoint: async (cp) => {
          if (cp.calls.at(-1)?.kind && cp.calls.at(-1)?.status === 'RETURNED') {
            saved = cp;
            throw Error('interrupted after review receipt');
          }
        },
      },
    ),
  ).rejects.toThrow('interrupted after review receipt');
  expect(calls).toBe(2);
  const resumed = await generateSkeletonNarrative(
    provider(() => {
      throw Error('duplicate paid call');
    }),
    p,
    { checkpoint: saved },
  );
  expect(resumed.narrative.opening).toEqual([opening]);
  expect(resumed.checkpoint.calls).toHaveLength(2);
});

it('a schema repair followed by a semantic repair has one final bounded local write in the new contract', async () => {
  const p = plan();
  let writes = 0,
    reviews = 0;
  const result = await generateSkeletonNarrative(
    provider((req) => {
      if (req.task === 'article.from-plan') {
        writes++;
        return writes === 1
          ? { prose: [] }
          : {
              prose:
                writes === 2
                  ? [opening, paragraph]
                  : [paragraph + ' You can verify the missing information in your own records.'],
            };
      }
      reviews++;
      return {
        issues:
          reviews === 1
            ? [
                null,
                {
                  kind: 'UNSUPPORTED_CLAIM',
                  quote: 'Use the field labels',
                  reason: 'The fixture detects a source claim after a schema repair.',
                },
              ]
            : [null],
      };
    }),
    p,
  );
  expect(writes).toBe(3);
  expect(reviews).toBe(2);
  expect(result.checkpoint.attempts).toEqual({ opening: 2, 'section-0': 3 });
  await generateSkeletonNarrative(
    provider(() => {
      throw Error('duplicate spend');
    }),
    p,
    { checkpoint: result.checkpoint },
  );
});

it('the new contract stops after exactly three lifetime writes and never resets the bound on resume', async () => {
  const p = plan();
  let calls = 0,
    saved: NarrativeCheckpoint | undefined;
  const bad = provider(() => {
    calls++;
    return { prose: [] };
  });
  await expect(
    generateSkeletonNarrative(bad, p, {
      onCheckpoint: async (cp) => {
        saved = cp;
      },
    }),
  ).rejects.toThrow('recovery exhausted');
  expect(calls).toBe(3);
  await expect(generateSkeletonNarrative(bad, p, { checkpoint: saved })).rejects.toThrow(
    'recovery exhausted',
  );
  expect(calls).toBe(3);
});
