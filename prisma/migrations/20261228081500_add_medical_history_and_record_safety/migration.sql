-- Additive only: every column is nullable or has a default, so existing rows
-- keep their meaning and nothing is rewritten.

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "conditions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "medications" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "medicalReviewedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "removedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "submissionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "invoices_submissionId_key" ON "invoices"("submissionId");
