import type { CandidateSourceRecord } from "./types";
import { classifyRecruiter } from "@/domain/recruiters";
import { RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { normalizeGoalDomain } from "./personal-discovery";

export interface PersonalLiveSearchCriteria {
  titles: string[];
  groups: RecipientBucket[];
  company: string;
  industries: string[];
}

export const normalizeSearchText = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function parsePersonalLiveCriteria(input: { title: string; groups: string[]; company: string; industries: string[] }): PersonalLiveSearchCriteria {
  const entries = (list: string[]) => [...new Map(list.map(value => [normalizeSearchText(value), value.trim()])).values()].filter(Boolean);
  const titles = entries(input.title.split(/[,;\n]/));
  const companies = input.company.trim();
  const industries = entries(input.industries.flatMap(industry => industry.split(/[,;\n]/)));
  if (!titles.length || titles.length > 12 || titles.some(title => title.length > 100) || companies.length > 160 ||
      industries.length > 12 || industries.some(industry => industry.length > 100) ||
      /[\u0000-\u001f\u007f]/.test(companies) || [...titles, ...industries].some(value => /[\u0000-\u001f\u007f]/.test(value)))
    throw new Error("personal-apollo-filters-invalid");
  const groups = RECIPIENT_BUCKETS.filter(group => input.groups.includes(group));
  if (!groups.length || input.groups.some(group => !groups.some(allowed => allowed === group)))
    throw new Error("personal-apollo-group-required");
  return { titles, groups, company: companies, industries };
}

export function exactCompanyDomain(company: string): string | undefined {
  try { return normalizeGoalDomain(company) || undefined; } catch { return undefined; }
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
  if (/(?:^|\b(?:and|acting|interim) )(?:ceo|chief executive officer)\b/.test(title) || /^(?:(?:co founder|founder|owner) (?:and )?)?president\b/.test(title))
    return /\b(?:region|regional|division|divisional|business unit|interim assistant)\b/.test(title) ? undefined : "ceos";
  if (/\b(?:vice president|[sev]?vp|chief .+ officer|head of|director)\b/.test(title)) return "executives";
  if (/\b(?:manager|supervisor|team lead)\b/.test(title) && !/\b(?:product|project|program|account|portfolio|relationship|success) manager\b/.test(title)) return "managers";
  if (/\b(?:president|chief|founder|owner|manager|intern)\b/.test(title) ||
      /^(?:owner|founder|c_suite|director|vp|head|partner|manager|intern)$/.test(seniority)) return undefined;
  return "peers";
}

export function assessPersonalLiveResult(criteria: PersonalLiveSearchCriteria, record: CandidateSourceRecord,
  industryFilterApplied: boolean): RecipientBucket | undefined {
  if (!criteria.titles.some(title => normalizeSearchText(title) === normalizeSearchText(record.currentTitle))) return undefined;
  const bucket = personalLiveTitleGroup(record);
  if (!bucket || !criteria.groups.includes(bucket)) return undefined;
  const domain = exactCompanyDomain(criteria.company);
  if (criteria.company && (domain ? normalizeSearchText(record.currentOrganization.domain ?? "") !== domain
    : normalizeSearchText(record.currentOrganization.name) !== normalizeSearchText(criteria.company))) return undefined;
  if (criteria.industries.length && (record.industrySignals.length || !industryFilterApplied) &&
      !record.industrySignals.some(industry => criteria.industries.some(selection => normalizeSearchText(selection) === normalizeSearchText(industry))))
    return undefined;
  return bucket;
}
