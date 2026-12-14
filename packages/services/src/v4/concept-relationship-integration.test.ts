import { describe, expect, it, vi } from 'vitest';
import {
  buildFactSheet,
  CONCEPT_LIBRARY,
  conceptFromSeed,
  creativeHash,
  structuralSignature,
  evaluateBatchDiversity,
} from '@budgettrellis/creative-engine';
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({ creative: { findMany: async () => [] } }),
  Prisma: {},
}));
vi.mock('./settings', () => ({
  getV4Policy: async () => ({ conceptDirector: { enabled: false } }),
}));
vi.mock('./requests', () => ({ creativeAiRequest: vi.fn() }));
import {
  conceptCandidate,
  planV43ConceptBatch,
  renderV43ConceptCohort,
  type ConceptCandidate,
} from './concept-planning';

import { findConceptRenderDuplicates } from './batch';

const facts = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
function relational(): ConceptCandidate {
  for (const seed of CONCEPT_LIBRARY) {
    const candidate = conceptCandidate(
      conceptFromSeed(seed, 'integration'),
      facts,
      'integration',
      'DETERMINISTIC',
    );
    if (candidate.spec.data.relationshipScene) return candidate;
  }
  throw new Error('No eligible relational candidate in the production library');
}
const passing = (name: string) => ({
  png: Buffer.from(name),
  qa: { passed: true, issues: [], perceptual: { dHash: '0000000000000000' } },
});

describe('relational candidate integration and bounded legacy fallback', () => {
  it('selects an eligible scene before computing its structural fingerprint', () => {
    const candidate = relational();
    const signature = structuralSignature(candidate.spec);
    expect(candidate.structuralSignature).toBe(signature.signatureHash);
    expect(candidate.fingerprint.structuralSignature).toBe(signature.signatureHash);
    expect(candidate.fingerprint.compositionArchetype).toBe(signature.compositionArchetype);
    expect(signature.compositionArchetype).toMatch(/^RELATIONAL_/);
    const legacy = conceptCandidate(candidate.concept, facts, 'integration', 'DETERMINISTIC', {
      compiler: 'legacy',
    });
    expect(legacy.spec.data.relationshipScene).toBeUndefined();
    expect(legacy.structuralSignature).not.toBe(candidate.structuralSignature);
  });

  it('includes fallback content identities in the bounded duplicate lookup', async () => {
    const plan = await planV43ConceptBatch({
      articleId: 'article',
      projectId: 'project',
      article: { title: 'Save $5,000 in a year', content: { blocks: [] } },
      count: 6,
      requestId: 'integration',
      forceDeterministic: true,
    });
    const scenes = plan.pool.filter((c) => c.spec.data.relationshipScene);
    expect(scenes.length).toBeGreaterThan(0);
    for (const candidate of scenes) {
      const data = { ...candidate.spec.data };
      delete data.relationshipScene;
      expect(plan.candidateHashes).toContain(creativeHash({ ...candidate.spec, data }));
    }
  });

  it('retries once with fresh legacy spec, signature, PNG and QA after render failure', async () => {
    const candidate = relational();
    const render = vi.fn(async (spec) =>
      spec.data.relationshipScene
        ? {
            png: Buffer.from('bad-scene'),
            qa: {
              passed: false,
              issues: [{ kind: 'clipping' }],
              perceptual: { dHash: 'ffffffffffffffff' },
            },
          }
        : passing('accepted-legacy'),
    );
    const out = await renderV43ConceptCohort([candidate], [candidate, candidate], 1, render, {
      facts,
    });
    expect(render).toHaveBeenCalledTimes(2);
    expect(out.complete).toBe(true);
    expect(out.accepted).toHaveLength(1);
    const accepted = out.accepted[0]!;
    expect(accepted.spec.data.relationshipScene).toBeUndefined();
    expect(accepted.png.toString()).toBe('accepted-legacy');
    expect(accepted.structuralSignature).toBe(structuralSignature(accepted.spec).signatureHash);
    expect(accepted.fingerprint.structuralSignature).toBe(accepted.structuralSignature);
    expect(accepted.generationMeta.renderQa).toEqual(passing('accepted-legacy').qa);
    expect(out.rejections).toHaveLength(1);
    expect(accepted.compilerRejection).toMatchObject({
      specHash: creativeHash(candidate.spec),
      structuralSignature: candidate.structuralSignature,
    });
    expect(accepted.compilerRejection?.reason).toMatch(/^RENDER_QA:/);
    expect(out.diversity).toEqual(
      evaluateBatchDiversity(
        out.accepted.map((c) => ({
          fingerprint: c.fingerprint,
          structuralSignature: c.structuralSignature,
          mediaTreatment: 'CODE',
        })),
      ),
    );
  });

  it('clears rejected scene visual diagnostics before accepting a legacy render', async () => {
    const candidate = relational();
    const render = vi.fn(async (spec) =>
      spec.data.relationshipScene
        ? {
            ...passing('bad-visual'),
            qa: {
              ...passing('bad-visual').qa,
              metrics: { headlineFontPx: 1, bodyFontPx: 1, minFontPx: 1, ctaFontPx: 1 },
            },
          }
        : passing('legacy'),
    );
    const out = await renderV43ConceptCohort([candidate], [candidate], 1, render, { facts });
    expect(out.complete).toBe(true);
    expect(render).toHaveBeenCalledTimes(2);
    expect(out.visualQuality.has(candidate.id)).toBe(false);
    expect(out.rejections[0]?.reason).toMatch(/^VISUAL_QUALITY:/);
  });

  it('blocks already-existing fallback content before its Chromium attempt', async () => {
    const candidate = relational();
    const data = { ...candidate.spec.data };
    delete data.relationshipScene;
    const forbidden = creativeHash({ ...candidate.spec, data });
    const render = vi.fn(async () => ({
      png: Buffer.from('bad'),
      qa: { passed: false, issues: [{ kind: 'clipping' }] },
    }));
    const out = await renderV43ConceptCohort([candidate], [candidate], 1, render, {
      facts,
      forbiddenContentHashes: new Set([forbidden]),
    });
    expect(render).toHaveBeenCalledTimes(1);
    expect(out.complete).toBe(false);
    expect(out.accepted).toHaveLength(0);
    expect(out.rejections.at(-1)?.reason).toMatch(/^EXACT_DUPLICATE:/);
  });

  it('looks up the actual colored fallback and blocks it before a second render', async () => {
    const candidate = relational();
    candidate.spec = { ...candidate.spec, palette: 'navy' };
    const data = { ...candidate.spec.data };
    delete data.relationshipScene;
    const coloredFallback = creativeHash({ ...candidate.spec, data });
    const sageFallback = creativeHash({ ...candidate.spec, palette: 'sage', data });
    const db = {
      creative: {
        findMany: vi.fn(
          async ({ where }: { where: { projectId: string; contentHash: { in: string[] } } }) => {
            expect(where.projectId).toBe('project');
            expect(where.contentHash.in).toHaveLength(2);
            expect(where.contentHash.in).toContain(coloredFallback);
            expect(where.contentHash.in).not.toContain(sageFallback);
            return [{ contentHash: coloredFallback }];
          },
        ),
      },
    };
    const conflicts = await findConceptRenderDuplicates(db as never, 'project', [
      candidate,
      candidate,
    ]);
    const render = vi.fn(async () => ({
      png: Buffer.from('bad-scene'),
      qa: { passed: false, issues: [{ kind: 'clipping' }] },
    }));
    const out = await renderV43ConceptCohort([candidate], [candidate], 1, render, {
      facts,
      forbiddenContentHashes: new Set(conflicts.map((c) => c.contentHash)),
    });
    expect(render).toHaveBeenCalledTimes(1);
    expect(out.complete).toBe(false);
    expect(out.rejections.at(-1)?.reason).toMatch(/^EXACT_DUPLICATE:/);
  });

  it('does not retry a math failure through the legacy renderer', async () => {
    const candidate = relational();
    const render = vi.fn(async () => ({
      png: Buffer.from('bad'),
      qa: {
        passed: false,
        issues: [{ kind: 'MATH_BLOCKED' }],
        metrics: { headlineFontPx: 1, bodyFontPx: 1, minFontPx: 1, ctaFontPx: 1 },
      },
    }));
    const out = await renderV43ConceptCohort([candidate], [candidate], 1, render, { facts });
    expect(render).toHaveBeenCalledTimes(1);
    expect(out.complete).toBe(false);
  });

  it('does not use fallback to escape semantic preflight', async () => {
    const candidate = relational();
    candidate.spec.data.topology = candidate.concept.topology === 'LEDGER' ? 'PROCESS' : 'LEDGER';
    const render = vi.fn(async () => passing('never-rendered'));
    const out = await renderV43ConceptCohort([candidate], [candidate], 1, render, { facts });
    expect(render).not.toHaveBeenCalled();
    expect(out.complete).toBe(false);
    expect(out.rejections[0]?.reason).toMatch(/^SEMANTIC:/);
  });

  it('stops after both variants fail even with multiple replan rounds', async () => {
    const candidate = relational();
    const render = vi.fn(async () => ({
      png: Buffer.from('bad'),
      qa: { passed: false, issues: [{ kind: 'clipping' }] },
    }));
    const out = await renderV43ConceptCohort([candidate, candidate], [candidate], 1, render, {
      facts,
      maxRounds: 3,
    });
    expect(render).toHaveBeenCalledTimes(2);
    expect(out.accepted).toHaveLength(0);
    expect(out.complete).toBe(false);
  });
});
