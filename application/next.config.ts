import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@wizard/protocol"],
  output: process.env.STANDALONE_BUILD === "true" ? "standalone" : undefined,
};

export default nextConfig;
