-- CreateTable
CREATE TABLE "PlatformSettings" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
    "aiAutoAnalyze" BOOLEAN NOT NULL DEFAULT true,
    "aiModel" TEXT NOT NULL DEFAULT 'mistral-large-latest',
    "aiReviewThreshold" DECIMAL(4,3) NOT NULL DEFAULT 0.85,
    "aiMonthlyBudgetUsd" DECIMAL(12,2) NOT NULL DEFAULT 50,
    "mistralKeyEncrypted" TEXT,
    "mistralKeyLast4" TEXT,
    "updatedByEmail" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);

-- Single global row. AI is now configured platform-wide (/admin/ai); per-organisation AI keys are no longer used.
INSERT INTO "PlatformSettings" ("id", "updatedAt") VALUES ('global', NOW()) ON CONFLICT DO NOTHING;
UPDATE "OrganizationSettings" SET "aiApiKeyEncrypted" = NULL, "aiApiKeyLast4" = NULL, "aiMistralKeyEncrypted" = NULL, "aiMistralKeyLast4" = NULL;
