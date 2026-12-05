import type { NextConfig } from "next";
import {execFileSync} from "node:child_process";

function personalBuildRevision() {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {encoding:"utf8", stdio:["ignore","pipe","ignore"]}).trim();
  } catch { return "local"; }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_NETWORKPILOT_BUILD_REVISION: personalBuildRevision() },
  ...(process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ? { devIndicators: false as const } : {}),
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
