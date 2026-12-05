import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { userInfo } from "node:os";
import { resolve } from "node:path";
import { assertPrivatePath, issueOwnerUnlock, openPrivateWorkspace, privateWorkspaceLocation, privateWorkspaceOrigin } from "../src/infrastructure/personal/owner-store";

const [command = "", name = "", portInput = "3342", modelFlag = ""] = process.argv.slice(2);
const { directory, database, resumes } = privateWorkspaceLocation(name);
const port = Number(portInput);
if (!["initialize", "sign-in-file", "start"].includes(command) ||
    !/^\d{4,5}$/.test(portInput) || port < 1024 || port > 65535 ||
    (modelFlag && !["--rehearsal", "--openai"].includes(modelFlag)) ||
    (modelFlag && command !== "start") || process.argv.length > 6)
  throw new Error("Use initialize, sign-in-file, or start, followed by a workspace name and optional port. Start also accepts --rehearsal or --openai.");

const environment: NodeJS.ProcessEnv = {
  ...Object.fromEntries(["PATH", "HOME", "TMPDIR", "USER", "LOGNAME", "LANG", "LC_ALL"]
    .flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]])),
  NODE_ENV: "production",
};
Object.assign(environment, {
  NEXT_TELEMETRY_DISABLED: "1",
  NETWORKPILOT_PRIVATE_BUILD: "true",
  NETWORKPILOT_PRIVATE_WORKSPACE: "true",
  NETWORKPILOT_PRIVATE_WORKSPACE_PORT: portInput,
  NETWORKPILOT_PRIVATE_WORKSPACE_NAME: name,
  NETWORKPILOT_DATABASE_PATH: database,
  NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH: database,
  NETWORKPILOT_RECRUITER_DATABASE_PATH: database,
  NETWORKPILOT_RESUME_STORAGE_PATH: resumes,
  NETWORKPILOT_FIVE_BUCKET_ENABLED: "true",
  NETWORKPILOT_APOLLO_ENABLED: "false",
  NETWORKPILOT_GMAIL_ENABLED: "false",
  NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED: "false",
});
process.umask(0o077);
if (command === "initialize") {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  assertPrivatePath(directory, true);
  mkdirSync(resumes, { recursive: true, mode: 0o700 });
  assertPrivatePath(resumes, true);
  if (existsSync(database)) {
    openPrivateWorkspace(name, "read").close();
    throw new Error("This workspace already has a database. Use sign-in-file or start.");
  }
  writeFileSync(database, "", { flag: "wx", mode: 0o600 });
  try {
    assertPrivatePath(database, false);
    execFileSync("npm", ["run", "db:migrate"], { env: environment, stdio: "inherit" });
    openPrivateWorkspace(name, "initialize").close();
  } catch (error) {
    // Only the file just created by this explicit initialization can be removed.
    for (const suffix of ["", "-shm", "-wal", "-journal"]) rmSync(database + suffix, { force: true });
    throw error;
  }
  console.log(`Created the private workspace "${name}". Run sign-in-file to unlock it.`);
} else if (command === "sign-in-file") {
  const db = openPrivateWorkspace(name, "write");
  const file = resolve(directory, "owner-sign-in.np");
  const temporary = resolve(directory, `owner-sign-in-${process.pid}.tmp`);
  try {
    db.transaction(() => {
      writeFileSync(temporary, issueOwnerUnlock(db), { flag: "wx", mode: 0o600 });
      renameSync(temporary, file);
    }).immediate();
    console.log(`Choose this one-time sign-in file in NetworkPilot within 15 minutes: ${file}`);
  } finally {
    db.close();
    rmSync(temporary, { force: true });
  }
} else {
  if (readdirSync(".").some((file) => /^\.env(?:\.(?:local|development|production)(?:\.local)?)?$/.test(file)))
    throw new Error("Start from a Personal worktree without shared .env files.");
  openPrivateWorkspace(name, "read").close();
  if (modelFlag === "--rehearsal") environment.NETWORKPILOT_PROFILE_MODEL_MODE = "rehearsal";
  if (modelFlag === "--openai") {
    try {
      environment.NETWORKPILOT_PROFILE_OPENAI_KEY = execFileSync("/usr/bin/security", [
        "find-generic-password", "-a", userInfo().username, "-s", "NetworkPilot Personal Profile OpenAI", "-w",
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      throw new Error("Add the dedicated NetworkPilot Personal Profile OpenAI password item to your macOS Keychain first.");
    }
    if (!environment.NETWORKPILOT_PROFILE_OPENAI_KEY) throw new Error("The dedicated OpenAI Keychain item is empty.");
    environment.NETWORKPILOT_PROFILE_MODEL_MODE = "openai";
  }
  const require = createRequire(import.meta.url);
  const next = require.resolve("next/dist/bin/next");
  const npm = resolve("node_modules/next/dist/bin/next");
  if (next !== realpathSync(npm)) throw new Error("Install the Personal repository dependencies before starting.");
  const child = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", portInput], {
    env: environment, stdio: "inherit",
  });
  console.log(`NetworkPilot Personal: ${privateWorkspaceOrigin(name, port).origin}/owner-sign-in`);
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => process.exit(code ?? 1));
}
