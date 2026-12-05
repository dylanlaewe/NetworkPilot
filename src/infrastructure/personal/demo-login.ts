import type Database from "better-sqlite3";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { issueOwnerSession, privateWorkspaceEnabled, readPrivateSetting, writePrivateSetting } from "./owner-store";

const configurationKey = "personal.fictional-demo-login.v1";
const accountKey = "personal.demo-account.v1";
const attemptsKey = "personal.demo-login-attempts.v1";
const cooldown = 60_000;

type Account = { username: string; salt: string; hash: string };
type Attempts = { failures: number; resetAt: number };

export function demoLoginConfigured() {
  return privateWorkspaceEnabled() &&
    process.env.NETWORKPILOT_PERSONAL_DEMO_LOGIN === "true" &&
    process.env.NETWORKPILOT_PROFILE_MODEL_MODE === "rehearsal" &&
    process.env.NETWORKPILOT_PERSONAL_MOCK === "true" &&
    process.env.NETWORKPILOT_APOLLO_ENABLED === "false" &&
    process.env.NETWORKPILOT_GMAIL_ENABLED === "false" &&
    !process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY &&
    !process.env.NETWORKPILOT_PERSONAL_HISTORY_DATABASE &&
    !process.env.NETWORKPILOT_PROFILE_OPENAI_KEY;
}

export function assertDemoLoginEnabled(db: Database.Database) {
  if (!demoLoginConfigured() || readPrivateSetting(db, configurationKey) !== "fictional")
    throw new Error("demo-login-unavailable");
}

export function enableFictionalDemoLogin(db: Database.Database) {
  if (!demoLoginConfigured()) throw new Error("demo-login-requires-fictional-mode");
  const realState = db.prepare(`SELECT 1 FROM gmail_connection_metadata
    UNION ALL SELECT 1 FROM manual_outreach_records
    UNION ALL SELECT 1 FROM import_batches WHERE dataset_classification = 'authorized-provider'
    UNION ALL SELECT 1 FROM resume_library
    LIMIT 1`).get();
  const hasRealPersonalResults = db.prepare(`SELECT 1 FROM campaign_settings
    WHERE key LIKE 'personal.apollo-details.%' AND
      COALESCE(json_extract(value, '$.providerRecordId'), '') NOT GLOB 'personal-mock-*' LIMIT 1`).get();
  const hasRealSearchResults = db.prepare(`SELECT 1 FROM campaign_settings AS item
    JOIN json_each(item.value, '$.matches') AS match
    WHERE item.key LIKE 'personal.apollo-search.%' AND
      COALESCE(json_extract(match.value, '$.record.providerRecordId'), '') NOT GLOB 'personal-mock-*' LIMIT 1`).get();
  if (realState || hasRealPersonalResults || hasRealSearchResults)
    throw new Error("demo-login-requires-fictional-data");
  writePrivateSetting(db, configurationKey, "fictional");
}

export function demoAccountExists(db: Database.Database) {
  assertDemoLoginEnabled(db);
  return readPrivateSetting(db, accountKey) !== undefined;
}

function usernameValue(input: string) {
  const username = input.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) ? username : null;
}

function passwordHash(password: string, salt: string) {
  return scryptSync(password, Buffer.from(salt, "hex"), 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
}

export function submitDemoCredentials(db: Database.Database, input: {
  intent: "create" | "login"; username: string; password: string; repeated: string;
}, now = Date.now()) {
  return db.transaction(() => {
    assertDemoLoginEnabled(db);
    const username = usernameValue(input.username);
    const validPassword = input.password.length >= 12 && input.password.length <= 128;
    const accountValue = readPrivateSetting(db, accountKey);
    if (input.intent === "create") {
      if (accountValue) return { error: "exists" } as const;
      if (!username || !validPassword || input.password !== input.repeated) return { error: "rules" } as const;
      const salt = randomBytes(16).toString("hex");
      const account: Account = { username, salt, hash: passwordHash(input.password, salt).toString("hex") };
      writePrivateSetting(db, accountKey, JSON.stringify(account));
    } else {
      if (!accountValue) return { error: "invalid" } as const;
      const stored = readPrivateSetting(db, attemptsKey);
      let attempts: Attempts = stored ? JSON.parse(stored) as Attempts : { failures: 0, resetAt: 0 };
      if (attempts.resetAt <= now) attempts = { failures: 0, resetAt: now + cooldown };
      if (attempts.failures >= 6) return { error: "limited" } as const;
      const account = JSON.parse(accountValue) as Account;
      if (!validPassword || !timingSafeEqual(passwordHash(input.password, account.salt), Buffer.from(account.hash, "hex")) ||
          username !== account.username) {
        writePrivateSetting(db, attemptsKey, JSON.stringify({ failures: attempts.failures + 1, resetAt: attempts.resetAt }));
        return { error: "invalid" } as const;
      }
    }
    db.prepare("DELETE FROM campaign_settings WHERE key = ?").run(attemptsKey);
    return { session: issueOwnerSession(db, now) } as const;
  }).immediate();
}
