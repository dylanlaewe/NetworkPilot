import { describe, expect, it } from "vitest";
import { primaryAskCount } from "@/domain/drafting/primary-ask";
import { defaultPersonalDraftChoice, draftTargetRole, parsePersonalDraftChoice, renderPersonalDraftCopy, savedDraftTargetRoles } from "./draft-copy";
import { factFromCareerLine } from "./approved-facts";
import { emptyProfile } from "./profile";

const recruiter = { bucket: "recruiters", firstName: "Morgan", title: "Technical Recruiter", company: "Cedar Systems" } as const;
const peer = { bucket: "peers", firstName: "Ana María", title: "UX Researcher", company: "Alder Studio" } as const;
const profile = { ...emptyProfile, name: "Casey Example", findJob: true, targetRoles: "Data Analyst, UX Researcher",
  background: "Invented credential and unrelated private information." };

describe("Personal first-draft copy", () => {
  it("asks for ten minutes about candidate criteria without suggesting an opening or ownership", () => {
    const draft = renderPersonalDraftCopy({ recipient: recruiter, profile, choice: {
      ...defaultPersonalDraftChoice("recruiters"), targetRole: savedDraftTargetRoles(profile)[0],
    } });
    expect(draft).toEqual({
      subject: "Data Analyst roles at Cedar Systems",
      body: "Hi Morgan,\n\nI’m exploring Data Analyst roles at Cedar Systems.\n\nWould you have 10 minutes sometime to talk about what you look for in candidates?\n\nThanks,\nCasey Example",
    });
    expect(primaryAskCount(draft.body)).toBe(1);
  });

  it("writes a separate peer ask grounded in the correct verified name and role", () => {
    const draft = renderPersonalDraftCopy({ recipient: peer, profile, choice: { ...defaultPersonalDraftChoice("peers"), targetRole: "UX Researcher" } });
    expect(draft.body).toContain("Hi Ana María,");
    expect(draft.body).toContain("a UX Researcher at Alder Studio");
    expect(draft.body).toContain("how you landed your first role and which skill from your day-to-day work you’d learn first?");
    expect(draft.body).not.toMatch(/invented credential|private information|—/i);
    expect(primaryAskCount(draft.body)).toBe(1);
  });

  it("offers the referral process and generates no endorsement request from a legacy choice", () => {
    const referral = renderPersonalDraftCopy({ recipient: peer, choice: { intent: "referral", ask: "future-referral", targetRole: "Analytics Engineer" } });
    expect(referral.body).toContain("I’m exploring Analytics Engineer roles at Alder Studio.");
    expect(referral.body).toContain("Could you tell me how employee referrals work at Alder Studio?");
    expect(referral.body).not.toContain("referring me");
    const process = renderPersonalDraftCopy({ recipient: peer, choice: { intent: "referral", ask: "referral-process" } });
    expect(process.body).toContain("Could you tell me how employee referrals work at Alder Studio?");
    expect(primaryAskCount(referral.body)).toBe(1);
    expect(primaryAskCount(process.body)).toBe(1);
  });

  it("omits unsupported optional context, masks, and unapproved profile fields", () => {
    const draft = renderPersonalDraftCopy({ recipient: { ...peer, firstName: "A***", title: "", company: "" },
      choice: defaultPersonalDraftChoice("peers") });
    expect(draft.body).toBe("Hi,\n\nCould you share how you landed your first role and which skill from your day-to-day work you’d learn first?\n\nThanks for your time.");
    expect(savedDraftTargetRoles({ ...profile, findJob: false })).toEqual([]);
  });

  it("uses the search role before saved preferences and leaves ambiguous matches unfilled", () => {
    expect(draftTargetRole({ searchRoles: ["Product Analyst"], recipientTitle: "Product Recruiter", profile })).toBe("Product Analyst");
    expect(draftTargetRole({ searchRoles: ["Product Analyst", "Data Analyst"], recipientTitle: "Product Recruiter", profile })).toBeUndefined();
    expect(draftTargetRole({ searchRoles: ["Product Analyst", "Data Analyst"], recipientTitle: "Product Analyst", profile })).toBe("Product Analyst");
  });

  it.each([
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

  it("uses an early-career job goal and vetted evidence for the first-IC manager draft", () => {
    const fact = factFromCareerLine("Built SQL dashboards for a public library.")!;
    const assessed = { ...profile, stage: "early-career" as const, approvedFacts: [fact] };
    const recipient = { ...peer, title: "Analytics Manager", bucket: "managers" as const };
    const draft = renderPersonalDraftCopy({ recipient, profile: assessed,
      choice: { ...defaultPersonalDraftChoice("managers", assessed), targetRole: "Product Analyst" } });
    expect(draft.body).toContain("I’m looking for my first Product Analyst role.");
    expect(draft.body).toContain("I built SQL dashboards for a public library.");
    expect(draft.body).toContain("what you’d look for in a new grad applying for a Product Analyst role and which skill you’d recommend sharpening first?");
    expect(draft.body).not.toMatch(/first management role|your team is hiring|attached/);
    const newField = renderPersonalDraftCopy({ recipient, profile: assessed,
      choice: { ...defaultPersonalDraftChoice("managers", assessed), targetRole: "Occupational Therapist" } });
    expect(newField.body).toContain("a new grad applying for an Occupational Therapist role");
    expect(newField.body).not.toMatch(/analyst|your team is hiring/i);
    expect(primaryAskCount(newField.body)).toBe(1);
    const changingCareers = { ...assessed, stage: "career-change" as const };
    expect(renderPersonalDraftCopy({ recipient, profile: changingCareers,
      choice: { ...defaultPersonalDraftChoice("managers", changingCareers), targetRole: "Product Analyst" } }).body)
      .toContain("what helps someone new to a Product Analyst role contribute early?");
    const networking = renderPersonalDraftCopy({ recipient, profile: { ...assessed, findJob: false },
      choice: defaultPersonalDraftChoice("managers", { ...assessed, findJob: false }) });
    expect(networking.body).not.toMatch(/first management role|looking for my first/);
    const transition = renderPersonalDraftCopy({ recipient, profile: assessed,
      choice: { intent: "leadership", ask: "management-transition" } });
    expect(transition.body).toContain("first management role");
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
