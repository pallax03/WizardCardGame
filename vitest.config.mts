import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/protocol", "packages/bot-dialogue/*", "app"],
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: [
        "packages/protocol/src/**/*.ts",
        "packages/bot-dialogue/*/src/**/*.ts",
        "app/src/features/**/model/**/*.ts",
        "app/src/features/**/store.ts",
      ],
      exclude: [
        "packages/protocol/src/index.ts",
        "packages/bot-dialogue/*/src/index.ts",
        "packages/bot-dialogue/core/src/engine/ports.ts",
      ],
    },
    exclude: [
      "**/node_modules/**",
      "packages/bot-dialogue/worker/test/**/*.integration.test.ts",
    ],
  },
});
