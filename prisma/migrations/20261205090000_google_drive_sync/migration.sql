-- AlterTable
ALTER TABLE "GoogleDriveFile" ADD COLUMN     "integrationId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX "GoogleDriveFile_integrationId_documentId_variant_key" ON "GoogleDriveFile"("integrationId", "documentId", "variant");

-- AddForeignKey
ALTER TABLE "GoogleDriveFile" ADD CONSTRAINT "GoogleDriveFile_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "Integration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

