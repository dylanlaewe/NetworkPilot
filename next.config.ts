import type { NextConfig } from "next";
import {execFileSync} from "node:child_process";

function personalBuildRevision() {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {encoding:"utf8", stdio:["ignore","pipe","ignore"]}).trim();
  } catch { return "local"; }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.NETWORKPILOT_PRIVATE_BUILD === "true" ? { distDir: "artifacts/personal-next" } :
    /^[a-z][a-z0-9-]{0,31}$/.test(process.env.NETWORKPILOT_PRIVATE_BUILD ?? "")
      ? { distDir: `artifacts/personal-next-${process.env.NETWORKPILOT_PRIVATE_BUILD}` } : {}),
  env: { NEXT_PUBLIC_NETWORKPILOT_BUILD_REVISION: personalBuildRevision() },
  ...(process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ? { devIndicators: false as const } : {}),
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
