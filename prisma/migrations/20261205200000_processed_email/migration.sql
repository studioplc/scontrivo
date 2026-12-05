-- E-mail summary once receipts are processed (one e-mail per batch)
ALTER TABLE "Document" ADD COLUMN "processedEmailAt" TIMESTAMP(3);
-- Existing documents are not announced retroactively
UPDATE "Document" SET "processedEmailAt" = COALESCE("processingFinishedAt", "createdAt");
-- The e-mail notification switch never sent anything until now: it becomes on by default
ALTER TABLE "UserSettings" ALTER COLUMN "notifyEmail" SET DEFAULT true;
UPDATE "UserSettings" SET "notifyEmail" = true;
