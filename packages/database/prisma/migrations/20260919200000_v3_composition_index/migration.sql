-- V3 historical creative memory: indexed archetype retrieval so similarity
-- candidate lookups stay O(bucket) at thousands of creatives. Additive only.
CREATE INDEX "creative_composition_archetype_idx"
  ON "Creative" (("Creative"."generationMeta"->'structuralSignature'->>'compositionArchetype'));
CREATE INDEX "creative_dhash_idx"
  ON "Creative" (("Creative"."generationMeta"->'renderQa'->'perceptual'->>'dHash'));
