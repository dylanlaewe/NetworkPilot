import { lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { ApolloAdapter, ApolloProviderError } from "@/infrastructure/providers/apollo/adapter";
import { readApolloConfig } from "@/infrastructure/providers/apollo/config";
import { FetchApolloTransport } from "@/infrastructure/providers/apollo/http";
import type { ApolloBudgetRepository, ApolloCreditUsage, ApolloHttpTransport } from "@/infrastructure/providers/apollo/types";
import { companiesWithExistingOutreach } from "@/infrastructure/providers/apollo/scoped-runtime";
import {
  assessPersonalGoal, personalGoalTitles, personalWorkEmailFailure,
  type PersonalIndustry, type PersonalSearchBucket, type PersonalSearchGoal,
} from "@/domain/candidates/personal-discovery";
import type { CandidateSourceRecord } from "@/domain/candidates";
import { SqliteSimulationRepository } from "./database";
import { resolveDatastoreTopology } from "./datastore-topology";
import { listPersonalGoals } from "./personal-discovery-goals";
import { completeScopedCandidateRecords } from "./scoped-candidate-completion";
import { readConfirmedContactIndex } from "./draft-queue";

const SEARCH = "/api/v1/mixed_people/api_search";
const MATCH = "/api/v1/people/match";
const CREDIT = "/api/v1/usage_stats/credit_usage_stats";
const PAGE_SIZE = 25;
const MAX_PAGE = 500;
const PREFIX = "personal.apollo-usage.";
const BALANCE = "personal.apollo-balance";
const TERMS = "personal.apollo-enrichment-controls";
const RETRY = "personal.apollo-retry";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function personalLiveEnabled(): boolean {
  if (process.env.NETWORKPILOT_PERSONAL_LIVE_DISCOVERY !== "true") return false;
  const paths = resolveDatastoreTopology();
  const directory = resolve("data/personal-live/live");
  const database = resolve(directory, "personal.sqlite");
  const file = lstatSync(database);
  if (process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ||
      process.env.NETWORKPILOT_GMAIL_ENABLED !== "false" ||
      process.env.NETWORKPILOT_APOLLO_ENABLED !== "false" || process.env.APOLLO_API_KEY ||
      process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
      paths.canonical.path !== database || paths.recruiterSource.path !== database ||
      paths.system.path !== database || process.env.NETWORKPILOT_RESUME_STORAGE_PATH !== resolve(directory, "resumes") ||
      !file.isFile() || file.nlink !== 1 || realpathSync(database) !== database ||
      realpathSync(resolve(directory, "resumes")) !== resolve(directory, "resumes"))
    throw new Error("personal-live-isolation-required");
  const repo = new SqliteSimulationRepository(database, { readonly: true, fileMustExist: true });
  try {
    if (repo.getSetting("personalLiveDiscovery") !== "v1" || repo.getSetting("datasetType") || repo.getSetting("personalTestbench"))
      throw new Error("personal-live-database-required");
  } finally { repo.close(); }
  return true;
}

export function openPersonalLive(readonly = false) {
  if (!personalLiveEnabled()) throw new Error("personal-live-mode-required");
  const repository = new SqliteSimulationRepository(resolveDatastoreTopology().canonical.path, { readonly, fileMustExist: true });
  try {
    repository.assertRuntimeSchema();
    return repository;
  } catch (error) {
    repository.close();
    throw error;
  }
}

export type UsageRow = {
  id: string;
  at: string;
  operation: "search" | "enrichment" | "credit-balance";
  endpoint: typeof SEARCH | typeof MATCH | typeof CREDIT;
  status: "pending" | "completed" | "failed" | "uncertain";
  requests: number;
  credits: number | null;
  estimate: number;
  creditBasis: "documented-zero" | "observed" | "unknown";
  reason?: string;
  matches?: number;
  searchId?: string;
};
type BalanceView = ApolloCreditUsage & { source: "Apollo" };
const usage = (repository: SqliteSimulationRepository, id: string) =>
  read<UsageRow>(repository, PREFIX + id);
const read = <T>(repository: SqliteSimulationRepository, key: string): T | undefined => {
  const value = repository.getSetting(key);
  return value ? JSON.parse(value) as T : undefined;
};
const save = (repository: SqliteSimulationRepository, row: UsageRow) =>
  repository.setSetting(PREFIX + row.id, JSON.stringify(row), new Date());

export function personalLiveUsage(repository: SqliteSimulationRepository) {
  const all = repository.native.prepare(
    "SELECT value FROM campaign_settings WHERE key LIKE 'personal.apollo-usage.%' ORDER BY updated_at_utc DESC, key",
  ).pluck().all() as string[];
  const rows = all.map(value => JSON.parse(value) as UsageRow);
  const snapshot = read<BalanceView>(repository, BALANCE);
  const balance = snapshot?.cycleEnd && Date.parse(snapshot.cycleEnd) > Date.now() ? snapshot : undefined;
  return {
    rows: rows.slice(0, 30),
    searches: rows.filter(row => row.operation === "search").length,
    requests: rows.reduce((total, row) => total + row.requests, 0),
    enrichments: rows.filter(row => row.operation === "enrichment" && row.requests > 0).length,
    confirmed: rows.filter(row => row.operation === "enrichment").reduce((total, row) => total + (row.credits ?? 0), 0),
    unknown: rows.filter(row => row.operation === "enrichment" && row.requests > 0 && row.credits === null).length,
    requiresReconciliation: rows.some(row => row.operation === "enrichment" && row.requests > 0 &&
      ((row.credits ?? 0) > 1 || row.status === "uncertain" || row.status === "pending")),
    balance,
    allowed: read<{ confirmed: boolean }>(repository, TERMS)?.confirmed === true,
    hasKey: personalLiveApolloConfigured(),
    searchConnection: rows.find(row => row.operation === "search" && row.requests > 0),
    balanceConnection: rows.find(row => row.operation === "credit-balance" && row.requests > 0),
  };
}

export function personalLiveApolloConfigured() {
  return process.env.NETWORKPILOT_PERSONAL_APOLLO_ENABLED === "true" &&
    Boolean(process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY?.trim());
}

export function setIncludedEnrichment(repository: SqliteSimulationRepository, confirmed: boolean) {
  repository.setSetting(TERMS, JSON.stringify({ confirmed }), new Date());
}

type CandidateMatch = { record: CandidateSourceRecord; rank: number; reason: string };
type SavedSearch = {
  id: string;
  root: string;
  bucket: PersonalSearchBucket;
  goal: PersonalSearchGoal;
  industries: PersonalIndustry[];
  page: number;
  previous?: string;
  next: boolean;
  matches: CandidateMatch[];
  exclusions: Record<string, number>;
};
const searchKey = (id: string) => "personal.apollo-search." + id;
const canonicalId = (person: string) => "zz-import:apollo:" + person;
const PART = /^[a-zA-Z0-9_-]{8,96}$/;
const employerName = (name: string) => name.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

function employerInOutreach(contacts: ReturnType<typeof priorContacts>, organization: CandidateSourceRecord["currentOrganization"]) {
  return (organization.domain && contacts.domains.has(organization.domain.toLowerCase())) ||
    contacts.employerNames.has(employerName(organization.name));
}

function sameEmployer(before: CandidateSourceRecord["currentOrganization"], after: CandidateSourceRecord["currentOrganization"]) {
  if (!after.domain) return false;
  if (before.domain) return before.domain === after.domain;
  if (before.providerId && after.providerId && before.providerId !== after.providerId) return false;
  return employerName(before.name) === employerName(after.name);
}

export function readPersonalSearch(repository: SqliteSimulationRepository, id: string | undefined) {
  if (!id || !PART.test(id)) return undefined;
  return read<SavedSearch>(repository, searchKey(id));
}

export function personalSearchPages(repository: SqliteSimulationRepository, search: SavedSearch) {
  const pages = [search];
  for (let previous = search.previous; previous; ) {
    const page = readPersonalSearch(repository, previous);
    if (!page || page.page !== pages.at(-1)!.page - 1 || page.root !== search.root)
      throw new Error("personal-apollo-search-history-invalid");
    pages.push(page);
    previous = page.previous;
  }
  return pages;
}

function priorContacts(repository: SqliteSimulationRepository) {
  const path = process.env.NETWORKPILOT_PERSONAL_HISTORY_DATABASE;
  if (!path || path === resolveDatastoreTopology().canonical.path || !lstatSync(path).isFile())
    throw new Error("personal-apollo-history-unavailable");
  const history = new SqliteSimulationRepository(path, { readonly: true, fileMustExist: true });
  try {
    const candidates = [...history.listImportedCandidates(), ...repository.listImportedCandidates()];
    const confirmed = [readConfirmedContactIndex(history), readConfirmedContactIndex(repository)];
    const companies = [...companiesWithExistingOutreach(history), ...companiesWithExistingOutreach(repository)];
    const inhibited = new Set([
      ...history.native.prepare("SELECT candidate_id FROM candidate_suppression_entries UNION SELECT candidate_id FROM manual_outreach_records").pluck().all(),
      ...repository.native.prepare("SELECT candidate_id FROM candidate_suppression_entries UNION SELECT candidate_id FROM manual_outreach_records").pluck().all(),
    ] as string[]);
    return {
      ids: new Set([...inhibited, ...confirmed.flatMap(index => [...index.candidateIds]), ...candidates.filter(c => c.source.consent.optedOut || c.source.consent.suppressed || c.source.sourceProviderId === "apollo").map(c => c.id)]),
      domains: new Set(companies.flatMap(company => company.domain ? [company.domain.toLowerCase()] : [])),
      employerNames: new Set(companies.map(company => employerName(company.name))),
      emails: new Set([...confirmed.flatMap(index => [...index.professionalEmails]), ...candidates.map(c => c.source.email.address.trim().toLowerCase()).filter(Boolean)]),
    };
  } finally { history.close(); }
}

function reason(error: unknown): string {
  if (error instanceof ApolloProviderError) return error.category;
  const message = error instanceof Error ? error.message : "";
  return /^(?:personal-apollo|provider)-[a-z-]+$/.test(message) ? message : "personal-apollo-request-uncertain";
}

function transportFor(repository: SqliteSimulationRepository, row: UsageRow, underlying: ApolloHttpTransport): ApolloHttpTransport {
  return {
    async request(input) {
      if (input.path !== row.endpoint || row.requests !== 0)
        throw new Error("personal-apollo-single-request-required");
      const now = new Date();
      repository.transaction(() => {
        row.requests = 1;
        save(repository, row);
      });
      const response = await underlying.request(input);
      if (response.status === 429) {
        const header = response.headers["retry-after"];
        const seconds = header ? Number(header) : NaN;
        const retryAt = Number.isFinite(seconds)
          ? now.getTime() + Math.max(1, seconds) * 1000
          : Math.max(now.getTime() + 60_000, header ? Date.parse(header) || 0 : 0);
        repository.setSetting(RETRY + input.path, JSON.stringify(retryAt), now);
      }
      return response;
    },
  };
}

function client(repository: SqliteSimulationRepository, row: UsageRow, transport: ApolloHttpTransport) {
  const config = readApolloConfig({});
  if (!personalLiveApolloConfigured()) throw new Error("personal-apollo-key-unavailable");
  if ((read<number>(repository, RETRY + row.endpoint) ?? 0) > Date.now())
    throw new Error("personal-apollo-rate-limited");
  const budget: ApolloBudgetRepository = {
    authorizeApolloOperation(input) {
      if (row.operation !== "enrichment" || input.candidateCount !== 1 || input.estimatedMaxExposure !== 1 || !input.hardStop)
        throw new Error("personal-apollo-enrichment-cap");
      return { operationId: input.operationId, estimatedMaxExposure: 1, remainingDaily: 0 };
    },
    recordApolloAttempt() {},
    completeApolloOperation(_id, observed) {
      row.credits = observed;
      row.creditBasis = observed === null ? "unknown" : "observed";
      save(repository, row);
    },
    failApolloOperation() {},
  };
  return new ApolloAdapter(
    { ...config, enabled: true, apiKey: process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY, maxRetries: 0, maxEnrichmentsPerBatch: 1, maxEnrichmentsPerDay: 1, hardStop: true },
    transportFor(repository, row, transport), budget,
    { now: () => new Date(), sleep: async () => {}, datasetClassification: "authorized-provider", localDate: at => at.toISOString().slice(0, 10) },
  );
}

function start(repository: SqliteSimulationRepository, id: string, operation: UsageRow["operation"], endpoint: UsageRow["endpoint"], searchId?: string) {
  const row: UsageRow = {
    id, at: new Date().toISOString(), operation, endpoint, status: "pending", requests: 0,
    credits: operation === "enrichment" ? null : 0, estimate: operation === "enrichment" ? 1 : 0,
    creditBasis: operation === "enrichment" ? "unknown" : "documented-zero", searchId,
  };
  save(repository, row);
  return row;
}

function fail(repository: SqliteSimulationRepository, row: UsageRow, error: unknown) {
  row.reason = reason(error);
  row.status = row.operation === "enrichment" && row.requests > 0 && row.credits === null &&
    !["provider-authentication-failed", "provider-authorization-failed", "provider-rate-limited"].includes(row.reason)
    ? "uncertain" : "failed";
  save(repository, row);
  return row.reason;
}

export async function searchPersonalApollo(repository: SqliteSimulationRepository, input: {
  id: string; bucket: PersonalSearchBucket; goalId: string; industries: PersonalIndustry[]; previous?: string; earlyCareerOnly?: boolean;
}, transport: ApolloHttpTransport = new FetchApolloTransport()) {
  if (!PART.test(input.id)) throw new Error("personal-apollo-request-invalid");
  const previous = readPersonalSearch(repository, input.previous);
  if (input.previous && (!previous || !previous.next)) throw new Error("personal-apollo-page-unavailable");
  const goal = previous?.goal ?? listPersonalGoals(repository).find(goal => goal.id === input.goalId);
  if (!goal || (input.bucket !== "peers" && input.bucket !== "recruiters") || previous && previous.bucket !== input.bucket)
    throw new Error("personal-apollo-goal-required");
  // Search never establishes early-career status. Keep this scope explicit
  // instead of silently returning people outside the selected view.
  if (input.earlyCareerOnly) throw new Error("personal-apollo-early-career-unverified");
  const industries = previous?.industries ?? input.industries;
  const page = (previous?.page ?? 0) + 1;
  const row = repository.transaction(() => {
    if (usage(repository, input.id)) return undefined;
    return start(repository, input.id, "search", SEARCH, previous?.root ?? input.id);
  });
  if (!row) return readPersonalSearch(repository, input.id);
  try {
    const contacts = priorContacts(repository);
    const result = await client(repository, row, transport).search({
      batchId: input.id, specificTitles: personalGoalTitles(goal, input.bucket),
      ...(goal.companyDomain ? { companyDomains: [goal.companyDomain] } : {}),
      seniorities: [], includeSimilarTitles: false, personLocations: ["United States"], page, perPage: PAGE_SIZE,
    });
    const ids = new Set(previous ? personalSearchPages(repository, previous).flatMap(page => page.matches.map(match => match.record.providerRecordId)) : []);
    const exclusions: Record<string, number> = {};
    const count = (key: string, n = 1) => { exclusions[key] = (exclusions[key] ?? 0) + n; };
    if (result.recordRejections?.length) count("Provider record lacked usable identity or title", result.recordRejections.length);
    const matches: CandidateMatch[] = [];
    for (const record of result.records) {
      const id = record.providerRecordId;
      if (ids.has(id) || contacts.ids.has(canonicalId(id))) { count("Already known, suppressed, or contacted"); continue; }
      if (employerInOutreach(contacts, record.currentOrganization)) {
        count("Employer already in outreach"); continue;
      }
      const evidence = assessPersonalGoal(goal, input.bucket, record, industries, true);
      if ("rejected" in evidence) { count(evidence.rejected.replaceAll("-", " ")); continue; }
      ids.add(id);
      matches.push({ record, ...evidence });
    }
    matches.sort((a, b) => b.rank - a.rank || a.record.providerRecordId.localeCompare(b.record.providerRecordId));
    const found: SavedSearch = {
      id: input.id, root: previous?.root ?? input.id, previous: previous?.id, bucket: input.bucket, goal, industries, page, matches, exclusions,
      next: page < MAX_PAGE && (result.totalAvailable === null
        ? result.records.length + (result.recordRejections?.length ?? 0) >= PAGE_SIZE
        : page * PAGE_SIZE < result.totalAvailable),
    };
    repository.transaction(() => {
      repository.setSetting(searchKey(found.id), JSON.stringify(found), new Date());
      save(repository, { ...row, status: "completed", matches: matches.length });
    });
    return found;
  } catch (error) {
    throw new Error(fail(repository, row, error));
  }
}

async function loadBalance(repository: SqliteSimulationRepository, transport: ApolloHttpTransport, searchId?: string) {
  const row = start(repository, randomUUID(), "credit-balance", CREDIT, searchId);
  try {
    const balance = { ...await client(repository, row, transport).creditUsage(), source: "Apollo" as const };
    repository.transaction(() => {
      repository.setSetting(BALANCE, JSON.stringify(balance), new Date());
      save(repository, { ...row, status: "completed" });
    });
    return balance;
  } catch (error) {
    repository.transaction(() => {
      repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(BALANCE);
      fail(repository, row, error);
    });
    throw new Error(row.reason);
  }
}

export const refreshPersonalApolloBalance = (repository: SqliteSimulationRepository, transport: ApolloHttpTransport = new FetchApolloTransport()) =>
  loadBalance(repository, transport);

export async function revealPersonalWorkEmail(repository: SqliteSimulationRepository, input: { searchId: string; personId: string },
  transport: ApolloHttpTransport = new FetchApolloTransport()) {
  const search = readPersonalSearch(repository, input.searchId);
  const person = search?.matches.find(match => match.record.providerRecordId === input.personId);
  if (!search || !person) throw new Error("personal-apollo-person-not-in-search");
  if (repository.findImportedCandidate("apollo", input.personId)) return canonicalId(input.personId);
  if ("rejected" in assessPersonalGoal(search.goal, search.bucket, person.record, search.industries, true))
    throw new Error("personal-apollo-employer-evidence-required");
  const personKey = "personal.apollo-person-attempt." + hash(input.personId);
  const id = randomUUID();
  const lock = "personal.apollo-enrichment-lock";
  const row = repository.transaction(() => {
    if (!read<{ confirmed: boolean }>(repository, TERMS)?.confirmed)
      throw new Error("personal-apollo-included-only-unverified");
    if (repository.getSetting(lock)) throw new Error("personal-apollo-enrichment-in-progress-or-uncertain");
    if (personalLiveUsage(repository).requiresReconciliation) throw new Error("personal-apollo-enrichment-reconciliation-required");
    if (repository.getSetting(personKey)) throw new Error("personal-apollo-enrichment-already-attempted");
    repository.setSetting(lock, id, new Date());
    return start(repository, id, "enrichment", MATCH, search.root);
  });
  try {
    const contacts = priorContacts(repository);
    if (contacts.ids.has(canonicalId(input.personId)) || employerInOutreach(contacts, person.record.currentOrganization))
      throw new Error("personal-apollo-contact-blocked");
    const balance = await loadBalance(repository, transport, search.root);
    if (!balance.cycleEnd || Date.parse(balance.cycleEnd) <= Date.now() ||
        (balance.leadCreditsRemaining ?? 0) < 1 || (balance.leadCreditsLimit ?? 0) < 1)
      throw new Error("personal-apollo-no-included-credits");
    if (!read<{ confirmed: boolean }>(repository, TERMS)?.confirmed)
      throw new Error("personal-apollo-included-only-unverified");
    const authorizedTransport: ApolloHttpTransport = {
      request: request => {
        repository.setSetting(personKey, "attempted", new Date());
        return transport.request(request);
      },
    };
    const [record] = await client(repository, row, authorizedTransport).enrich({
      batchId: id, personIds: [input.personId], persistedSearchPersonIds: [input.personId], creditCostPolicy: "disabled-phone-v1",
    });
    if (!record || !sameEmployer(person.record.currentOrganization, record.currentOrganization) ||
        "rejected" in assessPersonalGoal(search.goal, search.bucket, record, search.industries))
      throw new Error("personal-apollo-employment-changed");
    if (record.consent.suppressed || record.consent.optedOut || personalWorkEmailFailure(record))
      throw new Error("personal-apollo-work-email-unverified");
    const refreshedContacts = priorContacts(repository);
    if (refreshedContacts.ids.has(canonicalId(input.personId)) ||
        employerInOutreach(refreshedContacts, record.currentOrganization) ||
        refreshedContacts.emails.has(record.email.address.trim().toLowerCase()))
      throw new Error("personal-apollo-contact-blocked");
    repository.transaction(() => {
      completeScopedCandidateRecords({
        repository, operationId: `personal-apollo:${id}`, scope: { bucket: search.bucket },
        records: [record], adapterVersion: "personal-live-v1", sourceFingerprint: id, at: new Date(),
      });
      save(repository, { ...row, status: "completed" });
    });
    return canonicalId(input.personId);
  } catch (error) {
    throw new Error(fail(repository, row, error));
  } finally {
    repository.transaction(() => {
      if (row.requests > 0) repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(BALANCE);
      // A crash leaves the lock for operator inspection rather than allowing a double charge.
      if (repository.getSetting(lock) === id) repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(lock);
    });
  }
}
