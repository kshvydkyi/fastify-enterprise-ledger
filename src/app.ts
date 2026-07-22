import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import autoLoad from "@fastify/autoload";
import Fastify from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { ZodError } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * When true, autoload should pick up `.ts` sources (Vitest, `tsx`, Node with TS, etc.).
 * When false, only compiled `.js` (and friends) under `dist/` are loaded.
 */
const loadTypeScriptAutoloadEntries =
  import.meta.url.endsWith(".ts") ||
  process.env["NODE_ENV"] === "test" ||
  process.env["VITEST"] === "true" ||
  process.env["VITEST_WORKER_ID"] !== undefined;

/**
 * `matchFilter` receives a **POSIX-style path relative to the autoload `dir`**, e.g. `/a-prisma.ts`.
 * @see https://github.com/fastify/fastify-autoload/blob/main/lib/find-plugins.js
 */
function autoloadEntryMatch(relativeUnixPath: string): boolean {
  if (relativeUnixPath.endsWith(".d.ts")) {
    return false;
  }
  if (
    relativeUnixPath.includes(".test.") ||
    relativeUnixPath.includes(".spec.")
  ) {
    return false;
  }
  if (loadTypeScriptAutoloadEntries) {
    return /\.(?:ts|mts|cts|js|mjs|cjs)$/iu.test(relativeUnixPath);
  }
  return /\.(?:js|mjs|cjs)$/iu.test(relativeUnixPath);
}

const autoloadCommonOptions = {
  forceESM: false,
  matchFilter: (relativePath: string) => autoloadEntryMatch(relativePath),
} as const;

export async function buildApp() {
  const app = Fastify({
    logger: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({ errors: error.issues });
    }
    if (error instanceof Error && error.cause instanceof ZodError) {
      return reply.status(400).send({ errors: error.cause.issues });
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      const errors = error.validation.map((issue) => ({
        ...issue,
        path: issue.instancePath
          .split("/")
          .filter((segment: string) => segment.length > 0),
      }));
      return reply.status(400).send({ errors });
    }
    const statusCode =
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof (error as { statusCode: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, "unhandled error");
    }
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    const name = error instanceof Error ? error.name : "Error";
    return reply.status(statusCode).send({
      statusCode,
      error: name,
      message,
    });
  });

  await app.register(autoLoad, {
    ...autoloadCommonOptions,
    dir: join(__dirname, "plugins"),
  });

  await app.register(autoLoad, {
    ...autoloadCommonOptions,
    dir: join(__dirname, "routes"),
    routeParams: true,
  });

  return app;
}
