import { Prisma } from "@prisma/client";
import fp from "fastify-plugin";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";

declare module "fastify" {
  interface FastifyRequest {
    idempotencyLockId?: string;
  }

  interface FastifyContextConfig {
    idempotent?: boolean;
  }
}

const CONFLICT_BODY = {
  error: "Conflict",
  message:
    "An identical request is currently being processed. Please retry shortly.",
} as const;

function readHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (
    Array.isArray(value) &&
    typeof value[0] === "string" &&
    value[0].length > 0
  ) {
    return value[0];
  }
  return undefined;
}

function readBodyString(
  body: unknown,
  field: string,
): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const value = (body as Record<string, unknown>)[field];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function shouldApplyIdempotency(request: FastifyRequest): boolean {
  if (request.routeOptions.config.idempotent === true) {
    return true;
  }
  return (
    readHeaderValue(request.headers["x-idempotency-key"]) !== undefined ||
    readHeaderValue(request.headers["x-tenant-id"]) !== undefined ||
    readBodyString(request.body, "idempotencyKey") !== undefined ||
    readBodyString(request.body, "tenantId") !== undefined
  );
}

function readIdempotencyContext(request: FastifyRequest): {
  tenantId: string;
  key: string;
} | undefined {
  const tenantId =
    readHeaderValue(request.headers["x-tenant-id"]) ??
    readBodyString(request.body, "tenantId");
  const key =
    readHeaderValue(request.headers["x-idempotency-key"]) ??
    readBodyString(request.body, "idempotencyKey");

  if (tenantId === undefined || key === undefined) {
    return undefined;
  }

  return { tenantId, key };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function sendConflict(reply: FastifyReply): FastifyReply {
  return reply
    .code(409)
    .header("content-type", "application/json; charset=utf-8")
    .serializer((body) => JSON.stringify(body))
    .send(CONFLICT_BODY);
}

function sendCachedResponse(
  reply: FastifyReply,
  record: {
    responseStatus: number | null;
    responseBody: Prisma.JsonValue | null;
  },
): FastifyReply {
  return reply
    .code(record.responseStatus ?? 200)
    .header("x-cache", "HIT")
    .header("content-type", "application/json; charset=utf-8")
    .serializer((body) => JSON.stringify(body))
    .send(record.responseBody ?? null);
}

function parseResponsePayload(payload: unknown): Prisma.InputJsonValue {
  if (typeof payload === "string") {
    try {
      return JSON.parse(payload) as Prisma.InputJsonValue;
    } catch {
      return payload;
    }
  }
  return payload as Prisma.InputJsonValue;
}

const idempotencyPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", async (request, reply) => {
    if (!shouldApplyIdempotency(request)) {
      return;
    }

    const context = readIdempotencyContext(request);
    if (context === undefined) {
      return;
    }

    const existing = await fastify.prisma.idempotencyRequest.findFirst({
      where: {
        tenantId: context.tenantId,
        key: context.key,
      },
    });

    if (existing?.status === "COMPLETED") {
      return sendCachedResponse(reply, existing);
    }

    if (existing?.status === "PROCESSING") {
      return sendConflict(reply);
    }

    try {
      const lock = await fastify.prisma.idempotencyRequest.create({
        data: {
          tenantId: context.tenantId,
          key: context.key,
          status: "PROCESSING",
        },
      });
      request.idempotencyLockId = lock.id;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return sendConflict(reply);
      }
      throw error;
    }
  });

  fastify.addHook("onSend", async (request, reply, payload) => {
    const lockId = request.idempotencyLockId;
    if (lockId === undefined) {
      return payload;
    }

    if (reply.statusCode >= 400) {
      await fastify.prisma.idempotencyRequest.delete({
        where: { id: lockId },
      });
      return payload;
    }

    await fastify.prisma.idempotencyRequest.update({
      where: { id: lockId },
      data: {
        status: "COMPLETED",
        responseStatus: reply.statusCode,
        responseBody: parseResponsePayload(payload),
      },
    });

    return payload;
  });
};

export default fp(idempotencyPlugin, {
  name: "idempotency",
  dependencies: ["prisma"],
});
