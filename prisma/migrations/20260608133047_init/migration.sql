-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestId" TEXT NOT NULL,
    "crmUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_requests" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "responseBody" JSONB,
    "responseStatus" INTEGER,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "events_idempotencyKey_key" ON "events"("idempotencyKey");

-- CreateIndex
CREATE INDEX "idx_event_crm_user_timestamp_desc" ON "events"("crmUserId", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "idx_event_action_timestamp_desc" ON "events"("action", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "idx_event_timestamp" ON "events"("timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_requests_key_key" ON "idempotency_requests"("key");

-- CreateIndex
CREATE INDEX "idx_idempotency_request_created_at" ON "idempotency_requests"("createdAt");
