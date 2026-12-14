-- QA Repair Loop: revision provenance + stale-QA protection.
--
-- ArticleRevision.source records what produced each revision (generation,
-- AI QA repair, human edit); ArticleRevision.meta carries provider/model/
-- promptVersion/issue/tokens/cost audit data for AI repairs.
-- Article.qaRevisionVersion binds the stored QA report to a revision so
-- approval can reject stale QA. Article.lastQaRepair persists the latest
-- AI repair result (diff summary, cost) for operator review.

CREATE TYPE "RevisionSource" AS ENUM ('GENERATION', 'AI_QA_REPAIR', 'HUMAN_EDIT');

ALTER TABLE "ArticleRevision" ADD COLUMN "source" "RevisionSource" NOT NULL DEFAULT 'GENERATION';
ALTER TABLE "ArticleRevision" ADD COLUMN "meta" JSONB;

ALTER TABLE "Article" ADD COLUMN "qaRevisionVersion" INTEGER;
ALTER TABLE "Article" ADD COLUMN "lastQaRepair" JSONB;
