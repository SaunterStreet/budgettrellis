-- Business loop: creative public attribution ids, first-party attribution
-- events, and provider-aware revenue rows. All additive.

-- Creative.publicId: short stable PUBLIC identifier (backfilled randomly for
-- existing rows; new rows get one from application code).
ALTER TABLE "Creative" ADD COLUMN "publicId" TEXT;
UPDATE "Creative" SET "publicId" = lower(substr(md5(random()::text || "id"), 1, 10)) WHERE "publicId" IS NULL;
CREATE UNIQUE INDEX "Creative_publicId_key" ON "Creative"("publicId");

-- RevenueDaily: provider/site/currency/source granularity (idempotent CSV).
ALTER TABLE "RevenueDaily" ADD COLUMN "site" TEXT NOT NULL DEFAULT 'main';
ALTER TABLE "RevenueDaily" ADD COLUMN "clicks" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RevenueDaily" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE "RevenueDaily" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';
DROP INDEX "RevenueDaily_projectId_provider_date_key";
CREATE UNIQUE INDEX "RevenueDaily_projectId_provider_site_date_key" ON "RevenueDaily"("projectId", "provider", "site", "date");

-- First-party attribution events (anonymous, idempotent by unique key).
CREATE TYPE "AttributionEventKind" AS ENUM ('LANDING', 'ARTICLE_VIEW', 'ENGAGED', 'SCROLL_75');
CREATE TABLE "AttributionEvent" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "anonId" TEXT NOT NULL,
    "event" "AttributionEventKind" NOT NULL,
    "creativePublicId" TEXT,
    "articleId" TEXT,
    "boardSlug" TEXT,
    "campaign" TEXT,
    "medium" TEXT,
    "source" TEXT NOT NULL,
    "landingPath" TEXT NOT NULL,
    "referrerDomain" TEXT,
    "secondsBucket" INTEGER,
    "day" DATE NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttributionEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AttributionEvent_projectId_day_idx" ON "AttributionEvent"("projectId", "day");
CREATE INDEX "AttributionEvent_creativePublicId_day_idx" ON "AttributionEvent"("creativePublicId", "day");
CREATE INDEX "AttributionEvent_anonId_day_idx" ON "AttributionEvent"("anonId", "day");
CREATE UNIQUE INDEX "AttributionEvent_anonId_event_landingPath_day_key" ON "AttributionEvent"("anonId", "event", "landingPath", "day");
ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;
