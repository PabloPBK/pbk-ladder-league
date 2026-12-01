import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
