import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildContext,
  registerIdempotencyTableTruncationHooks,
} from "../helper.js";
import type { FastifyInstance } from "fastify";

describe.sequential("Idempotency plugin (integration)", () => {
  let app: FastifyInstance | undefined;
  let prevMax: string | undefined;
  let prevTimeout: string | undefined;
  registerIdempotencyTableTruncationHooks(() => app);

  const tenantId = "tenant-123";
  const idempotencyKey = "key-abc";

  const validEventBody = {
    tenantId: "tenant-1",
    idempotencyKey: "event-idem-1",
    crmUserId: "crm-user-1",
    action: "lead.created",
    payload: { foo: "bar" },
    timestamp: new Date().toISOString(),
    schemaVersion: 1,
  } as const;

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
    if (prevMax === undefined) {
      delete process.env["EVENT_BATCH_MAX_SIZE"];
    } else {
      process.env["EVENT_BATCH_MAX_SIZE"] = prevMax;
    }
    if (prevTimeout === undefined) {
      delete process.env["EVENT_BATCH_TIMEOUT_MS"];
    } else {
      process.env["EVENT_BATCH_TIMEOUT_MS"] = prevTimeout;
    }
  });

  it("creates a PROCESSING lock then finalizes to COMPLETED on a new request", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }

    const res = await instance.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        "x-tenant-id": tenantId,
        "x-idempotency-key": idempotencyKey,
      },
      payload: validEventBody,
    });

    expect(res.statusCode).toBe(202);
    expect(JSON.parse(res.body)).toEqual({ success: true });

    const record = await instance.prisma.idempotencyRequest.findFirst({
      where: { tenantId, key: idempotencyKey },
    });

    expect(record).not.toBeNull();
    expect(record?.status).toBe("COMPLETED");
    expect(record?.responseStatus).toBe(202);
    expect(record?.responseBody).toEqual({ success: true });
  });

  it("returns 409 immediately when an identical request is in-flight", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }

    await instance.prisma.idempotencyRequest.create({
      data: {
        tenantId,
        key: idempotencyKey,
        status: "PROCESSING",
      },
    });

    const pushSpy = vi.spyOn(instance.eventBatcher, "push");

    const res = await instance.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        "x-tenant-id": tenantId,
        "x-idempotency-key": idempotencyKey,
      },
      payload: validEventBody,
    });

    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body)).toEqual({
      error: "Conflict",
      message:
        "An identical request is currently being processed. Please retry shortly.",
    });
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  it("replays a cached COMPLETED response with x-cache: HIT", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }

    await instance.prisma.idempotencyRequest.create({
      data: {
        tenantId,
        key: idempotencyKey,
        status: "COMPLETED",
        responseStatus: 202,
        responseBody: { success: true, cached: true },
      },
    });

    const pushSpy = vi.spyOn(instance.eventBatcher, "push");

    const res = await instance.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        "x-tenant-id": tenantId,
        "x-idempotency-key": idempotencyKey,
      },
      payload: validEventBody,
    });

    expect(res.statusCode).toBe(202);
    expect(JSON.parse(res.body)).toEqual({ success: true, cached: true });
    expect(res.headers["x-cache"]).toBe("HIT");
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();
  });

  it("replays a natural repeat request with x-cache: HIT after the first completes", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }

    const repeatKey = "repeat-key-1";
    const headers = {
      "x-tenant-id": tenantId,
      "x-idempotency-key": repeatKey,
    };

    const pushSpy = vi.spyOn(instance.eventBatcher, "push");

    const first = await instance.inject({
      method: "POST",
      url: "/v1/events",
      headers,
      payload: validEventBody,
    });

    const second = await instance.inject({
      method: "POST",
      url: "/v1/events",
      headers,
      payload: validEventBody,
    });

    expect(first.statusCode).toBe(202);
    expect(first.headers["x-cache"]).toBeUndefined();
    expect(second.statusCode).toBe(202);
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(JSON.parse(second.body)).toEqual({ success: true });
    expect(pushSpy).toHaveBeenCalledTimes(1);
    pushSpy.mockRestore();
  });

  it("replays body-only idempotency keys with x-cache: HIT", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }

    const bodyPayload = {
      ...validEventBody,
      tenantId: "tenant-body-only",
      idempotencyKey: "body-only-key-1",
    };

    const pushSpy = vi.spyOn(instance.eventBatcher, "push");

    const first = await instance.inject({
      method: "POST",
      url: "/v1/events",
      payload: bodyPayload,
    });

    const second = await instance.inject({
      method: "POST",
      url: "/v1/events",
      payload: bodyPayload,
    });

    expect(first.statusCode).toBe(202);
    expect(first.headers["x-cache"]).toBeUndefined();
    expect(second.statusCode).toBe(202);
    expect(second.headers["x-cache"]).toBe("HIT");
    expect(JSON.parse(second.body)).toEqual({ success: true });
    expect(pushSpy).toHaveBeenCalledTimes(1);
    pushSpy.mockRestore();
  });
});
