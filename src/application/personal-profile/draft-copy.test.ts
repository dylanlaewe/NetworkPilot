import { describe, expect, it } from "vitest";
import { primaryAskCount } from "@/domain/drafting/primary-ask";
import { defaultPersonalDraftChoice, draftTargetRole, parsePersonalDraftChoice, renderPersonalDraftCopy, savedDraftTargetRoles } from "./draft-copy";
import { emptyProfile } from "./profile";

const recruiter = { bucket: "recruiters", firstName: "Morgan", title: "Technical Recruiter", company: "Cedar Systems" } as const;
const peer = { bucket: "peers", firstName: "Ana María", title: "UX Researcher", company: "Alder Studio" } as const;
const profile = { ...emptyProfile, name: "Casey Example", findJob: true, targetRoles: "Data Analyst, UX Researcher",
  background: "Invented credential and unrelated private information." };

describe("Personal first-draft copy", () => {
  it("asks about hiring updates without suggesting an opening or ownership", () => {
    const draft = renderPersonalDraftCopy({ recipient: recruiter, profile, choice: {
      ...defaultPersonalDraftChoice("recruiters"), targetRole: savedDraftTargetRoles(profile)[0],
    } });
    expect(draft).toEqual({
      subject: "Data Analyst roles at Cedar Systems",
      body: "Hi Morgan,\n\nI’m exploring Data Analyst roles at Cedar Systems.\n\nCould you point me to the best place to track new openings?\n\nThanks,\nCasey Example",
    });
    expect(primaryAskCount(draft.body)).toBe(1);
  });

  it("writes a separate peer ask grounded in the correct verified name and role", () => {
    const draft = renderPersonalDraftCopy({ recipient: peer, profile, choice: { intent: "peer", ask: "getting-started", targetRole: "UX Researcher" } });
    expect(draft.body).toContain("Hi Ana María,");
    expect(draft.body).toContain("a UX Researcher at Alder Studio");
    expect(draft.body).toContain("one thing you wish you’d known");
    expect(draft.body).not.toMatch(/invented credential|private information|—/i);
    expect(primaryAskCount(draft.body)).toBe(1);
  });

  it("makes the referral conditional and supports a low-pressure process question", () => {
    const referral = renderPersonalDraftCopy({ recipient: peer, choice: { intent: "referral", ask: "future-referral", targetRole: "Analytics Engineer" } });
    expect(referral.body).toContain("If an Analytics Engineer position opens at Alder Studio and you think I might be a fit");
    expect(referral.body).toContain("would you consider referring me?");
    const process = renderPersonalDraftCopy({ recipient: peer, choice: { intent: "referral", ask: "referral-process" } });
    expect(process.body).toContain("Could you tell me how employee referrals work at Alder Studio?");
    expect(primaryAskCount(referral.body)).toBe(1);
    expect(primaryAskCount(process.body)).toBe(1);
  });

  it("omits unsupported optional context, masks, and unapproved profile fields", () => {
    const draft = renderPersonalDraftCopy({ recipient: { ...peer, firstName: "A***", title: "", company: "" },
      choice: defaultPersonalDraftChoice("peers") });
    expect(draft.body).toBe("Hi,\n\nWould you have 15 minutes to talk about what the work is like day to day?\n\nThanks for your time.");
    expect(savedDraftTargetRoles({ ...profile, findJob: false })).toEqual([]);
  });

  it("uses the search role before saved preferences and leaves ambiguous matches unfilled", () => {
    expect(draftTargetRole({ searchRoles: ["Product Analyst"], recipientTitle: "Product Recruiter", profile })).toBe("Product Analyst");
    expect(draftTargetRole({ searchRoles: ["Product Analyst", "Data Analyst"], recipientTitle: "Product Recruiter", profile })).toBeUndefined();
    expect(draftTargetRole({ searchRoles: ["Product Analyst", "Data Analyst"], recipientTitle: "Product Analyst", profile })).toBe("Product Analyst");
  });

  it.each([
    ["managers", "Analytics Manager", "first management role"],
    ["executives", "Director of Analytics", "prepare you for that shift"],
    ["ceos", "Chief Executive Officer", "if you were starting again"],
  ] as const)("asks about the %s career path with title-only context and one relevant saved fact", (bucket, title, ask) => {
    const draft = renderPersonalDraftCopy({ recipient: { ...peer, bucket, title },
      profile: { ...profile, stage: "early-career" }, choice: defaultPersonalDraftChoice(bucket) });
    expect(draft.body).toContain(title);
    expect(draft.body).toContain("I’m early in my career.");
    expect(draft.body).toContain(ask);
    expect(primaryAskCount(draft.body)).toBe(1);
    expect(draft.body).not.toMatch(/leading the|your team|Marist|invented credential|attached|—/i);
  });

  it("rejects wrong groups, incompatible asks and target roles that contain extra claims or contact information", () => {
    expect(() => renderPersonalDraftCopy({ recipient: peer, choice: defaultPersonalDraftChoice("recruiters") }))
      .toThrow("personal-draft-intent-unavailable");
    expect(() => renderPersonalDraftCopy({ recipient: peer, choice: { intent: "peer", ask: "future-referral" } }))
      .toThrow("personal-draft-intent-unavailable");
    const form = new FormData();
    form.set("intent", "peer");
    form.set("ask", "peer-chat");
    for (const role of ["someone@fixture.test", "Analyst\nI hold a certification", "I am a current student", "person.com"]) {
      form.set("targetRole", role);
      expect(() => parsePersonalDraftChoice(form)).toThrow("personal-draft-target-role-invalid");
    }
  });
});
