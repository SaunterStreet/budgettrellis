-- Existing metrics have no reliable provenance. Quarantine until re-imported.
ALTER TABLE "AnalyticsDaily" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AnalyticsDaily" ALTER COLUMN "isDemo" SET DEFAULT false;
ALTER TABLE "PinAnalyticsDaily" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PinAnalyticsDaily" ALTER COLUMN "isDemo" SET DEFAULT false;
ALTER TABLE "ArticleAnalyticsDaily" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ArticleAnalyticsDaily" ALTER COLUMN "isDemo" SET DEFAULT false;
CREATE INDEX "Pin_creativeId_idx" ON "Pin"("creativeId");
