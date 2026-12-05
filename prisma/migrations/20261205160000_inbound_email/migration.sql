-- Personal address for receipts forwarded by e-mail
ALTER TABLE "OrganizationMember" ADD COLUMN "inboundToken" TEXT;
CREATE UNIQUE INDEX "OrganizationMember_inboundToken_key" ON "OrganizationMember"("inboundToken");
