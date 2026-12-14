-- Duplicate GENERATE_ARTICLE protection: at most ONE active (PENDING/RUNNING)
-- job per topic. Triggered by a real production double-click incident.
--
-- The partial unique index is raw SQL: Prisma cannot express partial indexes.
-- NOTE for `prisma migrate dev`: Prisma may report this index as drift because
-- it is absent from schema.prisma; do NOT let it generate a drop migration.

ALTER TABLE "GenerationJob" ADD COLUMN "topicId" TEXT;

-- Backfill historical rows from their payloads (FAILED jobs keep topicId for
-- audit; the partial index only constrains active statuses, so no conflicts).
UPDATE "GenerationJob"
SET "topicId" = payload->>'topicId'
WHERE "type" = 'GENERATE_ARTICLE' AND payload->>'topicId' IS NOT NULL;

CREATE UNIQUE INDEX "generation_job_active_topic_unique"
  ON "GenerationJob"("topicId")
  WHERE "type" = 'GENERATE_ARTICLE' AND "status" IN ('PENDING', 'RUNNING');
