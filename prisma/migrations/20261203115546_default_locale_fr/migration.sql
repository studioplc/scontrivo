-- AlterTable
ALTER TABLE "UserSettings" ALTER COLUMN "locale" SET DEFAULT 'fr';

-- Interface is French by default; existing users switch too (they can change it in Settings → Profile).
UPDATE "UserSettings" SET "locale" = 'fr' WHERE "locale" = 'en';
