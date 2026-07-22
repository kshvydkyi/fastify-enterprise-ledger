import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

function restoreBatchEnv(
  prev: Readonly<{
    max?: string | undefined;
    timeout?: string | undefined;
  }>,
): void {
  if (prev.max === undefined) {
    delete process.env["EVENT_BATCH_MAX_SIZE"];
  } else {
    process.env["EVENT_BATCH_MAX_SIZE"] = prev.max;
  }
  if (prev.timeout === undefined) {
    delete process.env["EVENT_BATCH_TIMEOUT_MS"];
  } else {
    process.env["EVENT_BATCH_TIMEOUT_MS"] = prev.timeout;
  }
}

async function createVerificationClient(): Promise<{
  prisma: PrismaClient;
  pool: Pool;
}> {
  const connectionString = process.env["DATABASE_URL"];
  if (connectionString === undefined || connectionString === "") {
    throw new Error("DATABASE_URL is required for verification client");
  }
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter, log: ["error"] });
  return { prisma, pool };
}

describe.sequential("EventBatcher memory drainage on app.close()", () => {
  const prevEnv = {
    max: process.env["EVENT_BATCH_MAX_SIZE"],
    timeout: process.env["EVENT_BATCH_TIMEOUT_MS"],
  };

  afterEach(() => {
    restoreBatchEnv(prevEnv);
  });

  it("persists all in-memory queued events during graceful shutdown", async () => {
    process.env["EVENT_BATCH_MAX_SIZE"] = "10000";
    process.env["EVENT_BATCH_TIMEOUT_MS"] = "60000";

    const { prisma: verifyPrisma, pool } = await createVerificationClient();
    try {
      await verifyPrisma.$executeRawUnsafe(
        `TRUNCATE TABLE "events", "idempotency_requests" RESTART IDENTITY CASCADE`,
      );

      const app = await buildApp();
      const createManySpy = vi.spyOn(app.prisma.event, "createMany");

      const ts = new Date().toISOString();
      for (let i = 0; i < 5; i += 1) {
        const res = await app.inject({
          method: "POST",
          url: "/v1/events",
          payload: {
            tenantId: "tenant-drain",
            idempotencyKey: `idem-drain-${i}`,
            crmUserId: "crm-user-drain",
            action: "lead.created",
            payload: { index: i },
            timestamp: ts,
          },
        });
        expect(res.statusCode).toBe(202);
      }

      expect(createManySpy).not.toHaveBeenCalled();

      const beforeClose = await verifyPrisma.event.findMany({
        where: { tenantId: "tenant-drain" },
      });
      expect(beforeClose).toHaveLength(0);

      await app.close();

      const afterClose = await verifyPrisma.event.findMany({
        where: { tenantId: "tenant-drain" },
        orderBy: { idempotencyKey: "asc" },
      });
      expect(afterClose).toHaveLength(5);
      expect(afterClose.map((row) => row.idempotencyKey)).toEqual([
        "idem-drain-0",
        "idem-drain-1",
        "idem-drain-2",
        "idem-drain-3",
        "idem-drain-4",
      ]);

      createManySpy.mockRestore();
    } finally {
      await verifyPrisma.$disconnect();
      await pool.end();
    }
  });
});
