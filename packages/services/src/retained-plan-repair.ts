/** Explicit source-bound plan revision. No providers, prose edits, status
 * transitions, claim reconciliation, creatives or publishing. */
import { getDb, Prisma } from '@budgettrellis/database';
import { planHash } from '../../content-engine/src/content-plan';
import { prepareRetainedPlanRepair } from '../../content-engine/src/retained-plan-repair';
import type { Block } from '../../content-engine/src/blocks';
export async function reviseRetainedPlan(input: {
  articleId: string;
  expectedPlanId: string;
  expectedRevisionVersion: number;
  expectedContentHash: string;
  sources: { blockIndex: number; block: Block }[];
  apply?: boolean;
}) {
  const db = getDb();
  const article = await db.article.findUniqueOrThrow({ where: { id: input.articleId } });
  if (planHash(article.content) !== input.expectedContentHash)
    throw Error('STALE_STATE: article source');
  const prepared = prepareRetainedPlanRepair(
    { id: article.id, content: article.content as { blocks: Block[]; contentPlan: unknown } },
    input.expectedPlanId,
    input.sources,
  );
  if (!input.apply) return { applied: false, ...prepared.delta };
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Article" WHERE id = ${article.id} FOR UPDATE`;
      const current = await tx.article.findUniqueOrThrow({ where: { id: article.id } });
      const previous = await tx.articleRevision.findFirst({
        where: { articleId: article.id },
        orderBy: { version: 'desc' },
      });
      if (
        planHash(current.content) !== input.expectedContentHash ||
        current.status !== article.status ||
        previous?.version !== input.expectedRevisionVersion
      )
        throw Error('STALE_STATE: article revision');
      if (planHash(previous.content) !== input.expectedContentHash)
        throw Error('PREVIOUS_REVISION_NOT_PRESERVED');
      const content = JSON.parse(JSON.stringify(prepared.content));
      const revision = await tx.articleRevision.create({
        data: {
          articleId: article.id,
          version: previous.version + 1,
          content,
          source: 'HUMAN_EDIT',
          note: 'Operator-authorized exact retained-source plan repair; prose and verified calculations unchanged',
          meta: JSON.parse(
            JSON.stringify({
              ...prepared.delta,
              previousRevisionId: previous.id,
              previousContentHash: input.expectedContentHash,
            }),
          ),
        },
      });
      await tx.article.update({
        where: { id: article.id },
        data: { content, qaReport: Prisma.JsonNull, qaScore: null, qaRevisionVersion: null },
      });
      return {
        applied: true,
        revisionId: revision.id,
        revisionVersion: revision.version,
        ...prepared.delta,
      };
    },
    { timeout: 10000 },
  );
}
