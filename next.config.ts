import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: false,
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["openai", "@aws/aurora-dsql-drizzle", "drizzle-orm"],
};

export default nextConfig;
