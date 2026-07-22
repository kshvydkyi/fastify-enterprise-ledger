import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

const healthOkResponseSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.iso.datetime(),
});

const healthPlugin: FastifyPluginAsyncZod = async (fastify, _opts) => {
  fastify.get(
    "/",
    {
      schema: {
        tags: ["health"],
        description: "Service health check",
        response: {
          200: healthOkResponseSchema,
        },
      },
    },
    async () => ({
      status: "ok" as const,
      timestamp: new Date().toISOString(),
    }),
  );
};

export default healthPlugin;
