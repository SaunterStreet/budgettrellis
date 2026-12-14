-- Pin official-API publication states (business loop: publication idempotency).
-- Strictly additive: three enum values + two bookkeeping columns.
-- NOTE: an unrelated latent drift exists (CreativeConcept_articleId_fkey
-- CASCADE vs RESTRICT); it is deliberately NOT reconciled here and needs a
-- separate operator-reviewed decision.

-- AlterEnum
ALTER TYPE "PinStatus" ADD VALUE 'SUBMITTING';
ALTER TYPE "PinStatus" ADD VALUE 'UNCERTAIN';
ALTER TYPE "PinStatus" ADD VALUE 'RECONCILING';

-- AlterTable
ALTER TABLE "Pin" ADD COLUMN     "submittedAt" TIMESTAMP(3);
ALTER TABLE "Pin" ADD COLUMN     "publishAttempts" INTEGER NOT NULL DEFAULT 0;
