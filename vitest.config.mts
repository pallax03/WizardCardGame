import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*", "app"],
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: [
        "packages/*/src/**/*.ts",
        "app/src/features/**/model/**/*.ts",
        "app/src/features/**/store.ts",
      ],
      exclude: [
        "packages/*/src/index.ts",
        "packages/bot-dialogue/src/ports/ports.ts",
      ],
    },
  },
});
