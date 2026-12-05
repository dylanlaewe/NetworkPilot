import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const output = join(root, "dist", "NetworkPilot-Personal-macOS-arm64.zip");
const homeRelativeRoot = root.startsWith(`${process.env.HOME}/`)
  ? `~/${root.slice(process.env.HOME.length + 1)}`
  : root;

if (process.platform !== "darwin" || process.arch !== "arm64")
  throw new Error("The macOS launcher must be built on Apple Silicon macOS.");
if (Number(process.versions.node.split(".")[0]) < 22)
  throw new Error("Node.js 22 or newer is required to build the launcher.");

const stage = mkdtempSync(join(tmpdir(), "networkpilot-launcher-build-"));
const app = join(stage, "NetworkPilot Personal.app");
const contents = join(app, "Contents");
const macos = join(contents, "MacOS");
const resources = join(contents, "Resources");

try {
  mkdirSync(macos, { recursive: true });
  mkdirSync(resources, { recursive: true });

  const plist = readFileSync(join(root, "launcher", "Info.plist"), "utf8").replaceAll(
    "__VERSION__",
    packageJson.version,
  );
  writeFileSync(join(contents, "Info.plist"), plist);
  copyFileSync(
    join(root, "launcher", "networkpilot-personal.sh"),
    join(macos, "networkpilot-personal"),
  );
  chmodSync(join(macos, "networkpilot-personal"), 0o755);
  writeFileSync(join(resources, "project-root"), `${homeRelativeRoot}\n`, { mode: 0o644 });
  writeFileSync(
    join(resources, "Requirements.txt"),
    [
      "NetworkPilot Personal launcher requirements",
      "",
      "- Apple Silicon Mac running macOS 14 or newer",
      "- Node.js 22 or newer with an arm64 runtime",
      `- NetworkPilot checkout at ${homeRelativeRoot}`,
      "- npm install and npm run build completed in that checkout",
      "",
      "The launcher never installs dependencies, builds, migrates, or seeds data.",
      "It binds only to 127.0.0.1 on its dedicated local port.",
      "",
    ].join("\n"),
  );

  const iconset = join(stage, "NetworkPilot.iconset");
  mkdirSync(iconset);
  const iconSource = join(root, "public", "brand", "pwa-512.png");
  const sizes = [
    [16, "icon_16x16.png"],
    [32, "icon_16x16@2x.png"],
    [32, "icon_32x32.png"],
    [64, "icon_32x32@2x.png"],
    [128, "icon_128x128.png"],
    [256, "icon_128x128@2x.png"],
    [256, "icon_256x256.png"],
    [512, "icon_256x256@2x.png"],
    [512, "icon_512x512.png"],
    [1024, "icon_512x512@2x.png"],
  ];
  for (const [size, name] of sizes)
    execFileSync("/usr/bin/sips", ["-z", String(size), String(size), iconSource, "--out", join(iconset, name)], {
      stdio: "ignore",
    });
  execFileSync("/usr/bin/iconutil", ["-c", "icns", iconset, "-o", join(resources, "NetworkPilot.icns")]);

  execFileSync("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", app]);
  execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);

  mkdirSync(dirname(output), { recursive: true });
  rmSync(output, { force: true });
  execFileSync("/usr/bin/ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", app, output]);

  const digest = createHash("sha256").update(readFileSync(output)).digest("hex");
  process.stdout.write(`${output}\nsha256 ${digest}\n`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
