import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const [port = "3331", fixture = "default", mode = "dev"] = process.argv.slice(2);
if (!/^[a-z0-9-]{1,32}$/.test(fixture) || !["dev", "start"].includes(mode))
  throw new Error("Use a short fixture name and dev or start.");
const base = resolve("data/personal-testbench");
const data = fixture === "default" ? base : resolve(base, fixture);
const database = resolve(data, "fixture.sqlite");
const resumes = resolve(data, "resumes");
if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
  throw new Error("Use an available loopback port between 1024 and 65535.");

const projectFiles = readdirSync(".");
if (projectFiles.some(file => /^\.env(?:\.(?:local|development|production)(?:\.local)?)?$/.test(file)))
  throw new Error("Start the test bench from a credential-free Personal worktree.");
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

const Database = require("better-sqlite3");
if (fresh) {
  for (const command of ["db:migrate", "db:seed"]) {
    const result = spawnSync("npm", ["run", command], { env: environment, stdio: "inherit" });
    if (result.status !== 0) throw new Error(`Fictional setup failed during ${command}.`);
  }
  const db = new Database(database, { fileMustExist: true });
  try {
    const set = db.prepare("INSERT INTO campaign_settings VALUES (?, ?, ?)");
    const at = new Date().toISOString();
    db.transaction(() => {
      set.run("personalTestbench", "v1", at);
      set.run("personal.discovery-goals.v1", JSON.stringify([
        { id: "product-analyst", role: "Product Analyst", companyDomain: "" },
        { id: "data-analyst", role: "Data Analyst", companyDomain: "" },
        { id: "juniper-product", role: "Product Analyst", companyDomain: "juniper-product.example" },
      ]), at);
    })();
  } finally {
    db.close();
  }
}
const db = new Database(database, { readonly: true, fileMustExist: true });
try {
  const setting = db.prepare("SELECT value FROM campaign_settings WHERE key = ?");
  if (setting.get("datasetType")?.value !== "fictional" || setting.get("personalTestbench")?.value !== "v1")
    throw new Error("The existing file does not belong to the fictional test bench.");
} finally {
  db.close();
}
console.log(`Fictional Personal preview: http://127.0.0.1:${port}/candidates?bucket=peers`);
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, ...(mode === "dev" ? ["--webpack"] : []), "--hostname", "127.0.0.1", "--port", port], {
  env: environment,
  stdio: "inherit",
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
