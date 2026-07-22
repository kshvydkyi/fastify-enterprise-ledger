import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildContext } from "./helper.js";
import type { FastifyInstance } from "fastify";

describe("buildApp + autoload", () => {
  let app: FastifyInstance | undefined;

  beforeAll(async () => {
    const ctx = await buildContext();
    app = ctx.app;
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
  });

  it("GET /health returns validated payload", async () => {
    const instance = app;
    if (instance === undefined) {
      throw new Error("app not initialized");
    }
    const res = await instance.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { status: string; timestamp: string };
    expect(body.status).toBe("ok");
    expect(typeof body.timestamp).toBe("string");
  });
});
