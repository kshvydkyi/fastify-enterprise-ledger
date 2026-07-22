import { config } from "dotenv";
import { afterEach, beforeEach } from "vitest";
import { resolve } from "node:path";
import { buildApp } from "../src/app.js";
import type { FastifyInstance } from "fastify";

config({ path: resolve(process.cwd(), ".env.test") });

async function truncateEvents(app: FastifyInstance): Promise<void> {
  await app.prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "events" RESTART IDENTITY CASCADE`,
  );
}

async function truncateIdempotencyRequests(app: FastifyInstance): Promise<void> {
  await app.prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "idempotency_requests" RESTART IDENTITY CASCADE`,
  );
}

/**
 * Boots Fastify for integration tests. Call **only** from `beforeAll`.
 */
export async function buildContext(): Promise<{ app: FastifyInstance }> {
  return { app: await buildApp() };
}

/**
 * Registers DB isolation hooks on the **current** `describe` suite.
 * Must be invoked synchronously at suite definition time (not inside `beforeAll`).
 */
export function registerEventTableTruncationHooks(
  getApp: () => FastifyInstance | undefined,
): void {
  beforeEach(async () => {
    const app = getApp();
    if (app !== undefined) {
      await truncateEvents(app);
    }
  });

  afterEach(async () => {
    const app = getApp();
    if (app !== undefined) {
      await truncateEvents(app);
    }
  });
}

/**
 * Truncates `idempotency_requests` before/after each test in the current suite.
 */
export function registerIdempotencyTableTruncationHooks(
  getApp: () => FastifyInstance | undefined,
): void {
  beforeEach(async () => {
    const app = getApp();
    if (app !== undefined) {
      await truncateIdempotencyRequests(app);
    }
  });

  afterEach(async () => {
    const app = getApp();
    if (app !== undefined) {
      await truncateIdempotencyRequests(app);
    }
  });
}
