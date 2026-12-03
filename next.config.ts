import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
