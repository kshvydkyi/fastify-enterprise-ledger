-- DropIndex
DROP INDEX "idempotency_requests_key_key";

-- AlterTable
ALTER TABLE "idempotency_requests" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT '';

-- Remove temporary default after backfill (empty table in fresh installs)
ALTER TABLE "idempotency_requests" ALTER COLUMN "tenantId" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_requests_tenantId_key_key" ON "idempotency_requests"("tenantId", "key");
