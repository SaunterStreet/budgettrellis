-- Creative lifecycle V3: explicit REJECTED (operator feedback, permanent
-- learning data) and SUPERSEDED (replaced by a rework successor) statuses.
-- Legacy ARCHIVED rows remain untouched and are treated as REJECTED.
ALTER TYPE "CreativeStatus" ADD VALUE 'REJECTED';
ALTER TYPE "CreativeStatus" ADD VALUE 'SUPERSEDED';
