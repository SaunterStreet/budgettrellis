import { describe, expect, it } from 'vitest';
import type { Prisma } from '@budgettrellis/database';
import {
  assessSimilarity,
  evaluateBatchDiversity,
  structuralSignature,
  structuralSimilarity,
} from '@budgettrellis/creative-engine';
import fixture from './fixtures/planner-capacity-incident.json';
import { planV43ConceptBatch } from './concept-planning';

function snapshotDb(): Prisma.TransactionClient {
  return {
    creative: {
      findMany: async ({ where }: { where: { status?: { in?: string[]; notIn?: string[] } } }) => {
        if (where.status?.in)
          return fixture.live
            .filter((r) => where.status!.in!.includes(r.status))
            .map((r) => ({ ...r, updatedAt: new Date(r.updatedAt) }));
        if (where.status?.notIn)
          return fixture.live.filter((r) => !where.status!.notIn!.includes(r.status));
        return fixture.live.filter((r) => r.pins.length > 0);
      },
    },
  } as unknown as Prisma.TransactionClient;
}

async function replay(count = 6) {
  return planV43ConceptBatch({
    articleId: fixture.article.id,
    article: fixture.article,
    count,
    requestId: fixture.requestId,
    projectId: fixture.article.projectId,
    db: snapshotDb(),
    forceDeterministic: true,
  });
}

describe('captured mature production capacity incident', () => {
  it('reports genuine pair/geometry capacity, not a fictitious hook-cap deficit', async () => {
    const result = await replay();
    expect(result.pool).toHaveLength(6);
    expect(result.complete).toBe(false);
    expect(result.selected).toHaveLength(4);
    expect(result.reasons.join(' ')).toContain('42 live-occupied directions');
    expect(result.reasons.join(' ')).toContain('best fully contract-valid cohort 4/6');
    expect(result.reasons.join(' ')).not.toContain('cannot satisfy the <=2 caps');
    expect(result.selected.some((c) => c.compilerReason === 'RELATIONSHIP_CAPACITY_LEGACY')).toBe(
      true,
    );
    const members = result.selected.map((c) => ({
      fingerprint: c.fingerprint,
      structuralSignature: c.structuralSignature,
      mediaTreatment: 'CODE',
    }));
    expect(evaluateBatchDiversity(members).passed).toBe(true);
    for (let a = 0; a < result.selected.length; a++)
      for (let b = a + 1; b < result.selected.length; b++) {
        expect(
          structuralSimilarity(
            structuralSignature(result.selected[a]!.spec),
            structuralSignature(result.selected[b]!.spec),
          ),
        ).toBeLessThan(0.85);
      }
    for (const axis of ['family', 'hookType'] as const)
      for (const candidate of result.selected) {
        expect(
          result.selected.filter((c) => c.spec[axis] === candidate.spec[axis]).length,
        ).toBeLessThanOrEqual(2);
      }
  });

  it('can fulfill an explicitly smaller request without changing historical novelty or the six-member contract', async () => {
    const result = await replay(3);
    expect(result.complete).toBe(true);
    expect(result.selected).toHaveLength(3);
    const live = fixture.live.filter(
      (r) => !['REJECTED', 'ARCHIVED', 'SUPERSEDED'].includes(r.status),
    );
    for (const candidate of result.selected) {
      expect(live.some((r) => r.layout === candidate.id)).toBe(false);
      expect(
        assessSimilarity(
          {
            id: candidate.id,
            headline: candidate.spec.headline,
            family: candidate.spec.family,
            hookType: candidate.spec.hookType,
            templateKey: candidate.spec.templateKey,
          },
          live.map((r) => ({
            ...r,
            family: r.family ?? 'UNSPECIFIED',
            hookType: r.hookType ?? undefined,
            templateKey: r.templateKey ?? undefined,
          })),
        ).state,
      ).not.toBe('DUPLICATE_BLOCKED');
    }
  });
});
