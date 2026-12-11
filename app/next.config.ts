import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

if (process.env.NODE_ENV === "development") {
  const repoRoot = path.resolve(import.meta.dirname, "..");
  for (const file of [".env", ".env.example"]) {
    const envPath = path.join(repoRoot, file);
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath);
    }
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ["@wizard/protocol", "@wizard/bot-dialogue"],
  output: process.env.STANDALONE_BUILD === "true" ? "standalone" : undefined,
  env: {
    ENGINE_HTTP_PORT: process.env.HTTP_PORT ?? "5001",
    ENGINE_WS_PORT: process.env.WS_PORT ?? "5002",
  },
};

export default nextConfig;
