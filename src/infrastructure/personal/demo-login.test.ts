import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SqliteSimulationRepository } from "../sqlite/database";
import { migrateTestDatabase } from "../sqlite/test-migrations";
import { demoAccountExists, enableFictionalDemoLogin, submitDemoCredentials } from "./demo-login";
import { ownerSessionIsValid, revokeOwnerSession } from "./owner-store";

const username = "fictional-reviewer";
const password = "fictional-demo-passphrase";
let repository: SqliteSimulationRepository;

beforeEach(() => {
  repository = new SqliteSimulationRepository(":memory:");
  migrateTestDatabase(repository);
  for (const key of ["NETWORKPILOT_PRIVATE_WORKSPACE", "NETWORKPILOT_PERSONAL_DEMO_LOGIN", "NETWORKPILOT_PERSONAL_MOCK"]) vi.stubEnv(key, "true");
  vi.stubEnv("NETWORKPILOT_PROFILE_MODEL_MODE", "rehearsal");
  vi.stubEnv("NETWORKPILOT_APOLLO_ENABLED", "false");
  vi.stubEnv("NETWORKPILOT_GMAIL_ENABLED", "false");
});

afterEach(() => {
  repository.close();
  vi.unstubAllEnvs();
});

it("requires a marked fictional workspace and rejects provider-backed configuration or data", () => {
  expect(() => submitDemoCredentials(repository.native, { intent: "create", username, password, repeated: password })).toThrow();
  vi.stubEnv("NETWORKPILOT_PROFILE_OPENAI_KEY", "fictional-secret");
  expect(() => enableFictionalDemoLogin(repository.native)).toThrow();
  vi.stubEnv("NETWORKPILOT_PROFILE_OPENAI_KEY", undefined);
  repository.setSetting("personal.apollo-search.sample", JSON.stringify({ matches: [{ record:{ providerRecordId: "fictional-but-not-mock" } }] }), new Date());
  expect(() => enableFictionalDemoLogin(repository.native)).toThrow("demo-login-requires-fictional-data");
});

it("creates one login, stores a salted digest and supports wrong password, logout and sign-in again", () => {
  const db = repository.native;
  enableFictionalDemoLogin(db);
  expect(demoAccountExists(db)).toBe(false);
  expect(submitDemoCredentials(db,{ intent:"create", username, password, repeated:"different demo password" })).toEqual({error:"rules"});
  const result = submitDemoCredentials(db,{ intent:"create", username, password, repeated:password });
  expect(result.session && ownerSessionIsValid(db,result.session)).toBe(true);
  expect(demoAccountExists(db)).toBe(true);
  const stored = repository.getSetting("personal.demo-account.v1")!;
  expect(stored).not.toContain(password);
  expect(JSON.parse(stored)).toMatchObject({ username, salt: expect.stringMatching(/^[a-f0-9]{32}$/), hash: expect.stringMatching(/^[a-f0-9]{128}$/) });
  expect(submitDemoCredentials(db,{ intent:"create", username, password, repeated:password })).toEqual({error:"exists"});
  revokeOwnerSession(db,result.session!);
  expect(ownerSessionIsValid(db,result.session!)).toBe(false);
  expect(submitDemoCredentials(db,{ intent:"login", username, password:"wrong-demo-password", repeated:"" })).toEqual({error:"invalid"});
  const again = submitDemoCredentials(db,{ intent:"login", username, password, repeated:"" });
  expect(again.session && ownerSessionIsValid(db,again.session)).toBe(true);
});

it("bounds failed submissions without blocking correct credentials after the wait", () => {
  const db = repository.native;
  const now = Date.now();
  enableFictionalDemoLogin(db);
  submitDemoCredentials(db,{ intent:"create", username, password, repeated:password },now);
  for (let i=0;i<6;i++)
    expect(submitDemoCredentials(db,{ intent:"login", username, password:"bad", repeated:"" },now)).toEqual({error:"invalid"});
  expect(submitDemoCredentials(db,{ intent:"login", username, password, repeated:"" },now)).toEqual({error:"limited"});
  expect(submitDemoCredentials(db,{ intent:"login", username, password, repeated:"" },now+60_001)).toHaveProperty("session");
});
