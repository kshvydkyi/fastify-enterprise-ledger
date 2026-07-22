import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildContext,
  registerEventTableTruncationHooks,
} from "../helper.js";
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

describe.sequential("Event ingestion (integration)", () => {
  describe("POST /v1/events", () => {
    let app: FastifyInstance | undefined;
    let prevMax: string | undefined;
    let prevTimeout: string | undefined;
    registerEventTableTruncationHooks(() => app);

    beforeAll(async () => {
      prevMax = process.env["EVENT_BATCH_MAX_SIZE"];
      prevTimeout = process.env["EVENT_BATCH_TIMEOUT_MS"];
      process.env["EVENT_BATCH_MAX_SIZE"] = "10000";
      process.env["EVENT_BATCH_TIMEOUT_MS"] = "60000";
      app = (await buildContext()).app;
    });

    afterAll(async () => {
      if (app !== undefined) {
        await app.close();
        app = undefined;
      }
      restoreBatchEnv({ max: prevMax, timeout: prevTimeout });
    });

    const validBody = {
      tenantId: "tenant-1",
      idempotencyKey: "idem-1",
      crmUserId: "crm-user-1",
      action: "lead.created",
      payload: { foo: "bar" },
      timestamp: new Date().toISOString(),
      schemaVersion: 1,
    } as const;

    it("returns 202 immediately without persisting on the hot path (createMany deferred)", async () => {
      const instance = app;
      if (instance === undefined) {
        throw new Error("app not initialized");
      }
      const spy = vi.spyOn(instance.prisma.event, "createMany");
      const res = await instance.inject({
        method: "POST",
        url: "/v1/events",
        payload: { ...validBody, idempotencyKey: "idem-hot-path-1" },
      });
      expect(res.statusCode).toBe(202);
      expect(JSON.parse(res.body)).toEqual({ success: true });
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it("returns 400 with Zod issues when envelope fields are missing", async () => {
      const instance = app;
      if (instance === undefined) {
        throw new Error("app not initialized");
      }
      const res = await instance.inject({
        method: "POST",
        url: "/v1/events",
        payload: {
          idempotencyKey: "x",
          payload: {},
          timestamp: new Date().toISOString(),
        },
      });
      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body) as { errors: unknown };
      expect(Array.isArray(body.errors)).toBe(true);
      const paths = (body.errors as { path?: (string | number)[] }[]).map((e) =>
        e.path?.join("."),
      );
      expect(paths.some((p) => p === "tenantId")).toBe(true);
      expect(paths.some((p) => p === "action")).toBe(true);
      expect(paths.some((p) => p === "crmUserId")).toBe(true);
    });
  });

  describe("POST /v1/events — batch by size", () => {
    let app: FastifyInstance | undefined;
    let prevMax: string | undefined;
    let prevTimeout: string | undefined;
    registerEventTableTruncationHooks(() => app);

    beforeAll(async () => {
      prevMax = process.env["EVENT_BATCH_MAX_SIZE"];
      prevTimeout = process.env["EVENT_BATCH_TIMEOUT_MS"];
      process.env["EVENT_BATCH_MAX_SIZE"] = "3";
      process.env["EVENT_BATCH_TIMEOUT_MS"] = "60000";
      app = (await buildContext()).app;
    });

    afterAll(async () => {
      if (app !== undefined) {
        await app.close();
        app = undefined;
      }
      restoreBatchEnv({ max: prevMax, timeout: prevTimeout });
    });

    it("flushes exactly once via createMany with all rows when batch size is reached", async () => {
      const instance = app;
      if (instance === undefined) {
        throw new Error("app not initialized");
      }
      const spy = vi.spyOn(instance.prisma.event, "createMany");
      const ts = new Date().toISOString();
      for (let i = 0; i < 3; i += 1) {
        const res = await instance.inject({
          method: "POST",
          url: "/v1/events",
          payload: {
            tenantId: "t1",
            idempotencyKey: `idem-batch-${i}`,
            crmUserId: "u1",
            action: "a1",
            payload: { i },
            timestamp: ts,
          },
        });
        expect(res.statusCode).toBe(202);
      }
      await vi.waitUntil(() => spy.mock.calls.length >= 1, {
        interval: 5,
        timeout: 5000,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      const arg = spy.mock.calls[0]?.[0];
      expect(arg?.data).toHaveLength(3);
      spy.mockRestore();
    });
  });

  describe("POST /v1/events — batch by timeout", () => {
    let app: FastifyInstance | undefined;
    let prevMax: string | undefined;
    let prevTimeout: string | undefined;
    registerEventTableTruncationHooks(() => app);

    beforeAll(async () => {
      prevMax = process.env["EVENT_BATCH_MAX_SIZE"];
      prevTimeout = process.env["EVENT_BATCH_TIMEOUT_MS"];
      process.env["EVENT_BATCH_MAX_SIZE"] = "1000";
      process.env["EVENT_BATCH_TIMEOUT_MS"] = "50";
      app = (await buildContext()).app;
    });

    afterAll(async () => {
      if (app !== undefined) {
        await app.close();
        app = undefined;
      }
      restoreBatchEnv({ max: prevMax, timeout: prevTimeout });
    });

    it("flushes a single event after debounce window", async () => {
      const instance = app;
      if (instance === undefined) {
        throw new Error("app not initialized");
      }
      const spy = vi.spyOn(instance.prisma.event, "createMany");
      const res = await instance.inject({
        method: "POST",
        url: "/v1/events",
        payload: {
          tenantId: "t1",
          idempotencyKey: "idem-timeout-1",
          crmUserId: "u1",
          action: "a1",
          payload: {},
          timestamp: new Date().toISOString(),
        },
      });
      expect(res.statusCode).toBe(202);
      expect(spy).not.toHaveBeenCalled();
      await vi.waitUntil(() => spy.mock.calls.length >= 1, {
        interval: 5,
        timeout: 5000,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0]?.[0]?.data).toHaveLength(1);
      spy.mockRestore();
    });
  });
});
