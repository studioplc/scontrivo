-- AlterTable
ALTER TABLE "OrganizationSettings" ADD COLUMN     "aiConsentProvider" TEXT,
ADD COLUMN     "aiMistralKeyEncrypted" TEXT,
ADD COLUMN     "aiMistralKeyLast4" TEXT;

-- Existing consents were given for Anthropic (the only provider until now).
UPDATE "OrganizationSettings" SET "aiConsentProvider" = 'anthropic' WHERE "aiConsentAcceptedAt" IS NOT NULL;
