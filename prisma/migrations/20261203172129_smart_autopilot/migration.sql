-- CreateEnum
CREATE TYPE "ProcessingStage" AS ENUM ('RECEIVED', 'QUEUED', 'PREPROCESSING', 'ANALYZING', 'EXTRACTED', 'CHECKING', 'COMPLETED', 'ERROR');

-- CreateEnum
CREATE TYPE "ValidationStatus" AS ENUM ('PENDING', 'AUTO_VALIDATED', 'MANUALLY_VALIDATED', 'REVIEW_REQUIRED', 'CORRECTION_REQUIRED', 'DUPLICATE_DETECTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProcessingMode" AS ENUM ('AUTOPILOT', 'SMART_REVIEW', 'MANUAL_REVIEW');

-- CreateEnum
CREATE TYPE "NotifyMode" AS ENUM ('ALL', 'ANOMALIES', 'DAILY_DIGEST', 'WEEKLY_DIGEST', 'ESSENTIAL_ONLY');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "duplicateOfExpenseId" TEXT,
ADD COLUMN     "processingFinishedAt" TIMESTAMP(3),
ADD COLUMN     "processingStage" "ProcessingStage" NOT NULL DEFAULT 'RECEIVED',
ADD COLUMN     "processingStartedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "DocumentExtraction" ADD COLUMN     "decision" TEXT,
ADD COLUMN     "engineVersion" TEXT,
ADD COLUMN     "issues" JSONB,
ADD COLUMN     "processingMode" TEXT,
ADD COLUMN     "reliabilityScore" INTEGER,
ADD COLUMN     "scoreBreakdown" JSONB;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "reliabilityScore" INTEGER,
ADD COLUMN     "reviewIssues" JSONB,
ADD COLUMN     "validationStatus" "ValidationStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "OrganizationSettings" ADD COLUMN     "autoAnalyze" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoCategorize" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoConvert" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoRetry" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "autoValidateScore" INTEGER NOT NULL DEFAULT 95,
ADD COLUMN     "duplicateDetection" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "processingMode" "ProcessingMode" NOT NULL DEFAULT 'SMART_REVIEW',
ADD COLUMN     "reviewAboveAmount" DECIMAL(18,2),
ADD COLUMN     "reviewCategoryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reviewCreditNotes" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reviewMerchantIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reviewScore" INTEGER NOT NULL DEFAULT 75;

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "lastDigestAt" TIMESTAMP(3),
ADD COLUMN     "notifyMode" "NotifyMode" NOT NULL DEFAULT 'ANOMALIES';

-- CreateTable
CREATE TABLE "CorrectionLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "expenseId" TEXT,
    "userId" TEXT,
    "field" TEXT NOT NULL,
    "fromValue" TEXT,
    "toValue" TEXT,
    "merchantName" TEXT,
    "documentType" TEXT,
    "afterAutoValidation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorrectionLog_organizationId_createdAt_idx" ON "CorrectionLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionLog_organizationId_field_idx" ON "CorrectionLog"("organizationId", "field");

-- CreateIndex
CREATE INDEX "Expense_organizationId_validationStatus_idx" ON "Expense"("organizationId", "validationStatus");

-- AddForeignKey
ALTER TABLE "CorrectionLog" ADD CONSTRAINT "CorrectionLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: give existing rows statuses consistent with their current state (no data is removed).
UPDATE "Expense" SET "validationStatus" = 'MANUALLY_VALIDATED' WHERE "status" = 'VALIDATED';
UPDATE "Expense" SET "validationStatus" = 'REVIEW_REQUIRED' WHERE "status" IN ('NEEDS_REVIEW', 'DUPLICATE_SUSPECTED');
UPDATE "Document" SET "processingStage" = 'ERROR' WHERE "status" = 'ERROR';
UPDATE "Document" SET "processingStage" = 'QUEUED' WHERE "status" = 'PROCESSING';
UPDATE "Document" SET "processingStage" = 'COMPLETED' WHERE "status" IN ('NEEDS_REVIEW', 'READY', 'VALIDATED', 'DUPLICATE_SUSPECTED');
