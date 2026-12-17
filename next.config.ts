import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.KT_RELEASE_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
