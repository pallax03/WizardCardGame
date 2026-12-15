import { execFileSync } from "node:child_process";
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

  if (
    !process.env.SUPABASE_SECRET_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("http://127.0.0.1")
  ) {
    try {
      const out = execFileSync("supabase", ["status", "-o", "env"], {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const match = out.match(/^SECRET_KEY="?([^"\r\n]+)"?$/m);
      if (match?.[1]) process.env.SUPABASE_SECRET_KEY = match[1];
    } catch {
      // Local Supabase not running; translations fall back to empty map.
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
