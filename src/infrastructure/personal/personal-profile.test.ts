import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { emptyProfile, groundedSuggestions } from "@/application/personal-profile/profile";
import { issueOwnerUnlock, ownerSessionIsValid, redeemOwnerUnlock, revokeOwnerSession, sessionSeconds, unlockSeconds } from "./owner-store";
import { generatePersonalProfile } from "./profile-model";
import { clearRetainedSource, readProfile, readRetainedSource, retainSource, writeProfile } from "./profile-storage";
import { readResume, resumeText } from "./resume-text";

function memoryDb() {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE campaign_settings(key TEXT PRIMARY KEY, value TEXT, updated_at_utc TEXT)");
  return db;
}

describe("private owner access", () => {
  it("limits each unlock to one workspace and one use, stores digests, and supports recovery", () => {
    const first = memoryDb();
    const second = memoryDb();
    try {
      const now = Date.now();
      const unlock = issueOwnerUnlock(first, now);
      expect(redeemOwnerUnlock(second, unlock, now)).toBeNull();
      expect(redeemOwnerUnlock(first, unlock, now + unlockSeconds * 1000)).toBeNull();
      const session = redeemOwnerUnlock(first, unlock, now);
      expect(session).toBeTruthy();
      expect(redeemOwnerUnlock(first, unlock, now)).toBeNull();
      expect(ownerSessionIsValid(first, session!, now)).toBe(true);
      expect(ownerSessionIsValid(second, session!, now)).toBe(false);
      expect(ownerSessionIsValid(first, session!, now + sessionSeconds * 1000)).toBe(false);
      expect(JSON.stringify(first.prepare("SELECT * FROM campaign_settings").all())).not.toMatch(session!);

      const recovered = issueOwnerUnlock(first, now);
      expect(ownerSessionIsValid(first, session!, now)).toBe(false);
      const renewed = redeemOwnerUnlock(first, recovered, now);
      expect(renewed).toBeTruthy();
      revokeOwnerSession(first, renewed!);
      expect(ownerSessionIsValid(first, renewed!, now)).toBe(false);
    } finally {
      first.close();
      second.close();
    }
  });
});

const source = "Junior Data Analyst\nBuilt dashboards with SQL for a fictional library.";
const openai = { NODE_ENV: "test", NETWORKPILOT_PROFILE_MODEL_MODE: "openai", NETWORKPILOT_PROFILE_OPENAI_KEY: "mock-secret" } as const;

describe("Personal profile generation", () => {
  it("needs explicit consent and configuration and makes zero fixture network calls", async () => {
    const transport = vi.fn<typeof fetch>();
    expect(await generatePersonalProfile({ text: source, consent: true, env: { NODE_ENV: "test" }, transport })).toHaveProperty("error");
    expect(await generatePersonalProfile({ text: source, consent: false, env: openai, transport })).toHaveProperty("error");
    const fake = { NODE_ENV: "test", NETWORKPILOT_PROFILE_MODEL_MODE: "rehearsal" } as const;
    expect(await generatePersonalProfile({ text: source, consent: true, env: fake, transport })).toEqual({
      suggestions: { headline: "Junior Data Analyst", background: "Built dashboards with SQL for a fictional library.",
        facts: [{ evidence: "Built dashboards with SQL for a fictional library.", sentence: "I built dashboards with SQL for a fictional library.", topics: ["analytics"] }],
        preferences: { roles: [], findJob: false, growNetwork: false, voice: undefined } },
    });
    expect(transport).not.toHaveBeenCalled();
  });

  it("sends only the provided text through the configured provider and rejects unsupported claims", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      status: "completed",
      output: [{ type: "message", role: "assistant", content: [{
        type: "output_text",
        text: JSON.stringify({ headline: "Junior Data Analyst", facts: ["Built dashboards with SQL for a fictional library.", "Managed 20 employees"] }),
      }] }],
    }));
    expect(await generatePersonalProfile({ text: source, consent: true, env: openai, transport })).toEqual({
      suggestions: { headline: "Junior Data Analyst", background: "Built dashboards with SQL for a fictional library.",
        facts: [{ evidence: "Built dashboards with SQL for a fictional library.", sentence: "I built dashboards with SQL for a fictional library.", topics: ["analytics"] }],
        preferences: { roles: [], findJob: false, growNetwork: false, voice: undefined } },
    });
    const [[url, init]] = transport.mock.calls;
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init?.redirect).toBe("error");
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({ input: source, store: false, text: { format: { strict: true } } });
    expect(body).not.toHaveProperty("tools");
    expect(() => groundedSuggestions({ headline: "VP", facts: ["Imaginary certification"] }, source)).toThrow();
    expect(() => groundedSuggestions({ headline: "", facts: ["Managed a team"] }, "Never managed a team.")).toThrow();
  });

  it("returns safe actionable limits and does not expose a provider response or retry", async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("private service detail", { status: 429 }))
      .mockRejectedValueOnce(new Error("private network detail"));
    expect((await generatePersonalProfile({ text: source, consent: true, env: openai, transport })).error).toMatch(/usage or rate limit/);
    expect((await generatePersonalProfile({ text: source, consent: true, env: openai, transport })).error).toMatch(/suggestions were unavailable/);
    expect(transport).toHaveBeenCalledTimes(2);
  });
});

describe("Personal profile persistence", () => {
  it("preserves saved work across stale edits and stores and removes career source separately", () => {
    const db = memoryDb();
    try {
      const fields = { ...emptyProfile, name: "Casey Fixture", findJob: true, stage: "early-career" as const, growNetwork: true, customGoal: "Meet library analysts" };
      const first = writeProfile(db, 0, fields);
      expect(first).toEqual({ profile: { version: 1, fields } });
      expect(writeProfile(db, 0, emptyProfile)).toEqual({ conflict: true });
      expect(readProfile(db)).toEqual(first.profile);
      const retained = { text: source, file: { name: "fictional.txt", kind: "text" as const, bytes: Buffer.from(source).toString("base64") } };
      retainSource(db, retained);
      expect(readRetainedSource(db)).toEqual(retained);
      clearRetainedSource(db);
      expect(readRetainedSource(db)).toBeNull();
      expect(readProfile(db)).toEqual(first.profile);
    } finally {
      db.close();
    }
  });

  it("reads supported text locally and surfaces invalid PDF and invalid UTF-8", async () => {
    const file = await readResume(new File([source], "fictional.txt"));
    await expect(resumeText(file)).resolves.toBe(source);
    await expect(readResume(new File(["fake"], "bad.pdf"))).rejects.toThrow(/Choose a PDF/);
    const malformed = await readResume(new File([Uint8Array.of(0xff)], "bad.txt"));
    await expect(resumeText(malformed)).rejects.toThrow(/could not be read/);
  });
});
