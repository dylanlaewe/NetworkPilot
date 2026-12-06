import { describe, expect, it } from "vitest";
import { blankEducation, blankWork, externalCareerSuggestions, parseExternalCareerProfile } from "./career-history";
import { onboardingProgress } from "./onboarding";
import { emptyProfile, profileFields } from "./profile";

describe("reviewed career details", () => {
  it("reads earlier profiles and resumes an earlier project checkpoint in Work experience", () => {
    expect(profileFields.parse(emptyProfile)).toEqual(emptyProfile);
    expect(onboardingProgress.parse({ step: "project", fields: emptyProfile, projectApproved: false }).step).toBe("work");
  });

  it("accepts a fenced partial response and never interprets a missing answer as a fact", () => {
    const parsed = parseExternalCareerProfile('```json\n{"education":{"status":"studying","credential":"Nursing"},"work":{}}\n```');
    expect(parsed).not.toBeNull();
    expect(externalCareerSuggestions({ background: "" }, parsed!)).toEqual({
      education: { ...blankEducation, status: "studying", credential: "Nursing" },
    });
    expect(parseExternalCareerProfile('{"work":{"status":"maybe"}}')).toBeNull();
  });

  it("offers only compatible additions and preserves a different manual institution, no-work and a manual project", () => {
    const education = { status: "completed", school: "Cedar College", credential: "" } as const;
    const current = { education, work: { ...blankWork, status: "no-work" as const }, background: "Built a scheduling dashboard." };
    const conflict = { education: { status: "completed", school: "Maple College", credential: "Chemistry" } as const,
      work: { status: "has-work", role: "Analyst" } as const, project: "Built a finance dashboard." };
    expect(externalCareerSuggestions(current, conflict)).toEqual({});
    expect(externalCareerSuggestions(current, { ...conflict, education: { ...conflict.education, school: "cedar college" } }))
      .toEqual({ education: { ...education, credential: "Chemistry" } });
    expect(externalCareerSuggestions({ ...current, education: { ...blankEducation, status: "no-degree" } }, conflict)).toEqual({});
  });

  it("adds a missing employer only for the same known role and keeps the original lettering", () => {
    const current = { background: "", work: { status: "has-work", role: "Lab Analyst", organization: "" } as const };
    expect(externalCareerSuggestions(current, { work: { role: "lab analyst", organization: "Cedar Hospital" } })).toEqual({
      work: { ...current.work, organization: "Cedar Hospital" },
    });
    expect(externalCareerSuggestions(current, { work: { organization: "Other Hospital" } })).toEqual({});
  });
});
