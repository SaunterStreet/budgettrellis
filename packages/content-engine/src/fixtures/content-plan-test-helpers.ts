import { verifyContentPlan, type PlanContext } from '../content-plan';
import type { Block } from '../blocks';
import incident from '../../../creative-engine/src/artifact/fixtures/production-operation-incident.json';
export function planFixture(source: { id: string; title: string; content: { blocks: unknown[] } }) {
  const scalar = (v: unknown): string[] =>
    typeof v === 'string' || typeof v === 'number'
      ? [String(v)]
      : Array.isArray(v)
        ? v.flatMap(scalar)
        : v && typeof v === 'object'
          ? Object.values(v).flatMap(scalar)
          : [];
  const blocks = source.content.blocks as Block[];
  const context: PlanContext = {
    articleId: source.id,
    projectId: 'project',
    topicId: 'topic',
    briefId: 'brief',
    topicTitle: source.title,
    brief: {
      angle: 'Source-backed fixture',
      outline: Array.from({ length: Math.ceil(blocks.length / 2) }, (_, i) => ({
        heading: 'Source section ' + i,
        points: blocks.slice(i * 2, i * 2 + 2).flatMap(scalar),
        blockTypes: blocks.slice(i * 2, i * 2 + 2).map((b) => b.type),
      })),
      wordTarget: 1800,
      keywords: [],
      claims: [],
    },
    internalLinks: [],
  };
  const proposal = {
    objects: blocks.map((block, i) => ({
      name: 'Source ' + i,
      sourceSections: [Math.floor(i / 2)],
      block,
    })),
    claims: [],
  };
  const plan = verifyContentPlan(proposal, context);
  const article = {
    id: source.id,
    title: source.title,
    content: {
      contentPlan: plan,
      blocks: plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })) as Block[],
    },
  };
  return { context, proposal, plan, article };
}
export const incidentSource = {
  ...incident.article,
  content: { blocks: [6, 7, 12, 19, 25, 29, 42].map((i) => incident.article.content.blocks[i]!) },
};

/** Typed illustrative inputs for new planning-stage tests; old fixtures remain unchanged. */
export function stagedPlanFixture() {
  const fixture = planFixture(incidentSource);
  fixture.context.brief.calculationRequests = [
    ...(['MONTHLY', 'BIWEEKLY', 'WEEKLY'] as const).map((cadence) => ({
      kind: 'savings-goal' as const,
      purpose: 'ILLUSTRATIVE_ASSUMPTION' as const,
      sourceSection: 0,
      inputs: { goalDollars: 5000, months: 12 },
      cadence,
    })),
    {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { goalDollars: 417, months: 3 },
      cadence: 'MONTHLY',
    },
  ];
  return fixture;
}
