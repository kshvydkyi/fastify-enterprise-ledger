import { config } from "dotenv";
import { resolve } from "node:path";
import { buildApp } from "../dist/app.js";

config({ path: resolve(process.cwd(), ".env") });

const UNSAFE_INTEGER = 9007199254740991;

function collectInvalidStatusCodeExamples(value, path, found) {
  if (value === null || typeof value !== "object") {
    return;
  }

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      collectInvalidStatusCodeExamples(value[index], `${path}[${index}]`, found);
    }
    return;
  }

  for (const [key, nested] of Object.entries(value)) {
    const nestedPath = path.length > 0 ? `${path}.${key}` : key;

    if (key === "statusCode" && typeof nested === "object" && nested !== null) {
      const statusCodeSchema = nested;
      const example =
        "example" in statusCodeSchema ? statusCodeSchema.example : undefined;
      const minimum =
        "minimum" in statusCodeSchema ? statusCodeSchema.minimum : undefined;

      if (
        example === UNSAFE_INTEGER ||
        example === -UNSAFE_INTEGER ||
        minimum === UNSAFE_INTEGER ||
        minimum === -UNSAFE_INTEGER
      ) {
        found.push({ path: nestedPath, schema: statusCodeSchema });
      }
    }

    collectInvalidStatusCodeExamples(nested, nestedPath, found);
  }
}

const app = await buildApp();
await app.ready();

try {
  const spec = app.swagger();
  const invalidStatusCodes = [];
  collectInvalidStatusCodeExamples(spec, "", invalidStatusCodes);

  if (invalidStatusCodes.length > 0) {
    console.error("Swagger spec contains invalid statusCode examples:");
    for (const entry of invalidStatusCodes) {
      console.error(`  - ${entry.path}: ${JSON.stringify(entry.schema)}`);
    }
    process.exitCode = 1;
  } else {
    console.log("Swagger spec statusCode examples look valid.");
  }
} finally {
  await app.close();
}
