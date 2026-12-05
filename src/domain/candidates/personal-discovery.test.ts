import { describe, expect, it } from "vitest";
import { assessPersonalGoal, DEFAULT_PERSONAL_GOALS, parsePersonalIndustries, personalWorkEmailFailure } from "./personal-discovery";
import { bucketFixture } from "@/domain/recipient-buckets/test-fixtures";

const goal = DEFAULT_PERSONAL_GOALS[0]!;
const source = (title: string, industrySignals = ["Software"], domain = "juniper-product.example") => ({
  currentTitle: title,
  currentOrganization: { name: "Juniper Product Lab", domain },
  industrySignals,
});

describe("Personal discovery ranking gold set", () => {
  it.each([
    ["Product Analyst", 100],
    ["Junior Product Analyst", 100],
    ["Technical Product Analyst", 90],
    ["Product Operations Analyst", 70],
  ])("places %s at %i", (title, rank) => {
    expect(assessPersonalGoal(goal, "peers", source(title))).toMatchObject({ rank });
  });

  it.each([
    ["Product Marketing Analyst", "unrelated-title"],
    ["Account Executive", "unrelated-title"],
    ["Product Analyst Team Lead", "peer-level-outside-scope"],
  ])("excludes %s", (title, rejected) => {
    expect(assessPersonalGoal(goal, "peers", source(title))).toEqual({ rejected });
  });

  it("uses recruiter hiring evidence independently from peer titles", () => {
    expect(assessPersonalGoal(goal, "recruiters", source("Product Recruiter"))).toMatchObject({ rank: 100 });
    expect(assessPersonalGoal(goal, "recruiters", source("Technical Recruiter"))).toMatchObject({ rank: 65 });
    expect(assessPersonalGoal(goal, "recruiters", source("Engineering Recruiter"))).toEqual({ rejected: "recruiting-focus-mismatch" });
    expect(assessPersonalGoal(goal, "recruiters", source("Recruiter"))).toEqual({ rejected: "recruiting-focus-missing" });
  });

  it("uses OR among industries and AND with exact company and role", () => {
    const strictGoal = { ...goal, companyDomain: "juniper-product.example" };
    const industries = parsePersonalIndustries(["Financial Services", "Software", "Software"]);
    expect(industries).toEqual(["Financial Services", "Software"]);
    expect(assessPersonalGoal(strictGoal, "peers", source("Product Analyst"), industries)).toMatchObject({ rank: 100 });
    expect(assessPersonalGoal(strictGoal, "peers", source("Product Analyst", ["Industrial Automation"]), industries)).toEqual({ rejected: "industry-outside-filter" });
    expect(assessPersonalGoal(strictGoal, "peers", source("Product Analyst", ["Software", "Financial Services"]), industries)).toEqual({ rejected: "industry-evidence-missing" });
    expect(assessPersonalGoal(strictGoal, "peers", source("Product Analyst", ["Software"], "juniper-product.example.org"), industries)).toEqual({ rejected: "target-company-mismatch" });
    expect(assessPersonalGoal(strictGoal, "peers", source("Product Marketing Analyst"), industries)).toEqual({ rejected: "unrelated-title" });
  });

  it("requires verified, employer-domain mail with a trustworthy identity match", () => {
    const record = { ...bucketFixture("peers").source, ...source("Product Analyst") };
    expect(personalWorkEmailFailure({ ...record, email: { address: "", verificationStatus: "unknown" } })).toBe("work-email-missing");
    expect(personalWorkEmailFailure({ ...record, email: { address: "test@juniper-product.example", verificationStatus: "unverified" } })).toBe("work-email-unverified");
    expect(personalWorkEmailFailure({ ...record, email: { address: "test@personal.example", verificationStatus: "verified" } })).toBe("work-email-employer-mismatch");
    expect(personalWorkEmailFailure({ ...record, email: { address: "test@juniper-product.example", verificationStatus: "verified" } })).toBeUndefined();
  });
});
