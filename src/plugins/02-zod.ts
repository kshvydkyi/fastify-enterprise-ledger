import fastifySwagger from "@fastify/swagger";
import fastifySwaggerUI from "@fastify/swagger-ui";
import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

const swaggerZodPlugin: FastifyPluginAsync = async (fastify) => {
  await fastify.register(fastifySwagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Fastify Enterprise Ledger",
        description: "Enterprise ledger microservice API",
        version: "1.0.0",
      },
    },
    transform: jsonSchemaTransform,
  });

  await fastify.register(fastifySwaggerUI, {
    routePrefix: "/documentation",
  });
};

export default fp(swaggerZodPlugin, {
  name: "swagger-zod",
  dependencies: ["prisma"],
});
