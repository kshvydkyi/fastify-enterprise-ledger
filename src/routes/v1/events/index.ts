import type { LedgerEventInsert } from "../../../utils/event-batcher.js";
import type { Prisma } from "@prisma/client";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ingestEventRouteSchema } from "./schema.js";

function readRequestIdHeader(
  value: string | string[] | undefined,
): string {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].length > 0) {
    return value[0];
  }
  return "unknown";
}

const eventsV1Plugin: FastifyPluginAsyncZod = async (fastify, _opts) => {
  fastify.post(
    "/",
    {
      config: { idempotent: true },
      schema: ingestEventRouteSchema,
    },
    async (request, reply) => {
      const body = request.body;
      const requestId = readRequestIdHeader(request.headers["x-request-id"]);

      const row: LedgerEventInsert = {
        idempotencyKey: body.idempotencyKey,
        tenantId: body.tenantId,
        schemaVersion: body.schemaVersion,
        requestId,
        crmUserId: body.crmUserId,
        action: body.action,
        payload: body.payload as Prisma.InputJsonValue,
        timestamp: new Date(body.timestamp),
      };

      fastify.eventBatcher.push(row);
      return reply.status(202).send({ success: true });
    },
  );
};

export default eventsV1Plugin;
