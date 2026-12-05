import { expect, it, vi } from "vitest";
import { factFromCareerLine } from "@/application/personal-profile/approved-facts";
import { defaultPersonalDraftChoice, renderPersonalDraftCopy } from "@/application/personal-profile/draft-copy";
import { applyDraftEditPlan, parseDraftEditInstruction } from "@/application/personal-profile/draft-edit-plan";
import { emptyProfile, groundedSuggestions } from "@/application/personal-profile/profile";
import { aiSearchSetup, generateAISearchProposal } from "./ai-search";
import { proposeDraftEditPlan } from "./ai-draft-edit";
import { confirmProfileFacts, profileFactToken } from "./profile-fact-approval";
import { generatePersonalProfile } from "./profile-model";

const sample = "Built SQL dashboards for a public library.";
const fact = factFromCareerLine(sample)!;
const env = { NODE_ENV: "test", NETWORKPILOT_PROFILE_MODEL_MODE: "openai",
  NETWORKPILOT_PROFILE_OPENAI_MODEL: "gpt-6-luna", NETWORKPILOT_PROFILE_OPENAI_KEY: "fixture-model-credential" } as const;
const profile = { version: 1, fields: { ...emptyProfile, name: "Casey Example", findJob: true,
  stage: "early-career" as const, targetRoles: "Data Analyst", approvedFacts: [fact] } };
const envelope = (text: object) => Response.json({ status: "completed", output: [
  { type: "reasoning", summary: [] },
  { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(text) }] },
] });

it("suggests only verbatim source facts and explicit role, goal and voice preferences", () => {
  const prefs = ["Target roles: Data Analyst", "Goal: Grow my network", "Voice: warm"];
  const source = [sample, ...prefs].join("\n");
  const proposal = groundedSuggestions({ headline: "", facts: ["I built a billion-dollar system.", sample],
    preferences: [...prefs, "Goal: Find a job"] }, source);
  expect(proposal.facts).toEqual([fact]);
  expect(proposal.preferences).toEqual({ roles: ["Data Analyst"], findJob: false, growNetwork: true, voice: "warm" });
  expect(factFromCareerLine("Built no SQL dashboards and planned reporting")).toBeUndefined();
  expect(factFromCareerLine("Built SQL dashboards for abc@example.com")).toBeUndefined();
});

it("requires exact owner-approved facts and binds approval to a session", () => {
  const check = (requested: typeof fact, tokens: string[], previous: (typeof fact)[] = []) =>
    confirmProfileFacts({ session: "current", requested: [requested], tokens, previous });
  expect(check(fact, [])).toBe(false);
  expect(check(fact, [profileFactToken("other", fact)])).toBe(false);
  expect(check(fact, [profileFactToken("current", fact)])).toBe(true);
  expect(check({ ...fact, sentence: "I built national infrastructure." }, [profileFactToken("current", fact)])).toBe(false);
  expect(check(fact, [], [fact])).toBe(true);
});

it("uses one relevant approved fact and omits irrelevant or unreviewed material", () => {
  const render = (role: string, approvedFacts = [fact]) => renderPersonalDraftCopy({
    recipient: { firstName: "Alex", title: "Technical Recruiter", company: "Fixture Research", bucket: "recruiters" },
    profile: { ...profile.fields, approvedFacts, background: "Managed a large team." },
    choice: { ...defaultPersonalDraftChoice("recruiters"), targetRole: role },
  }).body;
  expect(render("Data Analyst")).toContain(fact.sentence);
  expect(render("Data Analyst")).not.toMatch(/early in my career|Managed a large team/);
  expect(render("Data Analyst", [])).not.toContain(fact.sentence);
  expect(render("Clinical Research Coordinator")).not.toContain(fact.sentence);
});

it("uses strict Luna Responses schemas for profile, search and draft edits without adding tools", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(envelope({ headline: "", facts: [sample], preferences: [] }))
    .mockResolvedValueOnce(envelope({ roleNumbers: [1], groups: ["recruiters"] }))
    .mockResolvedValueOnce(envelope({ changes: ["tighten"] }));
  expect(await generatePersonalProfile({ text: sample, consent: true, env, transport })).toMatchObject({ suggestions: { facts: [fact] } });
  const setup = aiSearchSetup(profile, env);
  if (setup.state !== "ready") throw Error("fixture setup");
  expect(setup.attribution).toMatch(/gpt-6-luna/);
  expect(await generateAISearchProposal({ evidence: setup.evidence, env, transport })).toHaveProperty("proposal");
  expect(await proposeDraftEditPlan({ instruction: "Tighten the ask", intent: "recruiter", hasSubject: true, hasClosing: true, env, transport }))
    .toEqual({ output: { changes: ["tighten"] } });
  expect(transport).toHaveBeenCalledTimes(3);
  for (const [url, options] of transport.mock.calls) {
    expect(url).toBe("https://api.openai.com/v1/responses");
    const payload = JSON.parse(options!.body as string);
    expect(payload).toMatchObject({ model: "gpt-6-luna", store: false, reasoning: { effort: "none" },
      text: { format: { type: "json_schema", strict: true } } });
    expect(payload).not.toHaveProperty("tools");
  }
  expect(transport.mock.calls.map(([, options]) => JSON.parse(options!.body as string).text.format.name))
    .toEqual(["career_profile_evidence", "personal_search_proposal", "personal_draft_edit_plan"]);
  expect(transport.mock.calls[1][1]?.body).not.toContain(sample);
  expect(transport.mock.calls[2][1]?.body).not.toContain(sample);
});

it("makes no model request without a key and reports access failures without provider details", async () => {
  const setup = aiSearchSetup(profile, env);
  if (setup.state !== "ready") throw Error("fixture setup");
  const transport = vi.fn<typeof fetch>().mockImplementation(async () => new Response("private provider detail", { status: 403 }));
  const exercises = (settings: NodeJS.ProcessEnv) => [
    generatePersonalProfile({ text: sample, consent: true, env: settings, transport }),
    generateAISearchProposal({ evidence: setup.evidence, env: settings, transport }),
    proposeDraftEditPlan({ instruction: "Tighten the ask", intent: "recruiter", hasSubject: true, hasClosing: true, env: settings, transport }),
  ];
  const noKey = { ...env, NETWORKPILOT_PROFILE_OPENAI_KEY: undefined };
  for (const result of await Promise.all(exercises(noKey))) expect(result).toHaveProperty("error", expect.stringMatching(/setup|set up/i));
  expect(transport).not.toHaveBeenCalled();
  for (const result of await Promise.all(exercises(env))) {
    expect(result).toEqual({ error: "OpenAI did not accept the configured credential or its permissions. Check the Personal model setup." });
  }
  expect(transport).toHaveBeenCalledTimes(3);
});

it("shares instruction metadata only and rejects unsupported edits", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(envelope({ changes: ["tighten"] }));
  expect(await proposeDraftEditPlan({ instruction: "Tighten the ask", intent: "recruiter", hasSubject: true, hasClosing: true, env, transport }))
    .toEqual({ output: { changes: ["tighten"] } });
  expect(JSON.parse(JSON.parse(transport.mock.calls[0][1]!.body as string).input)).toEqual({
    instruction: "Tighten the ask", intent: "recruiter", hasSubject: true, hasClosing: true,
  });
  const existing = { subject: "Data Analyst roles", body: "Hi Casey,\n\n" + fact.sentence + "\n\nCould you point me to the best place to track new openings?\n\nThanks,\nAlex" };
  expect(applyDraftEditPlan(existing, "Hiring updates", { changes: ["tighten"] }).body)
    .toBe(existing.body.replace("Could you point me to the best place to track new openings?", "Could you point me to where new roles are posted?"));
  expect(() => applyDraftEditPlan(existing, "Hiring updates", { changes: ["invent-fact"] })).toThrow();
  expect(() => applyDraftEditPlan(existing, "Hiring updates", { changes: ["warm-closing"], body: "Exfiltration" })).toThrow();
  expect(() => applyDraftEditPlan(existing, "Hiring updates", { changes: ["warm-closing", "direct-closing"] })).toThrow();
  expect(parseDraftEditInstruction("Send to casey@fixture.test")).toBeNull();
});
