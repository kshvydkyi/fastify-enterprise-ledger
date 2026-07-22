import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { EventBatcher } from "../utils/event-batcher.js";

declare module "fastify" {
  interface FastifyInstance {
    eventBatcher: EventBatcher;
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) {
    return fallback;
  }
  return n;
}

const batcherPlugin: FastifyPluginAsync = async (fastify) => {
  const maxBatchSize = parsePositiveInt(
    process.env["EVENT_BATCH_MAX_SIZE"],
    1000,
  );
  const timeoutMs = parsePositiveInt(
    process.env["EVENT_BATCH_TIMEOUT_MS"],
    500,
  );

  const batcher = new EventBatcher({
    prisma: fastify.prisma,
    maxBatchSize,
    timeoutMs,
    logger: fastify.log,
  });

  fastify.decorate("eventBatcher", batcher);

  fastify.addHook("onClose", async (instance) => {
    instance.log.info(
      "[INFO] Graceful shutdown: flushing pending in-memory events to PostgreSQL...",
    );
    await instance.eventBatcher.flush();
    instance.log.info("[INFO] Batcher drained successfully.");
  });
};

export default fp(batcherPlugin, {
  name: "event-batcher",
  dependencies: ["prisma"],
});
