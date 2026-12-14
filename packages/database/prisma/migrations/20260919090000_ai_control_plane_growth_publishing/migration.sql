-- AI Control Plane + Growth Engine + Publishing Station (additive only).

-- AlterTable: Board registry
ALTER TABLE "Board" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Board" ADD COLUMN "categorySlug" TEXT;
ALTER TABLE "Board" ADD COLUMN "notes" TEXT NOT NULL DEFAULT '';

-- AlterTable: Pin publishing-station fields + new statuses
ALTER TABLE "Pin" ADD COLUMN "overrideTitle" TEXT;
ALTER TABLE "Pin" ADD COLUMN "overrideDescription" TEXT;
ALTER TABLE "Pin" ADD COLUMN "pinUrl" TEXT;
ALTER TABLE "Pin" ADD COLUMN "imageFilename" TEXT;
ALTER TABLE "Pin" ADD COLUMN "sequence" INTEGER;
ALTER TABLE "Pin" ADD COLUMN "markedScheduledAt" TIMESTAMP(3);
ALTER TYPE "PinStatus" ADD VALUE 'SKIPPED';
ALTER TYPE "PinStatus" ADD VALUE 'NEEDS_ATTENTION';

-- AlterTable: GenerationCost accounting metadata
ALTER TABLE "GenerationCost" ADD COLUMN "tokenUsageSource" TEXT NOT NULL DEFAULT 'estimated';
ALTER TABLE "GenerationCost" ADD COLUMN "costSource" TEXT NOT NULL DEFAULT 'estimated';
ALTER TABLE "GenerationCost" ADD COLUMN "latencyMs" INTEGER;
ALTER TABLE "GenerationCost" ADD COLUMN "success" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "GenerationCost" ADD COLUMN "fallbackReason" TEXT;
CREATE INDEX "GenerationCost_projectId_operation_createdAt_idx" ON "GenerationCost"("projectId", "operation", "createdAt");

-- CreateTable: AI control plane
CREATE TABLE "AiProviderConfig" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "apiKeyEnc" TEXT,
    "keyHint" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
    CONSTRAINT "AiProviderConfig_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AiProviderConfig_provider_key" ON "AiProviderConfig"("provider");

CREATE TABLE "AiRouting" (
    "id" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "primary" TEXT NOT NULL,
    "fallbacks" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
    CONSTRAINT "AiRouting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AiRouting_task_key" ON "AiRouting"("task");

CREATE TABLE "AiSettings" (
    "id" TEXT NOT NULL,
    "dailyTextBudgetUsd" DOUBLE PRECISION,
    "monthlyTextBudgetUsd" DOUBLE PRECISION,
    "perTaskMaxUsd" DOUBLE PRECISION,
    "imageDailyLimit" INTEGER,
    "imageMonthlyBudgetUsd" DOUBLE PRECISION,
    "aiAssistedPercent" INTEGER NOT NULL DEFAULT 20,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProviderHealth" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'CLOSED',
    "consecutiveFailures" INT NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "lastFailureReason" TEXT,
    "openedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProviderHealth_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProviderHealth_provider_model_key" ON "ProviderHealth"("provider", "model");

-- AlterTable: Creative -> CreativeConcept attribution
ALTER TABLE "Creative" ADD COLUMN "conceptId" TEXT;

-- CreateTable: CreativeConcept
CREATE TABLE "CreativeConcept" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT '',
    "intent" TEXT NOT NULL DEFAULT '',
    "hookType" TEXT NOT NULL DEFAULT '',
    "headline" TEXT NOT NULL,
    "subheadline" TEXT NOT NULL DEFAULT '',
    "promise" TEXT NOT NULL DEFAULT '',
    "visualStrategy" TEXT NOT NULL DEFAULT 'CODE_HEADLINE',
    "templateFamily" TEXT NOT NULL DEFAULT '',
    "layoutVariant" TEXT NOT NULL DEFAULT '',
    "keywordCluster" TEXT NOT NULL DEFAULT '',
    "experimentFamily" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'ai',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "generationMeta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CreativeConcept_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CreativeConcept_articleId_headline_key" ON "CreativeConcept"("articleId", "headline");
CREATE INDEX "CreativeConcept_projectId_angle_idx" ON "CreativeConcept"("projectId", "angle");

-- AddForeignKey
ALTER TABLE "Creative" ADD CONSTRAINT "Creative_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "CreativeConcept"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreativeConcept" ADD CONSTRAINT "CreativeConcept_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CreativeConcept" ADD CONSTRAINT "CreativeConcept_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed default cost-optimized routing (idempotent)
INSERT INTO "AiRouting" ("id", "task", "primary", "fallbacks", "updatedAt", "createdAt") VALUES
  (md5(random()::text || clock_timestamp()::text), 'BRIEF_GENERATION', 'deepseek', '["zai","gemini"]', now(), now()),
  (md5(random()::text || clock_timestamp()::text), 'ARTICLE_GENERATION', 'deepseek', '["zai","gemini"]', now(), now()),
  (md5(random()::text || clock_timestamp()::text), 'CREATIVE_CONCEPT_GENERATION', 'deepseek', '["zai","gemini"]', now(), now()),
  (md5(random()::text || clock_timestamp()::text), 'CREATIVE_COPY', 'deepseek', '["zai"]', now(), now()),
  (md5(random()::text || clock_timestamp()::text), 'CONTENT_QA', 'deepseek', '["zai"]', now(), now()),
  (md5(random()::text || clock_timestamp()::text), 'EXPERIMENT_ANALYSIS', 'zai', '["deepseek"]', now(), now())
ON CONFLICT ("task") DO NOTHING;

INSERT INTO "AiSettings" ("id", "updatedAt") VALUES ('main', now()) ON CONFLICT ("id") DO NOTHING;
