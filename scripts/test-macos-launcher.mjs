import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const artifact = join(root, "dist", "NetworkPilot-Personal-macOS-arm64.zip");
if (process.platform !== "darwin" || process.arch !== "arm64")
  throw new Error("Launcher acceptance requires Apple Silicon macOS.");
if (!existsSync(artifact)) throw new Error(`Launcher artifact missing: ${artifact}`);

function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function protectedFiles() {
  const files = [];
  const visit = (directory) => {
    if (!existsSync(directory)) return;
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      const stat = statSync(path);
      if (stat.isDirectory()) visit(path);
      else if (/\.(?:sqlite|db)(?:-(?:wal|shm))?$/.test(name) || directory.includes(`${join("data", "resumes")}`)) files.push(path);
    }
  };
  visit(join(root, "data"));
  return new Map(files.sort().map((path) => [path, hashFile(path)]));
}

async function freePort() {
  return await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("test-port-unavailable"));
      server.close(() => resolvePort(address.port));
    });
  });
}

function runLauncher(executable, environment, expectedStatus = 0) {
  const result = spawnSync(executable, [], {
    cwd: root,
    env: { ...process.env, ...environment },
    encoding: "utf8",
    timeout: 30_000,
  });
  if (result.status !== expectedStatus)
    throw new Error(`Launcher exit ${result.status}; stdout=${result.stdout}; stderr=${result.stderr}`);
  return result;
}

async function waitForExit(pid) {
  for (let index = 0; index < 80; index += 1) {
    try { process.kill(pid, 0); } catch { return; }
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  }
  throw new Error(`Process ${pid} did not exit.`);
}

function readPid(profile) {
  return Number(readFileSync(join(profile, "Launcher", "server.pid"), "utf8").trim());
}

const protectedBefore = protectedFiles();
const temporary = mkdtempSync(join(tmpdir(), "networkpilot-launcher-qa-"));
let ownedPid = null;
let foreign = null;

try {
  const install = join(temporary, "Fresh Install");
  mkdirSync(install);
  execFileSync("/usr/bin/ditto", ["-x", "-k", artifact, install]);
  const app = join(install, "NetworkPilot Personal.app");
  const executable = join(app, "Contents", "MacOS", "networkpilot-personal");
  chmodSync(executable, 0o755);
  execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);

  const profile = join(temporary, "Profile");
  const data = join(profile, "Fictional Data");
  const resumes = join(data, "resumes");
  const databasePath = join(data, "fictional.sqlite");
  mkdirSync(resumes, { recursive: true });
  writeFileSync(databasePath, "");

  const safeEnvironment = {
    ...process.env,
    NETWORKPILOT_DATABASE_PATH: databasePath,
    NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH: databasePath,
    NETWORKPILOT_RECRUITER_DATABASE_PATH: databasePath,
    NETWORKPILOT_RESUME_STORAGE_PATH: resumes,
    NETWORKPILOT_FIVE_BUCKET_ENABLED: "true",
    NETWORKPILOT_APOLLO_ENABLED: "false",
    NETWORKPILOT_GMAIL_ENABLED: "false",
  };
  execFileSync("npm", ["run", "db:migrate"], { cwd: root, env: safeEnvironment, stdio: "pipe" });
  execFileSync("npm", ["run", "db:seed"], { cwd: root, env: safeEnvironment, stdio: "pipe" });

  const port = String(await freePort());
  const launcherEnvironment = {
    ...safeEnvironment,
    NETWORKPILOT_PROJECT_ROOT: root,
    NETWORKPILOT_LAUNCHER_PROFILE_ROOT: profile,
    NETWORKPILOT_LAUNCHER_PORT: port,
    NETWORKPILOT_LAUNCHER_NO_GUI: "1",
    NETWORKPILOT_LAUNCHER_SKIP_OPEN: "1",
  };

  const first = runLauncher(executable, launcherEnvironment);
  if (!first.stdout.includes(`http://127.0.0.1:${port}/today`)) throw new Error("Fresh launch did not report its loopback URL.");
  ownedPid = readPid(profile);
  const endpoint = execFileSync("/usr/sbin/lsof", ["-a", "-p", String(ownedPid), "-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fn"], { encoding: "utf8" });
  if (!endpoint.includes(`n127.0.0.1:${port}`) || endpoint.includes("n*:")) throw new Error(`Server was not loopback-only: ${endpoint}`);
  const response = await fetch(`http://127.0.0.1:${port}/today`);
  const html = await response.text();
  if (response.status !== 200 || !html.includes("NetworkPilot")) throw new Error("The real Today entry point did not render.");

  runLauncher(executable, launcherEnvironment);
  if (readPid(profile) !== ownedPid) throw new Error("Second launch did not reuse the owned server.");
  const changedPort = runLauncher(executable, {
    ...launcherEnvironment,
    NETWORKPILOT_LAUNCHER_PORT: String(await freePort()),
  }, 1);
  if (!changedPort.stderr.includes("running launcher server uses a different port"))
    throw new Error(`Owned server port change did not fail closed: ${changedPort.stderr}`);
  try { process.kill(ownedPid, 0); } catch { throw new Error("Port-change refusal stopped the owned server."); }

  const repository = new Database(databasePath);
  repository.prepare("INSERT OR REPLACE INTO campaign_settings(key,value,updated_at_utc) VALUES(?,?,?)").run(
    "launcher.persistence.probe",
    "preserved",
    "2026-12-04T00:00:00.000Z",
  );
  repository.close();
  const resumeProbe = join(resumes, "fictional-persistence-probe.txt");
  writeFileSync(resumeProbe, "fictional launcher persistence\n", { mode: 0o600 });
  const resumeHash = hashFile(resumeProbe);

  process.kill(ownedPid, "SIGTERM");
  await waitForExit(ownedPid);
  ownedPid = null;
  runLauncher(executable, launcherEnvironment);
  ownedPid = readPid(profile);
  const reopened = new Database(databasePath, { readonly: true });
  const probe = reopened.prepare("SELECT value FROM campaign_settings WHERE key=?").get("launcher.persistence.probe");
  reopened.close();
  if (probe?.value !== "preserved" || hashFile(resumeProbe) !== resumeHash) throw new Error("Isolated data did not persist across restart.");

  process.kill(ownedPid, "SIGTERM");
  await waitForExit(ownedPid);
  ownedPid = null;

  const foreignPort = await freePort();
  foreign = spawn(process.execPath, ["-e", `require('http').createServer((_,r)=>r.end('foreign')).listen(${foreignPort},'127.0.0.1')`], {
    cwd: temporary,
    stdio: "ignore",
  });
  await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  const foreignProfile = join(temporary, "Foreign Profile");
  const blocked = runLauncher(executable, {
    ...launcherEnvironment,
    NETWORKPILOT_LAUNCHER_PROFILE_ROOT: foreignProfile,
    NETWORKPILOT_LAUNCHER_PORT: String(foreignPort),
  }, 1);
  if (!blocked.stderr.includes("already in use by another process")) throw new Error(`Foreign listener failure was unclear: ${blocked.stderr}`);

  const brokenRoot = join(temporary, "Missing Build");
  mkdirSync(brokenRoot);
  writeFileSync(join(brokenRoot, "package.json"), '{"name":"network-pilot"}\n');
  const missing = runLauncher(executable, {
    ...launcherEnvironment,
    NETWORKPILOT_PROJECT_ROOT: brokenRoot,
    NETWORKPILOT_LAUNCHER_PROFILE_ROOT: join(temporary, "Missing Build Profile"),
    NETWORKPILOT_LAUNCHER_PORT: String(await freePort()),
  }, 1);
  if (!missing.stderr.includes("production build is missing")) throw new Error(`Missing-build failure was unclear: ${missing.stderr}`);

  const protectedAfter = protectedFiles();
  if (JSON.stringify([...protectedBefore]) !== JSON.stringify([...protectedAfter])) throw new Error("Real SQLite or resume files changed during launcher QA.");

  process.stdout.write(JSON.stringify({
    artifact,
    freshInstall: "pass",
    loopbackOnly: true,
    renderedEntryPoint: "/today",
    ownedServerReuse: "pass",
    ownedServerPortChangeRefusal: "pass",
    restartPersistence: "pass",
    foreignListenerRefusal: "pass",
    clearMissingBuildFailure: "pass",
    realDataUnchanged: true,
    externalProviderCalls: 0,
  }, null, 2) + "\n");
} finally {
  if (ownedPid) { try { process.kill(ownedPid, "SIGTERM"); } catch {} }
  if (foreign) { try { foreign.kill("SIGTERM"); } catch {} }
  rmSync(temporary, { recursive: true, force: true });
}
