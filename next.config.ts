import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["read-excel-file"],
  images: {
    minimumCacheTTL: 86_400,
    remotePatterns: process.env.NEXT_PUBLIC_SUPABASE_URL ? [
      new URL("/storage/v1/object/public/tournament-logos/**", process.env.NEXT_PUBLIC_SUPABASE_URL),
    ] : [],
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
  async rewrites() {
    return {
      beforeFiles: [{
        source: "/",
        has: [{ type: "host", value: "pbknw.com" }],
        destination: "/welcome",
      }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
