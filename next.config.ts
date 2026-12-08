import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sqlite3"],
  outputFileTracingIncludes: {
    "/*": ["./db/migrations/**/*.sql"],
  },
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
