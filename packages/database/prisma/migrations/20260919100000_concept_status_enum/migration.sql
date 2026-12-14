-- CreativeConcept.status is an enum in the Prisma schema; create the type
-- and convert the TEXT column added moments ago (only 'DRAFT' default exists).
CREATE TYPE "ConceptStatus" AS ENUM ('DRAFT', 'APPROVED', 'REJECTED');
ALTER TABLE "CreativeConcept" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "CreativeConcept" ALTER COLUMN "status" TYPE "ConceptStatus" USING "status"::"ConceptStatus";
ALTER TABLE "CreativeConcept" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
