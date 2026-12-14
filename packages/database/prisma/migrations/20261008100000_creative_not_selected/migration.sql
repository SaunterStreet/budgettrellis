-- An acceptable candidate passed over for preference remains live occupancy.
-- The existing partial contentHash index deliberately includes this status;
-- it is not rejection history and an identical candidate cannot be regenerated
-- behind the operator's decision. No historical row or hash is rewritten.
ALTER TYPE "CreativeStatus" ADD VALUE 'NOT_SELECTED';
