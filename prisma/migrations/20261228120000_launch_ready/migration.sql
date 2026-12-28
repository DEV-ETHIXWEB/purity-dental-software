-- CreateEnum
CREATE TYPE "TokenPurpose" AS ENUM ('RESET', 'INVITE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InvoicePaymentMethod" ADD VALUE 'CARD';
ALTER TYPE "InvoicePaymentMethod" ADD VALUE 'CHECK';
ALTER TYPE "InvoicePaymentMethod" ADD VALUE 'ONLINE';
ALTER TYPE "InvoicePaymentMethod" ADD VALUE 'OTHER';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "checkedInAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "reminderSentAt" TIMESTAMP(3),
ADD COLUMN     "startedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "doneAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "checkoutSessionId" TEXT,
ADD COLUMN     "onlinePaymentId" TEXT,
ADD COLUMN     "paidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "closeMinutes" INTEGER NOT NULL DEFAULT 1020,
ADD COLUMN     "closedDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "openMinutes" INTEGER NOT NULL DEFAULT 480,
ADD COLUMN     "staffIdleMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "taxRateBps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "workDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[];

-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN     "purpose" "TokenPurpose" NOT NULL DEFAULT 'RESET';

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "recallMonths" INTEGER NOT NULL DEFAULT 6;

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "idleMinutes" INTEGER DEFAULT 15,
ADD COLUMN     "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "passwordSetAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "fee_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "procedureCode" TEXT,
    "priceCents" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_notes" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rate_limits_windowStart_idx" ON "rate_limits"("windowStart");

-- CreateIndex
CREATE INDEX "fee_items_organizationId_isActive_idx" ON "fee_items"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "clinical_notes_organizationId_idx" ON "clinical_notes"("organizationId");

-- CreateIndex
CREATE INDEX "clinical_notes_patientId_createdAt_idx" ON "clinical_notes"("patientId", "createdAt");

-- DropIndex
DROP INDEX "audit_logs_organizationId_idx";

-- DropIndex
DROP INDEX "audit_logs_organizationId_resourceType_resourceId_idx";

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_createdAt_idx" ON "audit_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_resourceId_idx" ON "audit_logs"("organizationId", "resourceId");

-- CreateIndex
CREATE INDEX "appointments_organizationId_startTime_idx" ON "appointments"("organizationId", "startTime");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_onlinePaymentId_key" ON "invoices"("onlinePaymentId");

-- CreateIndex
CREATE INDEX "patients_organizationId_dateOfBirth_idx" ON "patients"("organizationId", "dateOfBirth");

-- AddForeignKey
ALTER TABLE "fee_items" ADD CONSTRAINT "fee_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Typed in for "no recall". Patients saw it as "every N/A".
UPDATE "treatment_plan_items" SET "recallInterval" = NULL WHERE "recallInterval" = 'N/A';

-- Every account that already exists has a working password.
UPDATE "users" SET "passwordSetAt" = "createdAt";

-- Best available record of when an already-paid invoice was settled.
UPDATE "invoices" SET "paidAt" = "updatedAt" WHERE "status" = 'PAID';

-- The prices that used to be fixed in the code, as each practice's own
-- editable starting list.
INSERT INTO "fee_items" ("id", "organizationId", "name", "priceCents", "updatedAt")
SELECT 'fee_' || md5(o."id" || f."name"), o."id", f."name", f."cents", CURRENT_TIMESTAMP
FROM "organizations" o
CROSS JOIN (VALUES
  ('Comprehensive Exam', 12000),
  ('Bitewing X-Rays', 6500),
  ('Routine Cleaning', 9500),
  ('Composite Filling', 18000),
  ('Porcelain Crown', 95000),
  ('Teeth Whitening', 35000)
) AS f("name", "cents");

-- The inbox now sorts on this, and it was never updated by new messages.
UPDATE "conversations" c SET "updatedAt" = latest."at"
FROM (SELECT "conversationId", max("sentAt") AS "at" FROM "messages" GROUP BY 1) latest
WHERE latest."conversationId" = c."id";
