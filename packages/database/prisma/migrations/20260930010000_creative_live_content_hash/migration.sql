-- Creative live-occupancy uniqueness (production incident cmun4zqn3):
-- the application lifecycle allows reject -> regenerate of the same canonical
-- useful artifact (identical contentHash by design), but the global unique
-- index physically blocked the new live row because the operator's REJECTED
-- tombstone still owned the key. History is history: rejected/archived/
-- superseded rows keep their immutable hash; at most one LIVE row per project
-- may carry a given contentHash. The live set matches HISTORY_STATUSES used
-- by artifact selection (REJECTED, ARCHIVED, SUPERSEDED).
--
-- Reversible: re-create the global index after deleting duplicate historical
-- rows if the old invariant is ever wanted again (it is not).
DROP INDEX "Creative_projectId_contentHash_key";
CREATE UNIQUE INDEX "Creative_projectId_contentHash_live_key"
  ON "Creative"("projectId", "contentHash")
  WHERE status NOT IN ('REJECTED', 'ARCHIVED', 'SUPERSEDED');
