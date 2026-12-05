import type { CandidateSourceRecord } from "./types";
import { classifyRecruiter } from "@/domain/recruiters";
import type { BucketScope } from "@/domain/recipient-buckets";

const roles = {
  "Product Analyst": {
    aliases: ["Technical Product Analyst"],
    adjacent: ["Product Operations Analyst"],
    focus: ["product", "analytics", "data"],
  },
  "Data Analyst": {
    aliases: ["Data Analytics Analyst"],
    adjacent: ["Reporting Analyst", "Business Intelligence Analyst", "Analytics Engineer"],
    focus: ["analytics", "data", "business intelligence"],
  },
  "Business Intelligence Analyst": {
    aliases: ["BI Analyst"],
    adjacent: ["Reporting Analyst", "Data Analyst", "Analytics Engineer"],
    focus: ["analytics", "data", "business intelligence"],
  },
  "Software Engineer": {
    aliases: ["Software Developer"],
    adjacent: ["Full Stack Engineer", "Backend Engineer", "Application Developer"],
    focus: ["engineering", "software"],
  },
  "Data Engineer": {
    aliases: ["Data Pipeline Engineer"],
    adjacent: ["Analytics Engineer", "Data Integration Engineer"],
    focus: ["data", "analytics", "engineering"],
  },
  "Machine Learning Engineer": {
    aliases: ["ML Engineer", "AI Engineer"],
    adjacent: ["Applied ML Engineer", "Applied Scientist"],
    focus: ["ai", "ml", "artificial intelligence", "machine learning"],
  },
} as const;

export const PERSONAL_TARGET_ROLES = Object.keys(roles) as PersonalTargetRole[];
export type PersonalTargetRole = keyof typeof roles;
export type PersonalSearchBucket = Extract<BucketScope["bucket"], "peers" | "recruiters">;
export interface PersonalSearchGoal {
  id: string;
  role: PersonalTargetRole;
  companyDomain: string;
}
export const PERSONAL_FIXTURE_INDUSTRIES = ["Financial Services", "Software", "Industrial Automation"] as const;
export type PersonalIndustry = (typeof PERSONAL_FIXTURE_INDUSTRIES)[number];
export function parsePersonalIndustries(values: readonly string[]): PersonalIndustry[] {
  const industries = PERSONAL_FIXTURE_INDUSTRIES.filter(industry => values.includes(industry));
  if (values.some(value => !industries.some(industry => industry === value)))
    throw new Error("personal-industry-invalid");
  return [...industries];
}

export const PERSONAL_SEARCH_CAP = 1;
export const PERSONAL_ENRICHMENT_CAP = 3;
export const PERSONAL_GOAL_LIMIT = 12;
export const DEFAULT_PERSONAL_GOALS: PersonalSearchGoal[] = [
  { id: "product-analyst", role: "Product Analyst", companyDomain: "" },
  { id: "data-analyst", role: "Data Analyst", companyDomain: "" },
];

const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function normalizeGoalDomain(value: string): string {
  const domain = value.trim().toLowerCase();
  if (domain && !domainPattern.test(domain)) throw new Error("personal-goal-domain-invalid");
  return domain;
}

export function parsePersonalTargetRole(value: string): PersonalTargetRole {
  if (!Object.hasOwn(roles, value)) throw new Error("personal-goal-role-invalid");
  return value as PersonalTargetRole;
}

const technicalRecruiterTitles = ["Technical Recruiter", "Technical Talent Partner"];
const focusRecruiterTitles: Record<PersonalTargetRole, readonly string[]> = {
  "Product Analyst": ["Product Recruiter", "Analytics Recruiter", "Data Recruiter"],
  "Data Analyst": ["Analytics Recruiter", "Data Recruiter", "Business Intelligence Recruiter"],
  "Business Intelligence Analyst": ["Business Intelligence Recruiter", "Analytics Recruiter", "Data Recruiter"],
  "Software Engineer": ["Engineering Recruiter", "Software Recruiter"],
  "Data Engineer": ["Data Recruiter", "Engineering Recruiter", "Analytics Recruiter"],
  "Machine Learning Engineer": ["AI Recruiter", "Machine Learning Recruiter"],
};
const technicalTitle = /\b(?:technical|technology)\b/;
const otherFocus = /\b(?:product|analytics|data|business intelligence|engineering|software|ai|ml|artificial intelligence|machine learning)\b/;
const normalizeTitle = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const peerTitle = (value: string) =>
  normalizeTitle(value).replace(/^(?:(?:entry level|junior|jr|associate|senior|sr|staff|principal) )+/, "");

export function personalGoalTitles(goal: PersonalSearchGoal, bucket: PersonalSearchBucket): string[] {
  const titles = bucket === "recruiters"
    ? [...focusRecruiterTitles[goal.role], ...technicalRecruiterTitles]
    : [goal.role, ...roles[goal.role].aliases, ...roles[goal.role].adjacent];
  const seniorities = bucket === "recruiters" ? ["Senior"] : ["Junior", "Associate", "Senior"];
  return [...titles, ...seniorities.flatMap(prefix => titles.map(title => `${prefix} ${title}`))];
}

export type GoalEvidence =
  | { rank: number; reason: string }
  | { rejected: "target-company-mismatch" | "employer-evidence-missing" | "unrelated-title" | "peer-level-outside-scope" | "recruiting-focus-missing" | "recruiting-focus-mismatch" | "recruiting-role-ineligible" | "industry-evidence-missing" | "industry-outside-filter" };

type GoalSource = Pick<CandidateSourceRecord, "currentTitle" | "currentOrganization" | "responsibilityEvidence" | "providerMetadata" | "industrySignals">;

export function assessPersonalGoal(
  goal: PersonalSearchGoal,
  bucket: PersonalSearchBucket,
  source: GoalSource,
  industries: readonly PersonalIndustry[] = [],
  browseWithoutDomain = false,
): GoalEvidence {
  const { currentTitle, currentOrganization } = source;
  const domain = currentOrganization.domain?.toLowerCase();
  const domainVerified = Boolean(domain && domainPattern.test(domain));
  if (!domainVerified && (!browseWithoutDomain || goal.companyDomain || industries.length || !currentOrganization.name.trim()))
    return { rejected: "employer-evidence-missing" };
  if (goal.companyDomain && domain !== goal.companyDomain) return { rejected: "target-company-mismatch" };
  if (industries.length) {
    const observed = [...new Set(source.industrySignals.map(industry => industry.trim().toLowerCase()).filter(Boolean))];
    if (observed.length !== 1 || /^(unknown|unclassified|other|n\/a)$/.test(observed[0]!))
      return { rejected: "industry-evidence-missing" };
    if (!industries.some(industry => industry.toLowerCase() === observed[0]))
      return { rejected: "industry-outside-filter" };
  }
  const evidence = !domainVerified ? " · Employer domain unavailable" : goal.companyDomain ? " · Exact employer domain" : "";
  const role = roles[goal.role];
  if (bucket === "peers") {
    if (/\b(?:director|vice president|vp|head|chief|founder|intern|president|manager|team lead)\b/.test(normalizeTitle(currentTitle)) ||
        /^(director|vp|c suite|owner|founder|manager|head|partner|intern)$/.test(normalizeTitle(source.providerMetadata?.providerSeniority ?? "")))
      return { rejected: "peer-level-outside-scope" };
    const title = peerTitle(currentTitle);
    if (title === peerTitle(goal.role)) return { rank: 100, reason: `Exact ${goal.role} title${evidence}` };
    if (role.aliases.some(alias => peerTitle(alias) === title))
      return { rank: 90, reason: `Recognized ${goal.role} title alias${evidence}` };
    if (role.adjacent.some(adjacent => peerTitle(adjacent) === title))
      return { rank: 70, reason: `Curated adjacent role for ${goal.role}${evidence}` };
    return { rejected: "unrelated-title" };
  }
  const recruiter = classifyRecruiter({
    title: currentTitle, employerName: currentOrganization.name,
    internalCompanyMatch: true, minimumExperience: null, maximumExperience: null,
  });
  if (!recruiter.accepted || source.responsibilityEvidence?.some(item => item.kind === "internal-recruiting" && item.value === "agency"))
    return { rejected: "recruiting-role-ineligible" };
  const title = normalizeTitle(currentTitle);
  if (role.focus.some(focus => ` ${title} `.includes(` ${focus} `)))
    return { rank: 100, reason: `Title signals relevant hiring focus${evidence}` };
  if (otherFocus.test(title)) return { rejected: "recruiting-focus-mismatch" };
  if (technicalTitle.test(title))
    return { rank: 65, reason: `Technical recruiting title · Specific hiring focus unconfirmed${evidence}` };
  return { rejected: "recruiting-focus-missing" };
}

export function personalWorkEmailFailure(record: CandidateSourceRecord): string | undefined {
  const { address, verificationStatus } = record.email;
  if (!address) return "work-email-missing";
  if (verificationStatus !== "verified" || record.providerMetadata?.matchConfidence === "low")
    return "work-email-unverified";
  if (address.split("@").at(-1)?.toLowerCase() !== record.currentOrganization.domain?.toLowerCase())
    return "work-email-employer-mismatch";
}
