-- V4.3 analytics identity: immutable concept fingerprint snapshot on Pin.
-- Nullable JSONB only — no constraint or default changes, safe on live data.
ALTER TABLE "Pin" ADD COLUMN "conceptSnapshot" JSONB;
