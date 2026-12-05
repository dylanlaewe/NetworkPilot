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
import { assessPersonalLiveResult, exactCompanyDomain, personalSearchName, personalTargetQuery, type PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import type { RecipientBucket } from "@/domain/recipient-buckets";
import { BUCKET_LABELS, RECIPIENT_BUCKET_VERSION } from "@/domain/recipient-buckets";
import { commandCenterSnapshotId, type CommandCenterDraftReview } from "@/application/command-center-drafts";
import { initialResumeSelection } from "@/application/resumes/recruiter-default";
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
  const directory = resolve("data/personal-live", process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? "mock" : "live");
  const database = resolve(directory, "personal.sqlite");
  const file = lstatSync(database);
  if (process.env.NETWORKPILOT_PERSONAL_TESTBENCH === "true" ||
      process.env.NETWORKPILOT_APOLLO_ENABLED !== "false" || process.env.APOLLO_API_KEY ||
      process.env.NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED !== "false" ||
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
  const rows = process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? [] : all.map(value => JSON.parse(value) as UsageRow);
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

export function personalLookupAvailability(usage: ReturnType<typeof personalLiveUsage>) {
  if (process.env.NETWORKPILOT_PERSONAL_MOCK === "true") return "fictional" as const;
  if (!usage.hasKey) return "configuration" as const;
  if (usage.requiresReconciliation) return "reconcile" as const;
  if (!usage.allowed) return "billing" as const;
  if (usage.balanceConnection?.reason === "provider-authorization-failed") return "scope" as const;
  if (usage.balanceConnection?.reason === "provider-authentication-failed") return "configuration" as const;
  if (usage.balanceConnection?.reason?.includes("rate-limited")) return "rate" as const;
  if (!usage.balance || Date.now() - Date.parse(usage.balance.observedAt) > 15 * 60 * 1000) return "balance" as const;
  if ((usage.balance.leadCreditsRemaining ?? 0) < 1) return "empty" as const;
  return "ready" as const;
}

export function personalLiveApolloConfigured() {
  if (process.env.NETWORKPILOT_PERSONAL_MOCK === "true") return true;
  return process.env.NETWORKPILOT_PERSONAL_APOLLO_ENABLED === "true" &&
    Boolean(process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY?.trim());
}

const fixtureSearchRows = [
  {id: "personal-mock-recruiter", first_name: "Morgan", last_name_obfuscated: "F***", title: "Technical Recruiter"},
  {id: "personal-mock-peer", first_name: "Avery", last_name_obfuscated: "P***", title: "Climate Risk Modeler"},
  {id: "personal-mock-manager", first_name: "Jamie", last_name: "Example", title: "Engineering Manager"},
  {id: "personal-mock-executive", first_name: "Sam", last_name_obfuscated: "D***", title: "Research Director"},
  {id: "personal-mock-chief", first_name: "Robin", last_name_obfuscated: "Q***", title: "Chief Executive Officer"},
  {id: "personal-mock-product", first_name: "Riley", last_name: "Example", title: "Product Analyst"},
  {id: "personal-mock-data", first_name: "Taylor", last_name_obfuscated: "Q***", title: "Data Analyst"},
  {id: "personal-mock-focus", first_name: "Alex", last_name_obfuscated: "Q***", title: "Product Recruiter"},
  {id: "personal-mock-product-manager", first_name: "Nico", last_name_obfuscated: "Q***", title: "Product Analytics Manager"},
  {id: "personal-mock-product-executive", first_name: "Jordan", last_name_obfuscated: "Q***", title: "Director of Product Analytics"},
];

function personalApolloTransport(): ApolloHttpTransport {
  if (process.env.NETWORKPILOT_PERSONAL_MOCK !== "true") return new FetchApolloTransport();
  return { async request({path, body}) {
    if (path !== SEARCH) throw new Error("personal-apollo-fixture-enrichment-disabled");
    const request = body as {person_titles?: string[]};
    const people = fixtureSearchRows.filter(row => request.person_titles?.some(title => title.toLowerCase() === row.title.toLowerCase()))
      .map(row => ({...row, organization: {name: "Fictional Research Lab", primary_domain: "research.example", industry: "Software"}}));
    return {status: 200, headers: {}, body: JSON.stringify({people, total_entries: people.length ? 26 : 0})};
  }};
}

export function setIncludedEnrichment(repository: SqliteSimulationRepository, confirmed: boolean) {
  repository.setSetting(TERMS, JSON.stringify({ confirmed }), new Date());
}

type CandidateMatch = { record: CandidateSourceRecord; rank: number; reason?: string; bucket?: RecipientBucket };
type SavedSearch = {
  id: string;
  root: string;
  bucket: PersonalSearchBucket;
  goal?: PersonalSearchGoal;
  industries: PersonalIndustry[];
  criteria?: PersonalLiveSearchCriteria;
  scopedGroup?: RecipientBucket;
  page: number;
  previous?: string;
  next: boolean;
  matches: CandidateMatch[];
  exclusions: Record<string, number>;
};
const searchKey = (id: string) => "personal.apollo-search." + id;
export const personalCandidateId = (person: string) => "zz-import:apollo:" + person;
const canonicalId = personalCandidateId;
const PART = /^[a-zA-Z0-9_-]{8,96}$/;
const employerName = (name: string) => name.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

function employerInOutreach(contacts: ReturnType<typeof priorContacts>, organization: CandidateSourceRecord["currentOrganization"], excludeId?: string) {
  return contacts.companies.some(({candidateId, employer}) => candidateId !== excludeId &&
    (Boolean(organization.domain && employer.domain?.toLowerCase() === organization.domain.toLowerCase()) ||
      employerName(employer.name) === employerName(organization.name)));
}

function employerDisallowed(contacts: ReturnType<typeof priorContacts>, organization: CandidateSourceRecord["currentOrganization"]) {
  return contacts.disallowed.some(company =>
    Boolean(organization.providerId && company.provider_employer_id === organization.providerId) ||
    Boolean(organization.domain && company.reviewed_domain === organization.domain.toLowerCase()));
}

function sameEmployer(before: CandidateSourceRecord["currentOrganization"], after: CandidateSourceRecord["currentOrganization"]) {
  if (before.providerId && after.providerId && before.providerId !== after.providerId) return false;
  if (before.domain) return before.domain === after.domain;
  return employerName(before.name) === employerName(after.name);
}

export function readPersonalSearch(repository: SqliteSimulationRepository, id: string | undefined) {
  if (!id || !PART.test(id)) return undefined;
  return read<SavedSearch>(repository, searchKey(id));
}

export function personalSearchGroups(search: SavedSearch): RecipientBucket[] {
  return search.scopedGroup ? [search.scopedGroup] : search.criteria?.groups ?? [search.bucket];
}

export function availablePersonalSearches(repository: SqliteSimulationRepository, ids: string[]) {
  const requested = ids.map(id => readPersonalSearch(repository, id)).filter(search => search !== undefined);
  if (requested.length) return requested;
  const values = repository.native.prepare(`SELECT value FROM campaign_settings WHERE key LIKE 'personal.apollo-search.%'
    AND json_array_length(value,'$.matches') > 0 ORDER BY updated_at_utc DESC, key LIMIT 50`).pluck().all() as string[];
  const available = new Set<RecipientBucket>();
  return values.map(value => JSON.parse(value) as SavedSearch).filter(search => {
    const represented = search.matches.map(match => match.bucket ?? search.bucket);
    if (!represented.some(group => !available.has(group))) return false;
    represented.forEach(group => available.add(group));
    return true;
  }).reverse();
}

const personDetailsKey = (personId: string) => `personal.apollo-details.${hash(personId)}`;
const DRAFT = "personal.apollo-draft.";
export const readPersonalApolloDetails = (repository: SqliteSimulationRepository, personId: string) =>
  read<CandidateSourceRecord>(repository, personDetailsKey(personId));
const dismissedResultKey = (personId: string) => `personal.apollo-result-dismissed.${hash(personId)}`;

export function personalVerifiedRecipient(record: CandidateSourceRecord | undefined) {
  if (!record?.person.firstName || !record.person.lastName || personalSearchName(record) !== `${record.person.firstName} ${record.person.lastName}` ||
      personalWorkEmailFailure(record) || record.consent.suppressed || record.consent.optedOut) return null;
  return {name: personalSearchName(record), email: record.email.address};
}

export function personalResultIsDismissed(repository: SqliteSimulationRepository, personId: string) {
  return repository.getSetting(dismissedResultKey(personId)) === "true";
}

export function setPersonalResultDismissed(repository: SqliteSimulationRepository, searchId: string, personId: string, dismissed: boolean) {
  getResult(repository, searchId, personId);
  if (dismissed && !personalVerifiedRecipient(savedPersonalRecipient(repository, personId)))
    throw new Error("personal-apollo-draft-recipient-unverified");
  const key = dismissedResultKey(personId);
  if (dismissed) repository.setSetting(key, "true", new Date());
  else repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(key);
}

export function personalSearchLookupTargets(repository: SqliteSimulationRepository, searches: string[], group: string, max: number) {
  if (!Number.isSafeInteger(max) || max < 1 || max > 5) throw new Error("personal-apollo-lookup-count-invalid");
  const seen = new Set<string>();
  const contacts = priorContacts(repository);
  const targets: {searchId:string; personId:string}[] = [];
  for (const searchId of searches) {
    const search = readPersonalSearch(repository, searchId);
    if (!search) continue;
    for (const {record, bucket = search.bucket} of search.matches) {
      const personId = record.providerRecordId;
      if ((group !== "all" && bucket !== group) || seen.has(personId) || personalResultIsDismissed(repository, personId) ||
          contacts.ids.has(canonicalId(personId)) || employerInOutreach(contacts, record.currentOrganization) || employerDisallowed(contacts, record.currentOrganization) ||
          readPersonalApolloDetails(repository, personId) || repository.getSetting(`personal.apollo-person-attempt.${hash(personId)}`)) continue;
      seen.add(personId);
      targets.push({searchId, personId});
      if (targets.length === max) return targets;
    }
  }
  return targets;
}

export interface PersonalDraftSource {record: CandidateSourceRecord; bucket: RecipientBucket; createdAt: string; searchId?: string}
const draftEditKey = (candidateId: string) => `personal.apollo-draft-edit.${hash(candidateId)}`;

export interface PersonalDraftEdit {
  subject: string;
  body: string;
  resumeId?: string;
  continueWithoutAttachment?: boolean;
}

export function savePersonalDraftEdit(repository: SqliteSimulationRepository, input: {candidateId: string; snapshotId: string; edit: PersonalDraftEdit}) {
  return repository.transaction(() => {
    const review = personalLocalDraftReviews(repository).find(({review}) => review.candidateId === input.candidateId)?.review;
    if (!review || review.snapshotId !== input.snapshotId || repository.native.prepare(
      "SELECT 1 FROM gmail_draft_operations WHERE json_extract(approved_snapshot_json,'$.candidateId')=? AND state<>'failed'",
    ).get(input.candidateId)) throw new Error("personal-apollo-draft-stale");
    if (input.edit.subject.length > 140 || input.edit.body.length > 15000 ||
        (input.edit.resumeId && !repository.findResume(input.edit.resumeId)?.active)) throw new Error("personal-apollo-draft-input-invalid");
    repository.setSetting(draftEditKey(input.candidateId), JSON.stringify(input.edit), new Date());
  });
}

function getResult(repository: SqliteSimulationRepository, searchId: string, personId: string) {
  const search = readPersonalSearch(repository, searchId);
  const match = search?.matches.find(result => result.record.providerRecordId === personId);
  if (!search || !match) throw new Error("personal-apollo-person-not-in-search");
  return {search, match, bucket: match.bucket ?? search.bucket};
}

function savedPersonalRecipient(repository: SqliteSimulationRepository, personId: string) {
  return readPersonalApolloDetails(repository, personId) ?? repository.findImportedCandidate("apollo", personId)?.source;
}

export function createPersonalLocalDraft(repository: SqliteSimulationRepository, input: {searchId: string; personId: string; requireVerified?: boolean}) {
  return repository.transaction(() => {
    const {search, match, bucket} = getResult(repository, input.searchId, input.personId);
    if (search.criteria && assessPersonalLiveResult(search.criteria, match.record, true) !== bucket)
      throw new Error("personal-apollo-filters-invalid");
    const candidateId = personalCandidateId(input.personId);
    if (input.requireVerified && (!personalVerifiedRecipient(savedPersonalRecipient(repository, input.personId)) || personalResultIsDismissed(repository, input.personId)))
      throw new Error("personal-apollo-draft-recipient-unverified");
    const contacts = priorContacts(repository, { includeImported: false });
    if (contacts.ids.has(candidateId) || employerInOutreach(contacts, match.record.currentOrganization) || employerDisallowed(contacts, match.record.currentOrganization))
      throw new Error("personal-apollo-contact-blocked");
    const key = DRAFT + hash(candidateId);
    if (!repository.getSetting(key)) {
      const draft: PersonalDraftSource = {record: match.record, bucket, searchId: search.id, createdAt: new Date().toISOString()};
      repository.setSetting(key, JSON.stringify(draft), new Date(draft.createdAt));
    }
    return candidateId;
  });
}

export function readPersonalLocalDrafts(repository: SqliteSimulationRepository): PersonalDraftSource[] {
  return (repository.native.prepare("SELECT value FROM campaign_settings WHERE key LIKE ? ORDER BY updated_at_utc, key")
    .pluck().all(`${DRAFT}%`) as string[]).map(value => JSON.parse(value) as PersonalDraftSource);
}

export function personalLocalDraftReviews(repository: SqliteSimulationRepository) {
  const drafts = readPersonalLocalDrafts(repository);
  if (!drafts.length) return [];
  const contacts = priorContacts(repository, { includeImported: false });
  return drafts.map(({record, bucket, createdAt, searchId}) => {
    const recipient = savedPersonalRecipient(repository, record.providerRecordId) ?? record;
    const candidateId = personalCandidateId(record.providerRecordId);
    const company = record.currentOrganization.name;
    const title = record.currentTitle;
    const subject = bucket === "recruiters" ? "A question about recruiting" : "A question about your work";
    const firstName = /[\*•…]/u.test(record.person.firstName) ? "" : record.person.firstName;
    const body = `Hi${firstName ? ` ${firstName}` : ""},\n\nI came across your profile while learning more about ${bucket === "recruiters" ? "recruiting" : "different career paths"}. I’d value hearing about your experience as ${/^[aeiou]/i.test(title) ? "an" : "a"} ${title} at ${company}. Would you be open to a short conversation sometime?\n\nThanks,\nDylan`;
    const catalogVersion = "personal-search-introduction-v1";
    const track = bucket === "recruiters" ? "recruiter" : "professional";
    const approvedEmail = personalVerifiedRecipient(recipient)?.email ?? "";
    const blockedReason = employerDisallowed(contacts, recipient.currentOrganization) ? "company-trust-disallowed" :
      contacts.ids.has(candidateId) || contacts.emails.has(approvedEmail.toLowerCase())
      ? "previous-contact" : employerInOutreach(contacts, recipient.currentOrganization, candidateId) ? "company-cooldown"
      : !approvedEmail ? "personal-professional-recipient-required" : null;
    const review: CommandCenterDraftReview = {
      candidateId, recipient: personalSearchName(recipient), recipientEmail: approvedEmail, company,
      companyId: `personal-employer:${hash(employerName(company))}`, title, outreachTrack: track,
      primaryFunction: title, secondaryFunctions: [], persona: track, experience: 0, industry: record.industrySignals[0] ?? "unknown",
      location: record.location, score: 0, lane: title, templateVariant: catalogVersion, qualification: "qualified",
      whySelected: "Selected from an Apollo search", subject, body, wordCount: body.split(/\s+/).length,
      factIds: ["apollo.person.title", "apollo.person.organization.name"], catalogVersion,
      snapshotId: commandCenterSnapshotId({candidateId, subject, body, catalogVersion}), operation: null,
      blockedReason, personalLookup: searchId && !approvedEmail && recipient === record ? {searchId, personId: record.providerRecordId, bucket} : undefined,
      personalDraft: true, personalSavedEdit: read<PersonalDraftEdit>(repository, draftEditKey(candidateId)),
      recipientBucket: {bucket, classifierVersion: RECIPIENT_BUCKET_VERSION, confidence: "low",
        reviewState: "accepted", explanationCodes: ["title-supported-personal-networking"], evidence: [], evidenceReferences: [], earlyCareer: false},
      bucketLabel: BUCKET_LABELS[bucket], resumeSelection: initialResumeSelection(track, repository),
    };
    return {review, date: createdAt.slice(0, 10)};
  });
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

function priorContacts(repository: SqliteSimulationRepository, {includeImported = true} = {}) {
  const path = process.env.NETWORKPILOT_PERSONAL_HISTORY_DATABASE;
  const mock = process.env.NETWORKPILOT_PERSONAL_MOCK === "true";
  if (!mock && (!path || path === resolveDatastoreTopology().canonical.path || !lstatSync(path).isFile()))
    throw new Error("personal-apollo-history-unavailable");
  const history = mock ? null : new SqliteSimulationRepository(path!, { readonly: true, fileMustExist: true });
  try {
    const repositories = history ? [history, repository] : [repository];
    const candidates = repositories.flatMap(store => store.listImportedCandidates());
    const confirmed = repositories.map(readConfirmedContactIndex);
    const companies = repositories.flatMap(companiesWithExistingOutreach);
    const disallowed = repositories.flatMap(store => store.native.prepare(
      "SELECT provider_employer_id, reviewed_domain FROM company_trust_current WHERE trust_state='disallowed-recruiting-service' AND (provider_namespace='apollo' OR provider_namespace IS NULL)",
    ).all() as {provider_employer_id: string | null; reviewed_domain: string | null}[]);
    const localOperations = repository.native.prepare("SELECT approved_snapshot_json FROM gmail_draft_operations WHERE send_state IN ('not-sent','sending','sent','send-status-uncertain')").pluck().all() as string[];
    for (const value of localOperations) {
      const snapshot = JSON.parse(value) as {candidateId?: string; companyDisplayName?: string};
      if (snapshot.candidateId && snapshot.companyDisplayName)
        companies.push({candidateId: snapshot.candidateId, employer: {name: snapshot.companyDisplayName}});
    }
    const inhibited = repositories.flatMap(store => store.native.prepare(
      "SELECT candidate_id FROM candidate_suppression_entries UNION SELECT candidate_id FROM manual_outreach_records",
    ).pluck().all() as string[]);
    return {
      ids: new Set([...inhibited, ...confirmed.flatMap(index => [...index.candidateIds]), ...candidates.filter(c => c.source.consent.optedOut || c.source.consent.suppressed || includeImported && c.source.sourceProviderId === "apollo").map(c => c.id)]),
      companies,
      disallowed,
      emails: new Set([...confirmed.flatMap(index => [...index.professionalEmails]), ...candidates.filter(c => includeImported || c.source.consent.suppressed || c.source.consent.optedOut).map(c => c.source.email.address.trim().toLowerCase()).filter(Boolean)]),
    };
  } finally { history?.close(); }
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
    { ...config, enabled: true, apiKey: process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? "mock" : process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY, maxRetries: 0, maxEnrichmentsPerBatch: 1, maxEnrichmentsPerDay: 1, hardStop: true },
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
  id: string; bucket?: PersonalSearchBucket; goalId?: string; industries?: PersonalIndustry[]; previous?: string; earlyCareerOnly?: boolean; criteria?: PersonalLiveSearchCriteria; scopedGroup?: RecipientBucket;
}, transport: ApolloHttpTransport = personalApolloTransport()) {
  if (!PART.test(input.id)) throw new Error("personal-apollo-request-invalid");
  const previous = readPersonalSearch(repository, input.previous);
  if (input.previous && (!previous || !previous.next)) throw new Error("personal-apollo-page-unavailable");
  const criteria = previous ? previous.criteria : input.criteria;
  const scopedGroup = previous?.scopedGroup ?? input.scopedGroup;
  if (scopedGroup && !criteria?.groups.includes(scopedGroup)) throw new Error("personal-apollo-group-required");
  const goal = previous?.goal ?? listPersonalGoals(repository).find(goal => goal.id === input.goalId);
  const bucket = previous?.bucket ?? input.bucket ?? "peers";
  if (!criteria && !goal) throw new Error("personal-apollo-goal-required");
  // Search never establishes early-career status. Keep this scope explicit
  // instead of silently returning people outside the selected view.
  if (input.earlyCareerOnly) throw new Error("personal-apollo-early-career-unverified");
  const industries = previous?.industries ?? input.industries ?? [];
  const page = (previous?.page ?? 0) + 1;
  const row = repository.transaction(() => {
    if (usage(repository, input.id)) return undefined;
    return start(repository, input.id, "search", SEARCH, previous?.root ?? input.id);
  });
  if (!row) return readPersonalSearch(repository, input.id);
  try {
    const contacts = priorContacts(repository);
    const companies = criteria ? criteria.companies ?? (criteria.company ? [criteria.company] : []) : goal!.companyDomain ? [goal!.companyDomain] : [];
    const domains = companies.map(exactCompanyDomain).filter(domain => domain !== undefined);
    const target = criteria && scopedGroup ? personalTargetQuery(criteria, scopedGroup) : undefined;
    const result = await client(repository, row, transport).search({
      batchId: input.id, specificTitles: target?.titles ?? criteria?.titles ?? personalGoalTitles(goal!, bucket),
      ...(domains.length && domains.length === companies.length ? { companyDomains: domains } : {}),
      ...(target?.seniorities.length ? {personalScopedSeniorities: target.seniorities} : {}),
      ...(criteria?.industries.length ? { organizationIndustries: criteria.industries.map(value => value.toLowerCase()) } : {}),
      allowSearchFirstNameOnly: true,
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
      if (employerDisallowed(contacts, record.currentOrganization)) {
        count("Employer excluded"); continue;
      }
      const group = criteria ? assessPersonalLiveResult(criteria, record, true) : bucket;
      if (!group || (scopedGroup && group !== scopedGroup)) { count("Outside selected title, group, or company"); continue; }
      const evidence = !criteria ? assessPersonalGoal(goal!, bucket, record, industries, true) : { rank: 100 };
      if ("rejected" in evidence) { count(evidence.rejected.replaceAll("-", " ")); continue; }
      ids.add(id);
      matches.push({ record, ...evidence, bucket: group });
    }
    matches.sort((a, b) => b.rank - a.rank || a.record.providerRecordId.localeCompare(b.record.providerRecordId));
    const found: SavedSearch = {
      id: input.id, root: previous?.root ?? input.id, previous: previous?.id, bucket,
      goal, criteria, scopedGroup, industries, page, matches, exclusions,
      next: page < MAX_PAGE && (result.totalAvailable === null
        ? result.records.length + (result.recordRejections?.length ?? 0) >= PAGE_SIZE
        : page * PAGE_SIZE < result.totalAvailable),
    };
    repository.transaction(() => {
      repository.setSetting(searchKey(found.id), JSON.stringify(found), new Date());
      if (process.env.NETWORKPILOT_PERSONAL_MOCK === "true") {
        const fixture = matches.find(match => match.record.providerRecordId === "personal-mock-product")?.record;
        if (fixture) repository.setSetting(personDetailsKey(fixture.providerRecordId), JSON.stringify({
          ...fixture, email: {address: "riley@research.example", verificationStatus: "verified"},
        }), new Date());
      }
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

export const refreshPersonalApolloBalance = (repository: SqliteSimulationRepository, transport: ApolloHttpTransport = personalApolloTransport()) =>
  loadBalance(repository, transport);

export async function verifyPersonalSearchRecipients(repository: SqliteSimulationRepository, input: {requestId: string; searches: string[]; group: string; max: number},
  transport: ApolloHttpTransport = personalApolloTransport()) {
  if (!PART.test(input.requestId) || process.env.NETWORKPILOT_PERSONAL_MOCK === "true") throw new Error("personal-apollo-request-invalid");
  if (personalLookupAvailability(personalLiveUsage(repository)) !== "ready") throw new Error("personal-apollo-lookup-preflight-required");
  const lock = "personal.apollo-search-enrichment-lock";
  const command = `personal.apollo-search-enrichment.${input.requestId}`;
  const started = repository.transaction(() => {
    if (repository.getSetting(command) || repository.getSetting(lock)) throw new Error("personal-apollo-enrichment-in-progress-or-uncertain");
    const targets = personalSearchLookupTargets(repository, input.searches, input.group, input.max);
    repository.setSetting(lock, input.requestId, new Date());
    repository.setSetting(command, "started", new Date());
    return targets;
  });
  let verified = 0, attempted = 0;
  try {
    for (const target of started) {
      await revealPersonalWorkEmail(repository, target, transport);
      attempted++;
      if (personalVerifiedRecipient(readPersonalApolloDetails(repository, target.personId))) verified++;
    }
    return {attempted, verified};
  } finally {
    repository.transaction(() => {
      repository.setSetting(command, JSON.stringify({attempted,verified}), new Date());
      if (repository.getSetting(lock) === input.requestId) repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(lock);
    });
  }
}

export async function revealPersonalWorkEmail(repository: SqliteSimulationRepository, input: { searchId: string; personId: string },
  transport: ApolloHttpTransport = personalApolloTransport()) {
  const search = readPersonalSearch(repository, input.searchId);
  const person = search?.matches.find(match => match.record.providerRecordId === input.personId);
  if (!search || !person) throw new Error("personal-apollo-person-not-in-search");
  if (repository.findImportedCandidate("apollo", input.personId)) return canonicalId(input.personId);
  if (readPersonalApolloDetails(repository, input.personId)) return canonicalId(input.personId);
  const bucket = person.bucket ?? search.bucket;
  if (search.criteria ? assessPersonalLiveResult(search.criteria, person.record, true) !== bucket :
      !search.goal || "rejected" in assessPersonalGoal(search.goal, search.bucket, person.record, search.industries, true))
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
    if (contacts.ids.has(canonicalId(input.personId)) || employerInOutreach(contacts, person.record.currentOrganization) || employerDisallowed(contacts, person.record.currentOrganization))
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
      allowFirstNameOnly: true,
    });
    if (!record || !sameEmployer(person.record.currentOrganization, record.currentOrganization) ||
        record.providerMetadata?.matchConfidence === "low" ||
        (search.criteria ? assessPersonalLiveResult(search.criteria, record, true) !== bucket :
          !search.goal || "rejected" in assessPersonalGoal(search.goal, search.bucket, record, search.industries)))
      throw new Error("personal-apollo-employment-changed");
    const canEmail = !personalWorkEmailFailure(record);
    if (record.consent.suppressed || record.consent.optedOut) throw new Error("personal-apollo-contact-blocked");
    const refreshedContacts = priorContacts(repository);
    if (refreshedContacts.ids.has(canonicalId(input.personId)) ||
        employerInOutreach(refreshedContacts, record.currentOrganization) || employerDisallowed(refreshedContacts, record.currentOrganization) ||
        refreshedContacts.emails.has(record.email.address.trim().toLowerCase()))
      throw new Error("personal-apollo-contact-blocked");
    repository.transaction(() => {
      const lastName = personalSearchName(record) === record.person.firstName ? "" : record.person.lastName;
      repository.setSetting(personDetailsKey(input.personId), JSON.stringify({ ...record,
        person: { ...record.person, lastName }, email: canEmail ? record.email : { address: "", verificationStatus: "unknown" },
      }), new Date());
      if (!search.criteria && canEmail) completeScopedCandidateRecords({
        repository, operationId: `personal-apollo:${id}`, scope: { bucket },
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
