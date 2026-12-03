CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "AssistantMessage_userId_createdAt_idx" ON "AssistantMessage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_action_idx" ON "AuditLog"("organizationId", "action");

-- CreateIndex
CREATE INDEX "expense_searchtext_trgm" ON "Expense" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "expense_merchantname_trgm" ON "Expense" USING GIN ("merchantName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "expense_invoicenumber_trgm" ON "Expense" USING GIN ("invoiceNumber" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "lineitem_description_trgm" ON "ExpenseLineItem" USING GIN ("description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "gmail_from_trgm" ON "GmailMessage" USING GIN ("fromAddress" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "merchant_name_trgm" ON "Merchant" USING GIN ("name" gin_trgm_ops);
