import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { Pool } from "pg";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

const prismaPlugin: FastifyPluginAsync = async (fastify) => {
  const connectionString = process.env["DATABASE_URL"];
  if (connectionString === undefined || connectionString === "") {
    throw new Error("DATABASE_URL is required to initialize PrismaClient");
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({
    adapter,
    log:
      process.env["NODE_ENV"] === "development"
        ? ["query", "error", "warn"]
        : ["error", "warn"],
  });

  fastify.decorate("prisma", prisma);

  fastify.addHook("onClose", async (instance) => {
    instance.log.info("[INFO] Disconnecting Prisma client and closing pool...");
    try {
      await instance.prisma.$disconnect();
    } finally {
      await pool.end();
    }
    instance.log.info("[INFO] Prisma disconnected.");
  });
};

export default fp(prismaPlugin, {
  name: "prisma",
});
