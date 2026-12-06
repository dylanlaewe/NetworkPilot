import type { CandidateSourceRecord } from "./types";
import { classifyRecruiter } from "@/domain/recruiters";
import { RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { assessPersonalGoal, normalizeGoalDomain, PERSONAL_TARGET_ROLES, personalGoalTitles } from "./personal-discovery";
import { AUTHORITATIVE_OPERATING_COMPANY_DOMAINS } from "@/domain/targeting/authoritative-company-registry";
import { TARGET_COMPANIES } from "@/domain/targeting";
import { personalIndustryFilters, personalIndustryMatches, type PersonalIndustryFilter } from "./personal-industries";

export const DEFAULT_PERSONAL_TARGET = 5;
export const MAX_PERSONAL_TARGET = 25;
export const PERSONAL_SEARCH_PAGES_PER_GROUP = 3;
export const personalLookupAllowance = (target: number) => target * 2;

export interface PersonalLiveSearchCriteria {
  titles: string[];
  groups: RecipientBucket[];
  company: string;
  industries: string[];
  companies?: string[];
  strategy?: "target-roles-v1";
}

export const normalizeSearchText = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function parsePersonalLiveCriteria(input: { title: string; groups: string[]; company: string; industries: string[]; companies?: string[]; targetRoles?: boolean }): PersonalLiveSearchCriteria {
  const entries = (list: string[]) => [...new Map(list.map(value => [normalizeSearchText(value), value.trim()])).values()].filter(Boolean);
  const titles = entries(input.title.split(input.targetRoles ? /\n/ : /[,;\n]/));
  const company = input.company.trim();
  const companies = entries(input.companies ?? []);
  const industries = entries(input.targetRoles ? input.industries : input.industries.flatMap(industry => industry.split(/[,;\n]/)));
  if (!titles.length || titles.length > 12 || titles.some(title => title.length > 120) || company.length > 160 ||
      companies.length > 12 || companies.some(value => value.length > 160) ||
      industries.length > 12 || industries.some(industry => industry.length > 160) ||
      [...titles, ...industries, company, ...companies].some(value => /[\u0000-\u001f\u007f]/.test(value)))
    throw new Error("personal-apollo-filters-invalid");
  const groups = RECIPIENT_BUCKETS.filter(group => input.groups.includes(group));
  if (!groups.length || input.groups.some(group => !groups.some(allowed => allowed === group)))
    throw new Error("personal-apollo-group-required");
  return { titles, groups, company, industries, ...(input.targetRoles ? {companies, strategy: "target-roles-v1" as const} : {}) };
}

const functionalTitles = {
  product: {
    recruiters: ["Product Recruiter", "Product Talent Partner", "Product Talent Acquisition Partner"],
    managers: ["Product Analytics Manager", "Product Operations Manager", "Manager of Product Analytics", "Product Analysis Team Lead"],
    executives: ["Director of Product Analytics", "Director of Product", "Head of Product", "VP of Product", "Chief Product Officer"],
    ceos: ["CEO", "Chief Executive Officer", "President", "Founder and CEO", "Co-Founder and CEO"],
  },
  data: {
    recruiters: ["Data Recruiter", "Analytics Recruiter", "Data Science Recruiter", "Business Intelligence Recruiter"],
    managers: ["Analytics Manager", "Data Analytics Manager", "Business Intelligence Manager", "Data Engineering Manager", "Data Science Manager"],
    executives: ["Director of Analytics", "Director of Data Science", "Director of Data Engineering", "Head of Analytics", "VP of Data", "Chief Data Officer"],
    ceos: ["CEO", "Chief Executive Officer", "President", "Founder and CEO", "Co-Founder and CEO"],
  },
  engineering: {
    recruiters: ["Engineering Recruiter", "Software Recruiter", "Machine Learning Recruiter", "AI Recruiter"],
    managers: ["Engineering Manager", "Software Engineering Manager", "Machine Learning Engineering Manager", "Software Development Manager", "Engineering Team Lead"],
    executives: ["Director of Engineering", "Director of Software Engineering", "Head of Engineering", "VP of Engineering", "Chief Technology Officer"],
    ceos: ["CEO", "Chief Executive Officer", "President", "Founder and CEO", "Co-Founder and CEO"],
  },
  climateRisk: {
    recruiters: ["Climate Recruiter", "Climate Risk Recruiter"],
    managers: ["Climate Risk Manager", "Climate Risk Modeling Manager", "Climate Risk Modelling Manager", "Climate Risk Team Lead"],
    executives: ["Director of Climate Risk", "Head of Climate Risk", "Climate Risk Director"],
    ceos: [],
  },
  clinicalResearch: {
    recruiters: ["Clinical Research Recruiter", "Clinical Trials Recruiter"],
    managers: ["Clinical Research Manager", "Clinical Trials Manager", "Clinical Research Team Lead"],
    executives: ["Director of Clinical Research", "Clinical Research Director", "Director of Clinical Trials", "Head of Clinical Research", "VP of Clinical Research"],
    ceos: [],
  },
} as const;

const executiveCompanyTerms = {
  product: /\b(?:product|software|design|platform|technology|digital)\b/i,
  data: /\b(?:analytics|data|intelligence|research|ai|technology)\b/i,
  engineering: /\b(?:software|engineering|technology|ai|robotics|computing)\b/i,
  climateRisk: /\bclimate\b/i,
  clinicalResearch: /\bclinical (?:research|trials)\b/i,
};
const seniority = {
  recruiters: [], peers: [], managers: ["manager"], executives: ["director", "head", "vp", "c_suite"], ceos: ["c_suite", "owner", "founder"],
} as const;

function titleFamily(title: string): keyof typeof functionalTitles | undefined {
  const role = normalizeSearchText(title);
  if (/\bclimate risk\b/.test(role)) return "climateRisk";
  if (/\bclinical (?:research|trial|trials)\b/.test(role)) return "clinicalResearch";
  if (/\bproduct\b/.test(role)) return "product";
  if (/\b(?:data|analytics|business intelligence|reporting)\b/.test(role)) return "data";
  if (/\b(?:software|engineering|developer|machine learning|ai|applied scientist)\b/.test(role)) return "engineering";
}

const roleText = (title: string) => normalizeSearchText(title).replace(/[\p{P}\p{S}]+/gu, " ").trim().replace(/\s+/g, " ");
const peerTitle = (title: string) => roleText(title).replace(/^(?:(?:junior|jr|associate|senior|sr|staff|principal) )+/, "");
const leaderTitle = (title: string) => roleText(title)
  .replace(/^(?:senior |sr |acting |interim )/, "")
  .replace(/^(?:chief executive officer|ceo) (?:and )?(?:founder|co founder|president)$/, "ceo")
  .replace(/^(?:co founder|founder|president) (?:and )?(?:ceo|chief executive officer)$/, "ceo")
  .replace(/^chief executive officer$/, "ceo");

export function personalTargetQuery(criteria: PersonalLiveSearchCriteria, group: RecipientBucket) {
  const families = criteria.titles.map(titleFamily).filter(family => family !== undefined);
  const companies = criteria.companies ?? (criteria.company ? [criteria.company] : []);
  const titles = new Set<string>();
  for (const role of criteria.titles) {
    const catalog = PERSONAL_TARGET_ROLES.find(value => normalizeSearchText(value) === normalizeSearchText(role));
    const family = titleFamily(role);
    titles.add(role);
    if (group === "peers" && catalog) personalGoalTitles({id: "", role: catalog, companyDomain: ""}, "peers").forEach(title => titles.add(title));
    if (group !== "peers" && family) functionalTitles[family][group].forEach(title => titles.add(title));
  }
  const companiesScoped = companies.length > 0 || criteria.industries.length > 0;
  if (group === "ceos" && companiesScoped) functionalTitles.product.ceos.forEach(title => titles.add(title));
  return { titles: [...titles].slice(0, 99), seniorities: [...seniority[group]], families };
}

export function personalTargetRank(criteria: PersonalLiveSearchCriteria, group: RecipientBucket, record: CandidateSourceRecord) {
  const title = roleText(record.currentTitle);
  if (criteria.titles.some(role => roleText(role) === title)) return 100;
  if (group !== "peers") return 80;
  if (criteria.titles.some(role => peerTitle(role) === peerTitle(title))) return 95;
  return Math.max(70, ...criteria.titles.flatMap(role => {
    const catalog = PERSONAL_TARGET_ROLES.find(value => normalizeSearchText(value) === normalizeSearchText(role));
    if (!catalog) return [];
    const evidence = assessPersonalGoal({id:"",role:catalog,companyDomain:""}, "peers", record, [], true);
    return "rank" in evidence ? [evidence.rank] : [];
  }));
}

export function personalMatchReason(criteria: PersonalLiveSearchCriteria | undefined, bucket: RecipientBucket,
  title: string, employer: CandidateSourceRecord["currentOrganization"]) {
  const titles = criteria?.titles ?? [];
  const exact = titles.find(role => roleText(role) === roleText(title));
  const variant = bucket === "peers" && titles.find(role => peerTitle(role) === peerTitle(title));
  const adjacent = bucket === "peers" && titles.find(role => {
    const catalog = PERSONAL_TARGET_ROLES.find(value => normalizeSearchText(value) === normalizeSearchText(role));
    return catalog && personalGoalTitles({ id: "", role: catalog, companyDomain: "" }, "peers")
      .some(candidateTitle => peerTitle(candidateTitle) === peerTitle(title));
  });
  const companies = criteria?.companies ?? (criteria?.company ? [criteria.company] : []);
  const employerMatches = companies.some(company => matchesPersonalCompany(company, employer));
  const roleReason = exact ? `Reported title matches ${exact}.` : variant
    ? `Reported title is a seniority variant of ${variant}.` : adjacent
      ? `Reported title matches a related role for ${adjacent}.` : bucket === "recruiters"
        ? "Reported title indicates recruiting. Hiring ownership is unknown." : bucket === "peers"
          ? "Grouped as an individual contributor based on the reported title." : "Group inferred from the reported title. Responsibility and hiring scope are unknown.";
  return employerMatches ? `${roleReason} Reported employer matches your company filter.` : roleReason;
}

export function personalProviderCompanyDomain(company: string) {
  return exactCompanyDomain(company) ?? TARGET_COMPANIES
    .filter(value => normalizeSearchText(value.canonicalName) === normalizeSearchText(company))
    .map(value => AUTHORITATIVE_OPERATING_COMPANY_DOMAINS[value.id]).find(Boolean);
}

export function exactCompanyDomain(company: string): string | undefined {
  try { return normalizeGoalDomain(company) || undefined; } catch { return undefined; }
}

export function matchesPersonalCompany(selection: string, employer: {name: string; domain?: string}) {
  const expected = normalizeSearchText(selection), name = normalizeSearchText(employer.name), domain = normalizeSearchText(employer.domain ?? "");
  return expected === domain || expected === name || TARGET_COMPANIES.some(company =>
    normalizeSearchText(company.canonicalName) === expected && domain === AUTHORITATIVE_OPERATING_COMPANY_DOMAINS[company.id]);
}

export function personalSearchName(record: CandidateSourceRecord): string {
  const { firstName, lastName } = record.person;
  const obscured = record.fieldProvenance.person?.sourceFields?.includes("apollo.person.last_name_obfuscated") ?? false;
  return [!/[\*•…]/u.test(firstName) ? firstName : "", !obscured && !/[\*•…]/u.test(lastName) ? lastName : ""].filter(Boolean).join(" ") || "Name unavailable";
}

export function personalLiveTitleGroup(record: CandidateSourceRecord): RecipientBucket | undefined {
  const title = normalizeSearchText(record.currentTitle).replace(/[.–—\-/]/g, " ");
  const seniority = normalizeSearchText(record.providerMetadata?.providerSeniority ?? "");
  if (seniority === "intern" || /\b(?:assistant to|office of the|former)\b/.test(title)) return undefined;
  if (/\b(?:recruiter|recruiting|recruitment|talent acquisition|talent partner|executive search|staffing)\b/.test(title)) {
    const recruiter = classifyRecruiter({ title: record.currentTitle, employerName: record.currentOrganization.name,
      internalCompanyMatch: true, minimumExperience: null, maximumExperience: null });
    return recruiter.accepted && !record.responsibilityEvidence?.some(item => item.kind === "internal-recruiting" && item.value === "agency")
      ? "recruiters" : undefined;
  }
  if (/\b(?:assistant|associate|deputy) (?:vice )?president\b/.test(title)) return undefined;
  const scopeText = roleText(title);
  if (/(?:^(?:(?:acting|interim|co) )?|\b(?:and|acting|interim) )(?:ceo|chief executive officer)\b/.test(scopeText) ||
      /^(?:(?:co founder|founder|owner) (?:and )?)?president\b/.test(scopeText))
    return /\b(?:region|regional|division|divisional|business unit|interim assistant|emeritus)\b/.test(scopeText) ? undefined : "ceos";
  if (/\b(?:vice president|[sev]?vp|chief .+ officer|head of|director)\b/.test(title)) return "executives";
  if (/\b(?:manager|supervisor|team lead)\b/.test(title) && !/\b(?:product|project|program|account|portfolio|relationship|success) manager\b/.test(title)) return "managers";
  if (/\b(?:president|chief|founder|owner|manager|intern)\b/.test(title) ||
      /^(?:owner|founder|c_suite|director|vp|head|partner|manager|intern)$/.test(seniority)) return undefined;
  return "peers";
}

export function assessPersonalLiveResult(criteria: PersonalLiveSearchCriteria, record: CandidateSourceRecord,
  industryFilterApplied: boolean, appliedIndustry?: PersonalIndustryFilter): RecipientBucket | undefined {
  const bucket = personalLiveTitleGroup(record);
  if (!bucket || !criteria.groups.includes(bucket)) return undefined;
  const companies = criteria.companies ?? (criteria.company ? [criteria.company] : []);
  if (companies.length && !companies.some(company => matchesPersonalCompany(company, record.currentOrganization))) return undefined;
  if (criteria.industries.length) {
    const filters = appliedIndustry ? [appliedIndustry] : personalIndustryFilters(criteria.industries);
    const fits = filters.some(filter => {
      const observed = filter.kind === "naics" ? record.currentOrganization.naicsCodes : record.industrySignals;
      return observed?.length ? personalIndustryMatches(filter, observed) : industryFilterApplied;
    });
    if (!fits) return undefined;
  }
  if (criteria.strategy === "target-roles-v1") {
    const {titles, families} = personalTargetQuery(criteria, bucket);
    const matchTitle = bucket === "peers" ? peerTitle : leaderTitle;
    const exact = titles.some(title => matchTitle(title) === matchTitle(record.currentTitle));
    if (!exact) return undefined;
    if (bucket === "ceos" && !criteria.titles.some(title => roleText(title) === roleText(record.currentTitle)) &&
        !companies.length && !criteria.industries.length && !families.some(family => executiveCompanyTerms[family].test(
          [record.currentOrganization.name, ...record.industrySignals].join(" "),
        ))) return undefined;
  } else if (!criteria.titles.some(title => normalizeSearchText(title) === normalizeSearchText(record.currentTitle))) return undefined;
  return bucket;
}
