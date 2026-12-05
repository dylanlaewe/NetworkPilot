import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ? { devIndicators: false as const } : {}),
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
