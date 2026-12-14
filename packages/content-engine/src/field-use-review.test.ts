import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-field-restatement.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative, NarrativeRecoveryError } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';

it('the exact field-restatement incident receives source-bound slot recovery while accepted preparation stays fixed', async () => {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@33';
  const ctx = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(ctx, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  const before = JSON.stringify(old),
    writes: string[] = [];
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    timestamp: 'now',
    promptVersion: r.promptVersion,
  });
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (r: TextGenerationRequest) => {
      const id = JSON.parse(r.prompt).requestedParagraph.id as keyof typeof incident.narrative;
      writes.push(id);
      return { data: incident.narrative[id][0], meta: meta(r) };
    },
    generateStructured: async (r: TextGenerationRequest) => {
      expect(r.promptVersion).toBe('article-source-review@35');
      expect(r.system).toContain('FIELD EXPLANATION:');
      const data = JSON.parse(r.prompt),
        candidate = JSON.stringify(data);
      const issue = candidate.includes('the field still holds the name of that item')
        ? {
            kind: 'REPETITION',
            quote: 'the field still holds the name of that item',
            reason:
              'This conditional scenario repeats the same item-name assignment already stated, without a distinct entry detail.',
          }
        : null;
      return { data: { issues: [issue] }, meta: meta(r) };
    },
  } as TextGenerationProvider;
  try {
    await generateSkeletonNarrative(api, plan);
    throw Error('Expected bounded rejection');
  } catch (error) {
    expect(error).toBeInstanceOf(NarrativeRecoveryError);
    if (!(error instanceof NarrativeRecoveryError)) throw error;
    expect(error.checkpoint.valid['section-0']).toEqual(incident.narrative['section-0']);
    expect(error.checkpoint.failed['section-1']!.reasons.join(' ')).toContain(
      'Source review REPETITION',
    );
    expect(writes.filter((id) => id === 'section-0')).toHaveLength(1);
    expect(writes.filter((id) => id === 'section-1')).toHaveLength(3);
  }
  expect(JSON.stringify(old)).toBe(before);
});
