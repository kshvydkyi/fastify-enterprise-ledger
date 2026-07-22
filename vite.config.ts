import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    resolve: {
      // NodeNext ESM: source imports use `.js` while files are `.ts`.
      extensionAlias: {
        ".js": [".ts", ".js"],
      },
    },
    test: {
      environment: "node",
      include: ["test/**/*.test.ts"],
      env,
      fileParallelism: false,
      execArgv: ["--import", "tsx"],
      server: {
        deps: {
          inline: ["@fastify/autoload"],
        },
      },
    },
  };
});
