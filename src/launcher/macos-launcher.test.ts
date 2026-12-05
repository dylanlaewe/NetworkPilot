import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("NetworkPilot Personal macOS launcher", () => {
  it("binds only to loopback and refuses an unowned listener", () => {
    const launcher = source("launcher/networkpilot-personal.sh");
    expect(launcher).toContain("--hostname 127.0.0.1");
    expect(launcher).toContain("HOSTNAME=127.0.0.1");
    expect(launcher).toContain("server_is_owned");
    expect(launcher).toContain("already in use by another process");
    expect(launcher).not.toContain("0.0.0.0");
  });

  it("requires an existing build and never installs, builds, migrates, or seeds", () => {
    const launcher = source("launcher/networkpilot-personal.sh");
    expect(launcher).toContain(".next/BUILD_ID");
    expect(launcher).toContain("Node.js 22 or newer is required");
    expect(launcher).not.toMatch(/^\s*(?:exec\s+)?npm (?:install|run build|run db:migrate|run db:seed)/m);
  });

  it("packages an ad-hoc signed Apple Silicon app from the existing manifest assets", () => {
    const build = source("scripts/build-macos-launcher.mjs");
    const plist = source("launcher/Info.plist");
    expect(build).toContain("pwa-512.png");
    expect(build).toContain('\"--sign\", \"-\"');
    expect(plist).toContain("<string>arm64</string>");
    expect(plist).toContain("com.networkpilot.personal");
  });
});
