-- Additive only. Existing history, settings and costs retain their semantics.
ALTER TABLE "AiSettings" ADD COLUMN "creativeV4" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "AiRouting" ADD COLUMN "model" TEXT;
ALTER TABLE "GenerationCost" ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "imageTokens" INTEGER, ADD COLUMN "imageEvaluations" INTEGER,
  ADD COLUMN "promptVersion" TEXT;
CREATE UNIQUE INDEX "GenerationCost_idempotencyKey_key" ON "GenerationCost"("idempotencyKey");
CREATE TABLE "CreativeAiRequest" (
  "id" TEXT NOT NULL PRIMARY KEY, "projectId" TEXT NOT NULL, "scope" TEXT NOT NULL,
  "task" TEXT NOT NULL, "provider" TEXT NOT NULL, "model" TEXT NOT NULL,
  "promptVersion" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT 'RESERVED',
  "reservedUsd" DOUBLE PRECISION NOT NULL, "output" JSONB, "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CreativeAiRequest_projectId_createdAt_idx" ON "CreativeAiRequest"("projectId","createdAt");
CREATE INDEX "CreativeAiRequest_projectId_scope_task_idx" ON "CreativeAiRequest"("projectId","scope","task");
