-- Additive: the public article page looks articles up by slug alone; the
-- existing unique key leads with projectId so that hot path seq-scans.
-- Public lookup is THE hot path as article count grows (audit §17).
CREATE INDEX "Article_slug_idx" ON "Article"("slug");
