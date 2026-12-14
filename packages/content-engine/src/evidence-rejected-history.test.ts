import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import retained from './fixtures/evidence-rejected-history-row41.json';
import { readContentPlan, writeArticleFromPlan } from './content-plan';
import { compileArticleSkeleton } from './article-skeleton';
import { readNarrativeCheckpoint, type NarrativeCheckpoint } from './narrative-writer';
import { designCases } from './fixtures/designed-package';

const copy = () => structuredClone(retained.checkpoint) as unknown as NarrativeCheckpoint;
beforeEach(() => {
  // Replay a retained receipt at its original fresh acquisition time. No
  // provider is allowed to run; future calendar time cannot make this flaky.
  vi.useFakeTimers({
    now: new Date(retained.plan.briefSnapshot.contentPackage.evidencePacket.sealedAt),
  });
});
afterEach(() => vi.useRealTimers());

it('the exact retained 2030-character rejected repair remains readable and resumes only to the offline sentinel', async () => {
  const plan = readContentPlan(retained.plan),
    checkpoint = copy(),
    before = JSON.stringify(checkpoint);
  expect(checkpoint.rejected!['section-0']![0]).toHaveLength(2030);
  expect(readNarrativeCheckpoint(checkpoint, plan)).toEqual(checkpoint);
  expect(JSON.stringify(checkpoint)).toBe(before);
  let sentinelCalls = 0;
  const refuse = async () => {
    sentinelCalls++;
    throw Error('OFFLINE_SENTINEL: provider calls forbidden');
  };
  const provider: TextGenerationProvider = {
    name: 'offline-sentinel',
    configured: true,
    generateText: refuse,
    generateStructured: refuse,
  };
  await expect(writeArticleFromPlan(provider, plan, { checkpoint })).rejects.toThrow(
    'OFFLINE_SENTINEL',
  );
  expect(sentinelCalls).toBe(1);
  expect(JSON.stringify(checkpoint)).toBe(before);
  expect(readContentPlan(retained.plan)).toEqual(plan);
});

it.each(['opening', 'section-0'])(
  'evidence rejected %s copy accepts its exact sealed slot budget and rejects overflow',
  (id) => {
    const plan = readContentPlan(retained.plan),
      limit = compileArticleSkeleton(plan).slots.find((s) => s.id === id)!.maxCharacters,
      checkpoint = copy();
    expect(limit).toBe(id === 'opening' ? 650 : 2100);
    checkpoint.rejected![id] = ['x'.repeat(limit)];
    expect(readNarrativeCheckpoint(checkpoint, plan).rejected![id]![0]).toHaveLength(limit);
    checkpoint.rejected![id] = ['x'.repeat(limit + 1)];
    expect(() => readNarrativeCheckpoint(checkpoint, plan)).toThrow();
  },
);

it('contextual history capacity preserves unknown-slot, stale identity and history-count rejection', () => {
  const plan = readContentPlan(retained.plan);
  for (const mutate of [
    (checkpoint: NarrativeCheckpoint) => {
      checkpoint.rejected!['foreign-section'] = ['Unknown paragraph'];
    },
    (checkpoint: NarrativeCheckpoint) => {
      checkpoint.skeletonId = 'f'.repeat(64);
    },
    (checkpoint: NarrativeCheckpoint) => {
      checkpoint.planIdentity = 'f'.repeat(64);
    },
    (checkpoint: NarrativeCheckpoint) => {
      checkpoint.rejected!['section-0'] = Array(4).fill('Rejected copy');
    },
  ]) {
    const checkpoint = copy();
    mutate(checkpoint);
    expect(() => readNarrativeCheckpoint(checkpoint, plan)).toThrow();
  }
});

it('historical non-evidence checkpoints keep the 1800-character history boundary', () => {
  const { plan } = designCases.worksheet(),
    skeleton = compileArticleSkeleton(plan),
    id = skeleton.slots.find((s) => s.sectionIndex !== null)!.id;
  const checkpoint: NarrativeCheckpoint = {
    version: skeleton.version.replace(
      'article-skeleton',
      'narrative-checkpoint',
    ) as NarrativeCheckpoint['version'],
    skeletonId: skeleton.id,
    planIdentity: skeleton.planIdentity,
    valid: {},
    rejected: { [id]: ['x'.repeat(1800)] },
    attempts: {},
    failed: {},
    calls: [],
  };
  expect(readNarrativeCheckpoint(checkpoint, plan)).toEqual(checkpoint);
  checkpoint.rejected![id] = ['x'.repeat(1801)];
  expect(() => readNarrativeCheckpoint(checkpoint, plan)).toThrow('1800');
});
