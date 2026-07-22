import { afterEach, describe, expect, it, vi } from "vitest";
import { buildContext } from "../helper.js";
import type { EventBatcher } from "../../src/utils/event-batcher.js";
import type { FastifyInstance } from "fastify";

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

describe.sequential("EventBatcher plugin (integration)", () => {
  const prevEnv = {
    max: process.env["EVENT_BATCH_MAX_SIZE"],
    timeout: process.env["EVENT_BATCH_TIMEOUT_MS"],
  };

  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
    restoreBatchEnv(prevEnv);
  });

  it("exposes a single root-scoped eventBatcher shared by route handlers", async () => {
    process.env["EVENT_BATCH_MAX_SIZE"] = "10000";
    process.env["EVENT_BATCH_TIMEOUT_MS"] = "60000";
    app = (await buildContext()).app;

    let requestScopedBatcher: EventBatcher | undefined;

    app.addHook("preHandler", async (request) => {
      if (request.method === "POST" && request.url === "/v1/events") {
        requestScopedBatcher = request.server.eventBatcher;
      }
    });

    const res = await app.inject({
      method: "POST",
      url: "/v1/events",
      payload: {
        tenantId: "tenant-batcher-scope",
        idempotencyKey: "idem-batcher-scope",
        crmUserId: "crm-user-scope",
        action: "lead.created",
        payload: {},
        timestamp: new Date().toISOString(),
      },
    });

    expect(res.statusCode).toBe(202);
    expect(requestScopedBatcher).toBeDefined();
    expect(requestScopedBatcher).toBe(app.eventBatcher);
  });

  it("routes push events onto the root batcher flushed by onClose", async () => {
    process.env["EVENT_BATCH_MAX_SIZE"] = "10000";
    process.env["EVENT_BATCH_TIMEOUT_MS"] = "60000";
    app = (await buildContext()).app;

    await app.prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "events", "idempotency_requests" RESTART IDENTITY CASCADE`,
    );

    const pushSpy = vi.spyOn(app.eventBatcher, "push");
    const createManySpy = vi.spyOn(app.prisma.event, "createMany");

    const res = await app.inject({
      method: "POST",
      url: "/v1/events",
      payload: {
        tenantId: "tenant-batcher-flush",
        idempotencyKey: "idem-batcher-flush",
        crmUserId: "crm-user-flush",
        action: "lead.created",
        payload: { ok: true },
        timestamp: new Date().toISOString(),
      },
    });

    expect(res.statusCode).toBe(202);
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(createManySpy).not.toHaveBeenCalled();

    await app.close();
    app = undefined;

    expect(createManySpy).toHaveBeenCalledTimes(1);
    expect(createManySpy.mock.calls[0]?.[0]?.data).toHaveLength(1);

    pushSpy.mockRestore();
    createManySpy.mockRestore();
  });
});
