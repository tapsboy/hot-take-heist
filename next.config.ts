import type { NextConfig } from "next";

// Cache Components is intentionally off: every page here is live game state
// delivered over Supabase Realtime, and API routes opt out of caching with
// `export const dynamic = "force-dynamic"`, which Cache Components disallows.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
