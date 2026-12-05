import Database from "better-sqlite3";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { assertRuntimeSchema } from "../sqlite/schema-contract";

const modeKey = "personal.private-workspace.v1";
const accessKey = "personal.owner-access.v1";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const unlockSeconds = 15 * 60;
export const sessionSeconds = 12 * 60 * 60;

type AuthValue = { hash: string; expires: number };
type Access = { unlock?: AuthValue; session?: AuthValue };

export function privateWorkspaceEnabled() {
  return process.env.NETWORKPILOT_PRIVATE_WORKSPACE === "true";
}

export function privateWorkspaceLocation(name: string) {
  if (!/^[a-z0-9-]{1,32}$/.test(name)) throw new Error("invalid-private-workspace-name");
  const directory = resolve(/* turbopackIgnore: true */ process.cwd(), "data", "personal-workspaces", name);
  return { directory, database: resolve(directory, "workspace.sqlite"), resumes: resolve(directory, "resumes") };
}

export function assertPrivatePath(path: string, directory: boolean) {
  const stat = lstatSync(path);
  if (
    realpathSync(path) !== path || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0 ||
    (directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)
  ) throw new Error("private-workspace-path-unsafe");
}

export function openPrivateWorkspace(name: string, intent: "read" | "write" | "initialize") {
  const { directory, database, resumes } = privateWorkspaceLocation(name);
  assertPrivatePath(directory, true);
  assertPrivatePath(resumes, true);
  assertPrivatePath(database, false);
  const db = new Database(database, { fileMustExist: true, readonly: intent === "read" });
  try {
    assertRuntimeSchema(db, { NETWORKPILOT_FIVE_BUCKET_ENABLED: "true" });
    const marker = readPrivateSetting(db, modeKey);
    if (intent !== "read") db.pragma("secure_delete = ON");
    if (intent === "initialize") {
      if (marker && marker !== name) throw new Error("private-workspace-marker-mismatch");
      writePrivateSetting(db, modeKey, name);
    } else if (marker !== name) {
      throw new Error("private-workspace-marker-mismatch");
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function privateWorkspaceOrigin(name: string, port: number) {
  const host = `np-${name}.localhost:${port}`;
  return { host, origin: `http://${host}` };
}

export function runtimeWorkspace() {
  if (!privateWorkspaceEnabled()) throw new Error("private-workspace-disabled");
  const name = process.env.NETWORKPILOT_PRIVATE_WORKSPACE_NAME ?? "";
  const port = Number(process.env.NETWORKPILOT_PRIVATE_WORKSPACE_PORT);
  const { database, resumes } = privateWorkspaceLocation(name);
  if (
    !Number.isInteger(port) || port < 1024 || port > 65535 ||
    process.env.NETWORKPILOT_DATABASE_PATH !== database ||
    process.env.NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH !== database ||
    process.env.NETWORKPILOT_RECRUITER_DATABASE_PATH !== database ||
    process.env.NETWORKPILOT_RESUME_STORAGE_PATH !== resumes ||
    process.env.NETWORKPILOT_APOLLO_ENABLED !== "false" ||
    process.env.NETWORKPILOT_GMAIL_ENABLED !== "false" ||
    process.env.NETWORKPILOT_PERSONAL_LIVE_DISCOVERY === "true" ||
    process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ||
    process.env.APOLLO_API_KEY || process.env.GOOGLE_OAUTH_CLIENT_ID
  ) throw new Error("private-workspace-isolation-required");
  return { name, ...privateWorkspaceOrigin(name, port), cookie: `np-owner-${port}` };
}

export function readPrivateSetting(db: Database.Database, key: string): string | undefined {
  return (db.prepare("SELECT value FROM campaign_settings WHERE key = ?").get(key) as { value: string } | undefined)?.value;
}

export function writePrivateSetting(db: Database.Database, key: string, value: string) {
  db.prepare(`INSERT INTO campaign_settings (key, value, updated_at_utc) VALUES (?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at_utc = excluded.updated_at_utc`)
    .run(key, value, new Date().toISOString());
}

function readAccess(db: Database.Database): Access {
  return JSON.parse(readPrivateSetting(db, accessKey) ?? "{}") as Access;
}

function newToken() {
  return randomBytes(32).toString("base64url");
}

function hash(token: string) {
  return createHash("sha256").update(token).digest();
}

function authValue(token: string, expires: number): AuthValue {
  return { hash: hash(token).toString("hex"), expires };
}

function matches(value: AuthValue | undefined, token: string, now: number): boolean {
  return !!value && value.expires > now && tokenPattern.test(token) &&
    /^[a-f0-9]{64}$/.test(value.hash) && timingSafeEqual(hash(token), Buffer.from(value.hash, "hex"));
}

export function issueOwnerUnlock(db: Database.Database, now = Date.now()) {
  const token = newToken();
  writePrivateSetting(db, accessKey, JSON.stringify({ unlock: authValue(token, now + unlockSeconds * 1000) }));
  return token;
}

export function issueOwnerSession(db: Database.Database, now = Date.now()) {
  const session = newToken();
  writePrivateSetting(db, accessKey, JSON.stringify({ session: authValue(session, now + sessionSeconds * 1000) }));
  return session;
}

export function redeemOwnerUnlock(db: Database.Database, token: string, now = Date.now()) {
  return db.transaction(() => {
    if (!matches(readAccess(db).unlock, token, now)) return null;
    return issueOwnerSession(db, now);
  }).immediate();
}

export function ownerSessionIsValid(db: Database.Database, token: string, now = Date.now()) {
  return matches(readAccess(db).session, token, now);
}

export function revokeOwnerSession(db: Database.Database, token: string) {
  db.transaction(() => {
    if (ownerSessionIsValid(db, token)) writePrivateSetting(db, accessKey, "{}");
  }).immediate();
}
