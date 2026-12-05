import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const require = createRequire(import.meta.url);
const [port = "3331", fixture = "default", mode = "dev"] = process.argv.slice(2);
if (!/^[a-z0-9-]{1,32}$/.test(fixture) || !["dev", "start"].includes(mode))
  throw new Error("Use a short fixture name and dev or start.");
const mocked = fixture === "apollo-rehearsal";
const live = fixture === "live" || mocked;
const base = resolve(live ? "data/personal-live" : "data/personal-testbench");
const data = fixture === "default" ? base : resolve(base, mocked ? "mock" : fixture);
const database = resolve(data, live ? "personal.sqlite" : "fixture.sqlite");
const resumes = resolve(data, "resumes");
if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
  throw new Error("Use an available loopback port between 1024 and 65535.");

const projectFiles = readdirSync(".");
if (projectFiles.some(file => /^\.env(?:\.(?:local|development|production)(?:\.local)?)?$/.test(file)))
  throw new Error("Start the test bench from a credential-free Personal worktree.");
// Take only Apollo configuration from the existing Personal checkout. Never
// load its Gmail, database, or other environment into the isolated process.
const owner = resolve("../network-pilot");
const credentialPath = resolve(owner, ".env.local");
const ownerConfig = live && !mocked && existsSync(credentialPath)
  ? parseEnv(readFileSync(credentialPath, "utf8")) : {};
const ownerDatabase = resolve(owner, ownerConfig.NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH ??
  "data/apollo-operational-scale-enrichment.sqlite");
if (live && !mocked && !existsSync(ownerDatabase))
  throw new Error("Personal live discovery needs read-only access to the existing contact and suppression history.");
for (const directory of new Set([resolve("data"), base, data, resumes])) {
  mkdirSync(directory, { mode: 0o700, recursive: true });
  if (realpathSync(directory) !== directory) throw new Error("Test bench directories must stay inside the worktree.");
}
const fresh = !existsSync(database);
if (fresh) writeFileSync(database, "", { flag: "wx", mode: 0o600 });
const stat = lstatSync(database);
if (!stat.isFile() || stat.nlink !== 1 || realpathSync(database) !== database)
  throw new Error("Test bench database must be an independent local file.");

const inherited = ["PATH", "HOME", "TMPDIR", "USER", "LOGNAME", "LANG", "LC_ALL"];
const environment = Object.fromEntries(
  inherited.flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]]),
);
Object.assign(environment, {
  NETWORKPILOT_DATABASE_PATH: database,
  NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH: database,
  NETWORKPILOT_RECRUITER_DATABASE_PATH: database,
  NETWORKPILOT_RESUME_STORAGE_PATH: resumes,
  NETWORKPILOT_FIVE_BUCKET_ENABLED: "true",
  NETWORKPILOT_APOLLO_ENABLED: "false",
  NETWORKPILOT_GMAIL_ENABLED: "false",
  NETWORKPILOT_PERSONAL_TESTBENCH: "true",
  NETWORKPILOT_PERSONAL_FIXTURE: fixture,
  NEXT_TELEMETRY_DISABLED: "1",
});
if (live) Object.assign(environment, {
  NETWORKPILOT_PERSONAL_TESTBENCH: "false",
  NETWORKPILOT_PERSONAL_LIVE_DISCOVERY: "true",
  NETWORKPILOT_PERSONAL_LIVE_PORT: port,
  NETWORKPILOT_PERSONAL_HISTORY_DATABASE: mocked ? "" : ownerDatabase,
  NETWORKPILOT_PERSONAL_MOCK: mocked ? "true" : "false",
  NETWORKPILOT_PERSONAL_APOLLO_ENABLED: ownerConfig.NETWORKPILOT_APOLLO_ENABLED === "true" ? "true" : "false",
  NETWORKPILOT_PERSONAL_APOLLO_KEY: ownerConfig.APOLLO_API_KEY ?? "",
  NETWORKPILOT_GMAIL_ENABLED: ownerConfig.NETWORKPILOT_GMAIL_ENABLED === "true" &&
    ownerConfig.GOOGLE_OAUTH_CLIENT_ID && ownerConfig.GOOGLE_OAUTH_REDIRECT_URI ? "true" : "false",
  NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED: "false",
  GOOGLE_OAUTH_CLIENT_ID: ownerConfig.GOOGLE_OAUTH_CLIENT_ID ?? "",
  GOOGLE_OAUTH_CLIENT_SECRET: ownerConfig.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
  GOOGLE_OAUTH_REDIRECT_URI: ownerConfig.GOOGLE_OAUTH_REDIRECT_URI ?? "",
});

const Database = require("better-sqlite3");
if (fresh) {
  for (const command of live ? ["db:migrate"] : ["db:migrate", "db:seed"]) {
    const setupEnv = { ...environment };
    delete setupEnv.NETWORKPILOT_PERSONAL_APOLLO_KEY;
    delete setupEnv.GOOGLE_OAUTH_CLIENT_ID;
    delete setupEnv.GOOGLE_OAUTH_CLIENT_SECRET;
    delete setupEnv.GOOGLE_OAUTH_REDIRECT_URI;
    setupEnv.NETWORKPILOT_GMAIL_ENABLED = "false";
    const result = spawnSync("npm", ["run", command], { env: setupEnv, stdio: "inherit" });
    if (result.status !== 0) throw new Error(`Isolated Personal setup failed during ${command}.`);
  }
  const db = new Database(database, { fileMustExist: true });
  try {
    const set = db.prepare("INSERT INTO campaign_settings VALUES (?, ?, ?)");
    const at = new Date().toISOString();
    db.transaction(() => {
      set.run(live ? "personalLiveDiscovery" : "personalTestbench", "v1", at);
      set.run("personal.discovery-goals.v1", JSON.stringify([
        { id: "product-analyst", role: "Product Analyst", companyDomain: "" },
        { id: "data-analyst", role: "Data Analyst", companyDomain: "" },
        ...(!live ? [{ id: "juniper-product", role: "Product Analyst", companyDomain: "juniper-product.example" }] : []),
      ]), at);
    })();
  } finally {
    db.close();
  }
}
const db = new Database(database, { readonly: true, fileMustExist: true });
try {
  const setting = db.prepare("SELECT value FROM campaign_settings WHERE key = ?");
  const valid = live
    ? setting.get("personalLiveDiscovery")?.value === "v1" && !setting.get("datasetType") && !setting.get("personalTestbench")
    : setting.get("datasetType")?.value === "fictional" && setting.get("personalTestbench")?.value === "v1";
  if (!valid) throw new Error("The database is marked for a different Personal mode.");
} finally {
  db.close();
}
console.log(`${mocked ? "Fictional Apollo rehearsal" : live ? "Personal · Live Apollo" : "Fictional Personal preview"}: http://127.0.0.1:${port}/candidates?bucket=peers`);
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, ...(mode === "dev" ? ["--webpack"] : []), "--hostname", "127.0.0.1", "--port", port], {
  env: environment,
  stdio: "inherit",
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
