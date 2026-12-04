-- DropIndex
DROP INDEX "PaymentMethod_organizationId_label_key";

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "paymentMethodSource" TEXT;

-- AlterTable
ALTER TABLE "OrganizationMember" ADD COLUMN     "defaultPaymentMethodId" TEXT;

-- AlterTable
ALTER TABLE "PaymentMethod" ADD COLUMN     "archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "color" TEXT NOT NULL DEFAULT '#6558F5',
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "network" TEXT,
ADD COLUMN     "ownerId" TEXT;

-- CreateIndex
CREATE INDEX "Expense_organizationId_paymentMethodId_idx" ON "Expense"("organizationId", "paymentMethodId");

-- CreateIndex
CREATE INDEX "PaymentMethod_organizationId_ownerId_idx" ON "PaymentMethod"("organizationId", "ownerId");

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_defaultPaymentMethodId_fkey" FOREIGN KEY ("defaultPaymentMethodId") REFERENCES "PaymentMethod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentMethod" ADD CONSTRAINT "PaymentMethod_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data: the default "Octopus" method (created as "other") is a prepaid transport card.
UPDATE "PaymentMethod" SET "type" = 'prepaid' WHERE "label" = 'Octopus' AND "type" = 'other';
