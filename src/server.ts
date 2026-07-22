import "dotenv/config";
import { buildApp } from "./app.js";

function parsePort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0 || n > 65_535) {
    throw new TypeError(`Invalid PORT: ${raw}`);
  }
  return n;
}

const host = process.env["HOST"] ?? "0.0.0.0";
const port = parsePort(process.env["PORT"], 3000);

const app = await buildApp();

await app.listen({ host, port });
app.log.info({ host, port }, "server listening");

let isShuttingDown = false;

const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
for (const signal of signals) {
  process.on(signal, async () => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    app.log.info(
      `[INFO] Received ${signal} signal. Initiating graceful shutdown...`,
    );
    try {
      await app.close();
      app.log.info("[INFO] Process exited cleanly with code 0.");
      process.exit(0);
    } catch (err) {
      app.log.error(err, "[ERROR] Error during graceful shutdown:");
      process.exit(1);
    }
  });
}
