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
import { assessPersonalLiveResult, MAX_PERSONAL_TARGET, PERSONAL_SEARCH_PAGES_PER_GROUP, personalLookupAllowance, personalProviderCompanyDomain, personalSearchName, personalTargetQuery, personalTargetRank, type PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import { personalIndustryFilters, personalIndustryMatches, type PersonalIndustryFilter } from "@/domain/candidates/personal-industries";
import { personalReferenceCompanyWebsite } from "@/domain/candidates/reference-catalog";
import type { RecipientBucket } from "@/domain/recipient-buckets";
import { BUCKET_LABELS, RECIPIENT_BUCKET_VERSION } from "@/domain/recipient-buckets";
import { commandCenterSnapshotId, type CommandCenterDraftReview } from "@/application/command-center-drafts";
import { initialResumeSelection, type ResumeSelection } from "@/application/resumes/recruiter-default";
import { SqliteSimulationRepository } from "./database";
import { resolveDatastoreTopology } from "./datastore-topology";
import { openPrivateWorkspace, privateWorkspaceEnabled, runtimeWorkspace } from "../personal/owner-store";
import { readProfile } from "../personal/profile-storage";
import { personalRehearsalPeople, rehearsalFormerEmployer, rehearsalRateLimitTitle } from "./personal-rehearsal-fixtures";
import {
  isPersonalDraftChoiceAvailable, defaultPersonalDraftChoice, draftTargetRole, renderPersonalDraftCopy,
  type PersonalDraftChoice, type PersonalDraftCopy, type PersonalDraftEdit,
} from "@/application/personal-profile/draft-copy";
import { listPersonalGoals } from "./personal-discovery-goals";
import { completeScopedCandidateRecords } from "./scoped-candidate-completion";
import { readConfirmedContactIndex } from "./draft-queue";

const SEARCH = "/api/v1/mixed_people/api_search";
const MATCH = "/api/v1/people/match";
const CREDIT = "/api/v1/usage_stats/credit_usage_stats";
const PAGE_SIZE = 25;
const APOLLO_PAGE_LIMIT = 500;
const PREFIX = "personal.apollo-usage.";
const BALANCE = "personal.apollo-balance";
const RETRY = "personal.apollo-retry";
const ENRICHMENT_RECONCILIATION = "personal.apollo-enrichment-reconciliation";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function personalLiveEnabled(): boolean {
  if (privateWorkspaceEnabled()) {
    openPrivateWorkspace(runtimeWorkspace().name, "read").close();
    return true;
  }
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
  recipientOutcome?: string;
  balanceCycle?: string;
  accountLeadCreditDelta?: number;
  matches?: number;
  searchId?: string;
};
type BalanceView = ApolloCreditUsage & { source: "Apollo" };
type IncludedBalance = BalanceView & {leadCreditsLimit: number; leadCreditsConsumed: number; leadCreditsRemaining: number};
const usage = (repository: SqliteSimulationRepository, id: string) =>
  read<UsageRow>(repository, PREFIX + id);
const read = <T>(repository: SqliteSimulationRepository, key: string): T | undefined => {
  const value = repository.getSetting(key);
  return value ? JSON.parse(value) as T : undefined;
};
const save = (repository: SqliteSimulationRepository, row: UsageRow) =>
  repository.setSetting(PREFIX + row.id, JSON.stringify(row), new Date());

function readUsage(repository: SqliteSimulationRepository) {
  return (repository.native.prepare(
    "SELECT value FROM campaign_settings WHERE key LIKE 'personal.apollo-usage.%' ORDER BY updated_at_utc DESC, key",
  ).pluck().all() as string[]).map(value => JSON.parse(value) as UsageRow);
}

export function personalLiveUsage(repository: SqliteSimulationRepository) {
  const rows = process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? [] : readUsage(repository);
  const snapshot = read<BalanceView>(repository, BALANCE);
  const balance = snapshot?.cycleEnd && Date.parse(snapshot.cycleEnd) > Date.now() ? snapshot : undefined;
  return {
    rows: rows.slice(0, 30),
    searches: rows.filter(row => row.operation === "search").length,
    requests: rows.reduce((total, row) => total + row.requests, 0),
    enrichments: rows.filter(row => row.operation === "enrichment" && row.requests > 0).length,
    confirmed: rows.filter(row => row.operation === "enrichment").reduce((total, row) => total + (row.credits ?? 0), 0),
    unknown: rows.filter(row => row.operation === "enrichment" && row.requests > 0 && row.credits === null).length,
    requiresReconciliation: Boolean(repository.getSetting(ENRICHMENT_RECONCILIATION)) || rows.some(needsEnrichmentReconciliation),
    balance,
    hasKey: personalLiveApolloConfigured(),
    searchConnection: rows.find(row => row.operation === "search" && row.requests > 0),
    balanceConnection: rows.find(row => row.operation === "credit-balance" && row.requests > 0),
  };
}

export function personalLookupAvailability(usage: ReturnType<typeof personalLiveUsage>) {
  if (process.env.NETWORKPILOT_PERSONAL_MOCK === "true") return "fictional" as const;
  if (!usage.hasKey) return "configuration" as const;
  if (usage.requiresReconciliation) return "reconcile" as const;
  return "ready" as const;
}

function needsEnrichmentReconciliation(row: UsageRow) {
  return row.operation === "enrichment" && row.requests > 0 &&
    ((row.credits ?? 0) > 1 || row.status === "uncertain" || row.status === "pending");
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
    const request = body as {id?: string; person_titles?: string[]; organization_industries?: string[]; organization_naics_codes?: string[]; q_organization_domains_list?: string[]};
    const organization = {name:"Fictional Research Lab", primary_domain:"research.example", industry:"Software", naics_codes:["541511"]};
    const rows = [
      ...fixtureSearchRows.map(person => ({ ...person, organization, email_status: "verified", email: `${person.first_name.toLowerCase()}@research.example` })),
      ...personalRehearsalPeople,
    ];
    const success = (payload: unknown) => ({status:200, headers:{}, body:JSON.stringify(payload)});
    if (path === CREDIT) return success({
      current_credit_cycle:{start_date:"2026-01-01T00:00:00Z",end_date:"2099-01-01T00:00:00Z"},
      credit_usage_stats:{lead_credit:{limit:1000,consumed:0,left_over:1000}},
    });
    if (path === MATCH) {
      const row = rows.find(person => person.id === request.id);
      if (!row) throw new Error("personal-apollo-fixture-person-missing");
      const organization = row.id === rehearsalFormerEmployer.id ? rehearsalFormerEmployer.current : row.organization;
      return success({ person: { ...row, organization, last_name: "Example" }, credits_consumed: 0 });
    }
    if (request.person_titles?.includes(rehearsalRateLimitTitle))
      return { status: 429, headers: { "retry-after": "1" }, body: "{}" };
    const filters = [
      {kind:"apollo" as const, values:request.organization_industries ?? []},
      {kind:"naics" as const, values:request.organization_naics_codes ?? []},
    ];
    const people = rows.filter(row =>
      request.person_titles?.some(title => title.toLowerCase() === row.title.toLowerCase()) &&
      (!request.q_organization_domains_list?.length || request.q_organization_domains_list.includes(row.organization.primary_domain)) &&
      filters.every(filter => !filter.values.length || personalIndustryMatches(filter,
        filter.kind === "naics" ? row.organization.naics_codes : [row.organization.industry])))
      .map(({ email, email_status, ...row }) => ({ ...row, has_email: Boolean(email && email_status === "verified") }));
    const repeated = people.find(row => row.id === "personal-mock-qa-software");
    return success({people: repeated ? [...people, repeated] : people, total_entries:people.length});

  }};
}

type CandidateMatch = { record: CandidateSourceRecord; rank: number; reason?: string; bucket?: RecipientBucket; industryFilter?: PersonalIndustryFilter };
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
  nextScopes?: string[];
  preferVerifiedEmail?: boolean;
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
    ORDER BY updated_at_utc DESC, key LIMIT 50`).pluck().all() as string[];
  const available = new Set<RecipientBucket>();
  return values.map(value => JSON.parse(value) as SavedSearch).filter(search => {
    const represented = search.scopedGroup ? [search.scopedGroup] : search.matches.map(match => match.bucket ?? search.bucket);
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

function personalSearchLookupTargets(repository: SqliteSimulationRepository, searches: string[], group: string) {
  const seen = new Set<string>();
  const contacts = priorContacts(repository);
  const groups = new Map<RecipientBucket, {searchId:string; personId:string; rank:number}[]>();
  for (const searchId of searches) {
    const search = readPersonalSearch(repository, searchId);
    if (!search) continue;
    for (const {record, rank, bucket = search.bucket} of search.matches) {
      const personId = record.providerRecordId;
      if ((group !== "all" && bucket !== group) || seen.has(personId) || personalResultIsDismissed(repository, personId) ||
          contacts.ids.has(canonicalId(personId)) || employerInOutreach(contacts, record.currentOrganization) || employerDisallowed(contacts, record.currentOrganization) ||
          savedPersonalRecipient(repository, personId) || repository.getSetting(`personal.apollo-person-attempt.${hash(personId)}`)) continue;
      seen.add(personId);
      const candidates = groups.get(bucket) ?? [];
      candidates.push({searchId,personId,rank});
      groups.set(bucket,candidates);
    }
  }
  const queues = [...groups.values()].map(candidates => candidates.sort((a,b) => b.rank-a.rank));
  const targets = [];
  while (queues.some(queue => queue.length)) {
    for (const queue of queues.filter(queue => queue.length).sort((a,b) => b[0]!.rank-a[0]!.rank))
      targets.push(queue.shift()!);
  }
  return targets;
}

type FindRecipientExclusion = "noVerifiedContact" | "scopeChanged";
type PersonalFindResult = {
  searches: string[];
  errors: Partial<Record<RecipientBucket,string>>;
  status?: string;
  target?: number;
  selected?: PersonalFindContact[];
  criteria?: PersonalLiveSearchCriteria;
  excluded?: Partial<Record<FindRecipientExclusion, number>>;
};
type PersonalFindContact = {searchId:string;personId:string;bucket:RecipientBucket;rank:number};
const findKey = (requestId:string) => `personal.apollo-find.${requestId}`;
const LATEST_FIND = "personal.apollo-latest-find";
export function latestPersonalFindId(repository: SqliteSimulationRepository) {
  return repository.getSetting(LATEST_FIND);
}
export function readPersonalFindResult(repository: SqliteSimulationRepository, id?: string) {
  return id && PART.test(id) ? read<{result?:PersonalFindResult}>(repository,findKey(id))?.result : undefined;
}

function fairFindOrder<T extends {bucket:RecipientBucket;rank:number}>(items:T[], alreadySelected:ReadonlyMap<RecipientBucket,number> = new Map()) {
  const groups = new Map<RecipientBucket, T[]>();
  for (const item of items) {
    const queue = groups.get(item.bucket) ?? [];
    queue.push(item);
    groups.set(item.bucket,queue);
  }
  const ordered = [...groups].flatMap(([bucket,queue]) => queue.sort((a,b)=>b.rank-a.rank)
    .map((item,index)=>({item,turn:index+(alreadySelected.get(bucket) ?? 0)})));
  return ordered.sort((a,b)=>a.turn-b.turn || b.item.rank-a.item.rank).map(({item})=>item);
}

export async function findPersonalPeople(repository: SqliteSimulationRepository, input: {
  requestId: string; criteria: PersonalLiveSearchCriteria; target: number;
}, transport: ApolloHttpTransport = personalApolloTransport()): Promise<PersonalFindResult> {
  if (!PART.test(input.requestId)) throw new Error("personal-apollo-request-invalid");
  if (!Number.isSafeInteger(input.target) || input.target < 1 || input.target > MAX_PERSONAL_TARGET)
    throw new Error("personal-apollo-target-invalid");
  const key = findKey(input.requestId);
  const signature = hash(JSON.stringify({criteria:input.criteria,target:input.target}));
  const lock = "personal.apollo-find-lock";
  const existing = repository.transaction(() => {
    const prior = read<{signature:string; result?:PersonalFindResult}>(repository,key);
    if (prior) {
      if (prior.signature !== signature) throw new Error("personal-apollo-search-request-conflict");
      return prior;
    }
    if (repository.getSetting(lock)) throw new Error("personal-apollo-search-in-progress");
    repository.setSetting(key, JSON.stringify({signature}), new Date());
    repository.setSetting(lock,input.requestId,new Date());
  });
  if (existing) return existing.result ?? {searches:[],errors:{},status:"personal-apollo-search-in-progress"};

  const {criteria,target} = input;
  const selected: PersonalFindContact[] = [];
  const result: PersonalFindResult = {searches:[],errors:{},target,selected,criteria};
  const ids = new Set<string>(), emails = new Set<string>();
  const byGroup = new Map<RecipientBucket,number>();
  const attemptsByGroup = new Map<RecipientBucket,number>();
  const remaining = new Map(criteria.groups.map(group=>[group,undefined as SavedSearch | undefined]));
  let projection: ReturnType<typeof personalDraftableSearchRecipient>;
  let attempted = 0;
  let deferredCached: Array<PersonalFindContact & {email:string}> = [];
  const allowance = personalLookupAllowance(target);
  function add(contact:PersonalFindContact, email:string) {
    if (selected.length >= target || ids.has(contact.personId) || emails.has(email.toLowerCase())) return;
    selected.push(contact);
    ids.add(contact.personId);
    emails.add(email.toLowerCase());
    byGroup.set(contact.bucket,(byGroup.get(contact.bucket) ?? 0)+1);
  }
  const project = (search:SavedSearch,match:CandidateMatch) => {
    const contact = projection(search,match);
    const bucket = contact && !contact.dismissed ? assessPersonalLiveResult(criteria,contact.source,false) : undefined;
    if (!bucket || bucket !== (match.bucket ?? search.bucket) || !contact) return [];
    return [{searchId:search.id,personId:match.record.providerRecordId,bucket,rank:personalTargetRank(criteria,bucket,contact.source),email:contact.email}];
  };
  try {
    projection = personalDraftableSearchRecipient(repository);
    const cached: Array<PersonalFindContact & {email:string}> = [];
    const cachedIds = new Set<string>();
    const hasSavedContacts = repository.native.prepare(
      "SELECT 1 FROM campaign_settings WHERE key LIKE 'personal.apollo-details.%' LIMIT 1",
    ).get() || repository.listImportedCandidates().some(candidate=>candidate.source.sourceProviderId === "apollo");
    if (hasSavedContacts) {
      const history = repository.native.prepare(`
        SELECT value FROM campaign_settings WHERE key LIKE 'personal.apollo-search.%'
        ORDER BY updated_at_utc DESC, key
      `).pluck().iterate() as IterableIterator<string>;
      for (const value of history) {
        const search = JSON.parse(value) as SavedSearch;
        for (const match of search.matches) {
          if (cachedIds.has(match.record.providerRecordId)) continue;
          for (const contact of project(search,match)) {
            cachedIds.add(contact.personId);
            cached.push(contact);
          }
        }
      }
    }
    const cachedEmails = new Set<string>();
    const distinctCache = fairFindOrder(cached).filter(({email}) => {
      const identity = email.toLowerCase();
      if (cachedEmails.has(identity)) return false;
      cachedEmails.add(identity);
      return true;
    });
    const cachedGroups = new Set(distinctCache.map(contact => contact.bucket));
    const uncovered = criteria.groups.filter(group => !cachedGroups.has(group));
    // A full cache may cover only one group. Leave one slot for each group
    // without cached matches, then fall back to verified cache if sourcing stops.
    const firstPass = distinctCache.length >= target && uncovered.length
      ? target - Math.min(target, uncovered.length) : target;
    const seedCache = distinctCache.slice(0, firstPass);
    deferredCached = distinctCache.slice(firstPass);
    if (distinctCache.length >= target && uncovered.length) {
      for (const group of cachedGroups) remaining.delete(group);
    }
    for (const {email, ...pointer} of seedCache) add(pointer, email);
    for (let round=1; round<=PERSONAL_SEARCH_PAGES_PER_GROUP && selected.length<target && attempted<allowance && remaining.size; round++) {
      const pages:SavedSearch[] = [];
      for (const [group, previous] of remaining) {
        try {
          const search = await searchPersonalApollo(repository,{
            id:hash(`${input.requestId}:${group}:${round}`),criteria,scopedGroup:group,previous:previous?.id,preferVerifiedEmail:true,
          },transport);
          if (!search) throw new Error("personal-apollo-search-in-progress");
          pages.push(search);
          result.searches.push(search.id);
          if (search.next) remaining.set(group,search); else remaining.delete(group);
        } catch (error) {
          const code = personalApolloErrorCode(error);
          result.errors[group] = code;
          remaining.delete(group);
          if (code !== "personal-apollo-industry-unsupported") {
            for (const pending of remaining.keys()) if (!pages.some(page=>page.scopedGroup === pending))
              result.errors[pending] ??= "personal-apollo-group-not-run";
            throw error;
          }
        }
      }
      const candidates = pages.flatMap(search=>search.matches.map(match=>({
        search,match,searchId:search.id,personId:match.record.providerRecordId,bucket:match.bucket ?? search.bucket,rank:match.rank,
      })));
      const queued = new Set<string>();
      const pickable = candidates.filter(({personId}) => {
        if (ids.has(personId) || queued.has(personId) || personalResultIsDismissed(repository,personId)) return false;
        queued.add(personId);
        return true;
      });
      const lookupCandidates = [];
      let balance: IncludedBalance | undefined;
      for (const {search,match,...pointer} of fairFindOrder(pickable,byGroup)) {
        const cached = projection(search,match);
        if (cached && !cached.dismissed) { add(pointer,cached.email); continue; }
        if (savedPersonalRecipient(repository,pointer.personId) ||
            repository.getSetting(`personal.apollo-person-attempt.${hash(pointer.personId)}`)) continue;
        lookupCandidates.push({search,match,...pointer});
      }
      while (lookupCandidates.length && selected.length < target && attempted < allowance) {
        // A failed lookup doesn't give that group first pick again. Balance
        // outcomes first, then attempts, then the best remaining title match.
        lookupCandidates.sort((a,b)=>(byGroup.get(a.bucket) ?? 0)-(byGroup.get(b.bucket) ?? 0) ||
          (attemptsByGroup.get(a.bucket) ?? 0)-(attemptsByGroup.get(b.bucket) ?? 0) || b.rank-a.rank);
        const {search,match,...pointer} = lookupCandidates.shift()!;
        if (personalLiveUsage(repository).requiresReconciliation) throw new Error("personal-apollo-lookup-preflight-required");
        const outcome = await enrichPersonalSearchResult(repository,pointer,transport,balance,true);
        if (!outcome.attempted) continue;
        attempted++;
        attemptsByGroup.set(pointer.bucket,(attemptsByGroup.get(pointer.bucket) ?? 0)+1);
        balance = outcome.balance;
        if (outcome.exclusion) {
          const excluded = result.excluded ??= {};
          excluded[outcome.exclusion] = (excluded[outcome.exclusion] ?? 0) + 1;
        }
        const contact = projection(search,match);
        if (contact && !contact.dismissed) add(pointer,contact.email);
      }
    }
    if (selected.length < target && attempted >= allowance) result.status = "personal-apollo-lookup-allowance-reached";
    else if (selected.length < target && remaining.size) result.status = "personal-apollo-page-allowance-reached";
    else if (!selected.length && !Object.keys(result.errors).length)
      result.status = result.searches.some(id=>readPersonalSearch(repository,id)?.matches.length) ? "personal-apollo-no-verified-results" : "personal-apollo-no-people-matched";
  } catch (error) {
    const code = personalApolloErrorCode(error);
    if (!Object.values(result.errors).includes(code)) result.status = code;
  } finally {
    for (const {email, ...pointer} of deferredCached) add(pointer, email);
    const searchShortfalls = ["personal-apollo-lookup-allowance-reached", "personal-apollo-page-allowance-reached",
      "personal-apollo-no-verified-results", "personal-apollo-no-people-matched"];
    if (selected.length === target && result.status && searchShortfalls.includes(result.status)) delete result.status;
    repository.transaction(()=>{
      repository.setSetting(key, JSON.stringify({signature,result}), new Date());
      repository.setSetting(LATEST_FIND,input.requestId,new Date());
      if (repository.getSetting(lock) === input.requestId) repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(lock);
    });
  }
  return result;
}

export interface PersonalDraftSource {
  record: CandidateSourceRecord;
  bucket: RecipientBucket;
  createdAt: string;
  searchId?: string;
  initialCopy?: PersonalDraftCopy;
  initialChoice?: PersonalDraftChoice;
  initialAttachment?: ResumeSelection;
  copyVersion?: string;
}
const draftEditKey = (candidateId: string) => `personal.apollo-draft-edit.${hash(candidateId)}`;

export function personalDraftEditRevision(edit?: PersonalDraftEdit) {
  return edit ? hash(JSON.stringify(edit)) : "";
}

function editablePersonalDraft(repository: SqliteSimulationRepository, input: {candidateId: string; snapshotId: string}) {
  const review = personalLocalDraftReviews(repository).find(({review}) => review.candidateId === input.candidateId)?.review;
  if (!review || review.snapshotId !== input.snapshotId || repository.native.prepare(
    "SELECT 1 FROM gmail_draft_operations WHERE json_extract(approved_snapshot_json,'$.candidateId')=? AND state<>'failed'",
  ).get(input.candidateId)) throw new Error("personal-apollo-draft-stale");
  return review;
}

export function inspectPersonalDraftForEdit(repository: SqliteSimulationRepository, input: {
  candidateId: string; snapshotId: string; revision: string;
}) {
  const review = editablePersonalDraft(repository, input);
  if (!review.recipientEmail || review.blockedReason || review.personalEditRevision !== input.revision)
    throw new Error("personal-apollo-draft-stale");
  return review;
}

export function savePersonalDraftEdit(repository: SqliteSimulationRepository, input: {
  candidateId: string; snapshotId: string; expectedRevision?: string; edit: PersonalDraftEdit;
}) {
  return repository.transaction(() => {
    const review = editablePersonalDraft(repository, input);
    if (input.expectedRevision !== undefined && input.expectedRevision !== review.personalEditRevision)
      throw new Error("personal-apollo-draft-stale");
    const choice = input.edit.choice;
    const bucket = review.recipientBucket?.bucket;
    if (choice && (!bucket || !isPersonalDraftChoiceAvailable(bucket, choice)))
      throw new Error("personal-draft-intent-unavailable");
    if (input.edit.subject.length > 140 || input.edit.body.length > 15000 ||
        (input.edit.resumeId && !repository.findResume(input.edit.resumeId)?.active)) throw new Error("personal-apollo-draft-input-invalid");
    repository.setSetting(draftEditKey(input.candidateId), JSON.stringify(input.edit), new Date());
    return personalDraftEditRevision(input.edit);
  });
}

function personalSenderProfile(repository: SqliteSimulationRepository) {
  return privateWorkspaceEnabled() ? readProfile(repository.native)?.fields : undefined;
}

function personalRecipientCopyContext(record: CandidateSourceRecord, bucket: RecipientBucket, recipient?: CandidateSourceRecord) {
  const verified = recipient && personalVerifiedRecipient(recipient) ? recipient : undefined;
  return {
    firstName: verified?.person.firstName ?? record.person.firstName,
    title: verified?.currentTitle ?? record.currentTitle,
    company: verified?.currentOrganization.name ?? record.currentOrganization.name,
    bucket,
  };
}

export function previewPersonalDraftCopy(repository: SqliteSimulationRepository, input: {
  candidateId: string; snapshotId: string; choice: PersonalDraftChoice;
}) {
  const review = editablePersonalDraft(repository, input);
  if (!review.recipientEmail) throw new Error("personal-professional-recipient-required");
  const draft = read<PersonalDraftSource>(repository, DRAFT + hash(input.candidateId));
  const recipient = draft && savedPersonalRecipient(repository, draft.record.providerRecordId);
  if (!draft || !recipient || !personalVerifiedRecipient(recipient))
    throw new Error("personal-professional-recipient-required");
  return renderPersonalDraftCopy({ recipient: personalRecipientCopyContext(draft.record, draft.bucket, recipient),
    profile: personalSenderProfile(repository), choice: input.choice });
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

export function personalDraftableSearchRecipient(repository: SqliteSimulationRepository) {
  const contacts = priorContacts(repository,{includeImported:false});
  return (search:SavedSearch, match:CandidateMatch) => {
    const personId = match.record.providerRecordId;
    const record = savedPersonalRecipient(repository, personId);
    const recipient = personalVerifiedRecipient(record);
    if (!record || !recipient || !sameEmployer(match.record.currentOrganization,record.currentOrganization) ||
        (search.criteria && assessPersonalLiveResult(search.criteria,record,true,match.industryFilter) !== (match.bucket ?? search.bucket)) ||
        contacts.ids.has(canonicalId(personId)) || contacts.emails.has(recipient.email.toLowerCase()) ||
        employerInOutreach(contacts,record.currentOrganization,canonicalId(personId)) || employerDisallowed(contacts,record.currentOrganization))
      return null;
    return {...recipient,title:record.currentTitle,company:record.currentOrganization.name,dismissed:personalResultIsDismissed(repository,personId),source:record};
  };
}

function personalRecruiterAttachment(repository: SqliteSimulationRepository): ResumeSelection {
  const selection = initialResumeSelection("recruiter", repository);
  if (selection.resumeId || repository.getRecruiterDefaultResumeId()) return selection;
  const active = repository.listResumes().filter(resume => resume.active);
  const general = active.filter(resume => resume.roleLane === "general");
  const fallback = general.length === 1 ? general[0] : active.length === 1 ? active[0] : undefined;
  return fallback ? { resumeId: fallback.id, decisionRequired: false, source: "explicit" } : selection;
}

export function createPersonalLocalDraft(repository: SqliteSimulationRepository, input: {searchId: string; personId: string; findRunId?: string; requireVerified?: boolean}) {
  return repository.transaction(() => {
    const {search, match, bucket} = getResult(repository, input.searchId, input.personId);
    if (!input.requireVerified && search.criteria && assessPersonalLiveResult(search.criteria, match.record, true, match.industryFilter) !== bucket)
      throw new Error("personal-apollo-filters-invalid");
    const run = input.findRunId ? readPersonalFindResult(repository, input.findRunId) : undefined;
    if (input.findRunId && !run?.selected?.some((contact) =>
      contact.searchId === search.id && contact.personId === input.personId && contact.bucket === bucket))
      throw new Error("personal-apollo-person-not-in-search");
    const candidateId = personalCandidateId(input.personId);
    const readyRecipient = input.requireVerified ? personalDraftableSearchRecipient(repository)(search,match) : null;
    if (input.requireVerified) {
      if (!readyRecipient || readyRecipient.dismissed) throw new Error("personal-apollo-draft-recipient-unverified");
    } else {
      const contacts = priorContacts(repository, { includeImported: false });
      if (contacts.ids.has(candidateId) || employerInOutreach(contacts, match.record.currentOrganization) || employerDisallowed(contacts, match.record.currentOrganization))
        throw new Error("personal-apollo-contact-blocked");
    }
    const key = DRAFT + hash(candidateId);
    if (!repository.getSetting(key)) {
      const verified = readyRecipient?.source;
      const record = verified ? { ...match.record, person: verified.person,
        currentTitle: verified.currentTitle, currentOrganization: verified.currentOrganization } : match.record;
      const profile = personalSenderProfile(repository);
      const defaultChoice = defaultPersonalDraftChoice(bucket, profile);
      const targetRole = draftTargetRole({
        searchRoles: run?.criteria?.titles ?? search.criteria?.titles,
        searchGoal: search.goal?.role,
        recipientTitle: record.currentTitle,
        profile,
      });
      const initialChoice = targetRole ? { ...defaultChoice, targetRole } : defaultChoice;
      const initialCopy = verified ? renderPersonalDraftCopy({
        recipient: personalRecipientCopyContext(record, bucket), profile, choice: initialChoice,
      }) : undefined;
      const draft: PersonalDraftSource = {
        record, bucket, searchId: search.id, createdAt: new Date().toISOString(),
        ...(initialCopy ? { initialChoice, initialCopy, copyVersion: "personal-outreach-intents-v3" } : {}),
        ...(bucket === "recruiters" ? { initialAttachment: personalRecruiterAttachment(repository) } : {}),
      };
      repository.setSetting(key, JSON.stringify(draft), new Date(draft.createdAt));
    }
    return candidateId;
  });
}

export function preparePersonalDrafts(repository: SqliteSimulationRepository, findRunId: string, personIds: readonly string[], scope: "all" | RecipientBucket) {
  return repository.transaction(() => {
    const selected = new Set(personIds);
    const results = readPersonalFindResult(repository, findRunId)?.selected ?? [];
    const existing = new Set(readPersonalLocalDrafts(repository).map(draft => draft.record.providerRecordId));
    const candidateIds: string[] = [];
    let created = 0;
    for (const result of results) {
      if (scope !== "all" && result.bucket !== scope) continue;
      if (!selected.delete(result.personId)) continue;
      try {
        const candidateId = createPersonalLocalDraft(repository, { ...result, findRunId, requireVerified: true });
        candidateIds.push(candidateId);
        if (!existing.has(result.personId)) created++;
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "personal-apollo-draft-recipient-unverified") throw error;
      }
    }
    return { candidateIds, created, unavailable: new Set(personIds).size - candidateIds.length };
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
  return drafts.map(({record, bucket, createdAt, searchId, initialCopy, initialChoice, initialAttachment, copyVersion}) => {
    const recipient = savedPersonalRecipient(repository, record.providerRecordId) ?? record;
    const candidateId = personalCandidateId(record.providerRecordId);
    const company = record.currentOrganization.name;
    const title = record.currentTitle;
    const subject = initialCopy?.subject ?? (bucket === "recruiters" ? "A question about recruiting" : "A question about your work");
    const firstName = /[\*•…]/u.test(record.person.firstName) ? "" : record.person.firstName;
    const body = initialCopy?.body ?? `Hi${firstName ? ` ${firstName}` : ""},\n\nI came across your profile while learning more about ${bucket === "recruiters" ? "recruiting" : "different career paths"}. I’d value hearing about your experience as ${/^[aeiou]/i.test(title) ? "an" : "a"} ${title} at ${company}. Would you be open to a short conversation sometime?\n\nThanks,\nDylan`;
    const catalogVersion = copyVersion ?? (initialCopy ? "personal-outreach-intents-v1" : "personal-search-introduction-v1");
    const track = bucket === "recruiters" ? "recruiter" : "professional";
    const approvedEmail = personalVerifiedRecipient(recipient)?.email ?? "";
    const blockedReason = employerDisallowed(contacts, recipient.currentOrganization) ? "company-trust-disallowed" :
      contacts.ids.has(candidateId) || contacts.emails.has(approvedEmail.toLowerCase())
      ? "previous-contact" : employerInOutreach(contacts, recipient.currentOrganization, candidateId) ? "company-cooldown"
      : !approvedEmail ? "personal-professional-recipient-required" : null;
    const edit = read<PersonalDraftEdit>(repository, draftEditKey(candidateId));
    const resumeSelection = initialAttachment?.resumeId && !repository.findResume(initialAttachment.resumeId)?.active
      ? { resumeId: null, decisionRequired: true, source: "unavailable" as const }
      : initialAttachment ?? initialResumeSelection(track, repository);
    const review: CommandCenterDraftReview = {
      candidateId, recipient: personalSearchName(recipient), recipientEmail: approvedEmail, company,
      companyId: `personal-employer:${hash(employerName(company))}`, title, outreachTrack: track,
      primaryFunction: title, secondaryFunctions: [], persona: track, experience: 0, industry: record.industrySignals[0] ?? "unknown",
      location: record.location, score: 0, lane: title, templateVariant: catalogVersion, qualification: "qualified",
      whySelected: "Selected from an Apollo search", subject, body, wordCount: body.split(/\s+/).length,
      factIds: ["apollo.person.title", "apollo.person.organization.name"], catalogVersion,
      snapshotId: commandCenterSnapshotId({candidateId, subject, body, catalogVersion}), operation: null,
      blockedReason, personalLookup: searchId && !approvedEmail && recipient === record ? {searchId, personId: record.providerRecordId, bucket} : undefined,
      personalDraft: true, personalSavedEdit: edit, personalEditRevision: personalDraftEditRevision(edit),
      personalDraftChoice: edit?.choice ?? initialChoice ?? defaultPersonalDraftChoice(bucket),
      recipientBucket: {bucket, classifierVersion: RECIPIENT_BUCKET_VERSION, confidence: "low",
        reviewState: "accepted", explanationCodes: ["title-supported-personal-networking"], evidence: [], evidenceReferences: [], earlyCareer: false},
      bucketLabel: BUCKET_LABELS[bucket], resumeSelection,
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
  const useLocalOnly = mock || (privateWorkspaceEnabled() && !personalLiveApolloConfigured());
  if (!useLocalOnly && (!path || path === resolveDatastoreTopology().canonical.path || !lstatSync(path).isFile()))
    throw new Error("personal-apollo-history-unavailable");
  const history = useLocalOnly ? null : new SqliteSimulationRepository(path!, { readonly: true, fileMustExist: true });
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

export function personalApolloErrorCode(error: unknown): string {
  if (error instanceof ApolloProviderError) return error.category;
  const message = error instanceof Error ? error.message : "";
  return /^(?:personal-apollo|provider)-[a-z-]+$/.test(message) ? message : "personal-apollo-request-uncertain";
}

function transportFor(repository: SqliteSimulationRepository, row: UsageRow, underlying: ApolloHttpTransport, maximumRequests: number): ApolloHttpTransport {
  return {
    async request(input) {
      if (input.path !== row.endpoint || row.requests >= maximumRequests)
        throw new Error("personal-apollo-single-request-required");
      const now = new Date();
      repository.transaction(() => {
        row.requests++;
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

function client(repository: SqliteSimulationRepository, row: UsageRow, transport: ApolloHttpTransport, maximumRequests = 1) {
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
    { ...config, enabled: true, apiKey: process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? "mock" : process.env.NETWORKPILOT_PERSONAL_APOLLO_KEY, maxRetries: 0, maxEnrichmentsPerBatch: 1, maxEnrichmentsPerDay: Number.MAX_SAFE_INTEGER, hardStop: true },
    transportFor(repository, row, transport, maximumRequests), budget,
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
  row.reason = personalApolloErrorCode(error);
  row.status = row.operation === "enrichment" && row.requests > 0 && row.credits === null &&
    !["provider-authentication-failed", "provider-authorization-failed", "provider-rate-limited"].includes(row.reason)
    ? "uncertain" : "failed";
  save(repository, row);
  return row.reason;
}

export async function searchPersonalApollo(repository: SqliteSimulationRepository, input: {
  id: string; bucket?: PersonalSearchBucket; goalId?: string; industries?: PersonalIndustry[]; previous?: string; earlyCareerOnly?: boolean; criteria?: PersonalLiveSearchCriteria; scopedGroup?: RecipientBucket; preferVerifiedEmail?: boolean;
}, transport: ApolloHttpTransport = personalApolloTransport()) {
  if (!PART.test(input.id)) throw new Error("personal-apollo-request-invalid");
  const previous = readPersonalSearch(repository, input.previous);
  if (input.previous && (!previous || !previous.next)) throw new Error("personal-apollo-page-unavailable");
  const criteria = previous ? previous.criteria : input.criteria;
  const preferVerifiedEmail = previous ? previous.preferVerifiedEmail : input.preferVerifiedEmail;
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
    const contacts = priorContacts(repository, {includeImported: !preferVerifiedEmail});
    const companies = criteria ? criteria.companies ?? (criteria.company ? [criteria.company] : []) : goal!.companyDomain ? [goal!.companyDomain] : [];
    // Directory websites narrow the wire query; the existing employer match
    // still applies to each returned person and to the enriched record.
    const domains = companies.map(company => personalProviderCompanyDomain(company) ??
      (preferVerifiedEmail ? personalReferenceCompanyWebsite(company) : undefined)).filter(domain => domain !== undefined);
    const target = criteria && scopedGroup ? personalTargetQuery(criteria, scopedGroup) : undefined;
    const filters = personalIndustryFilters(criteria?.industries ?? []);
    // Apollo ORs values within each filter. Separate requests preserve OR across
    // NAICS codes and exact Apollo labels without weakening either scope.
    const scopes = (filters.length ? filters : [undefined]).filter(filter =>
      !previous?.nextScopes || previous.nextScopes.includes(filter?.kind ?? "unfiltered"));
    const provider = client(repository, row, transport, scopes.length);
    const ids = new Set(previous ? personalSearchPages(repository, previous).flatMap(page => page.matches.map(match => match.record.providerRecordId)) : []);
    const exclusions: Record<string, number> = {};
    const count = (key: string, n = 1) => { exclusions[key] = (exclusions[key] ?? 0) + n; };
    const matches: CandidateMatch[] = [];
    const nextScopes: string[] = [];
    for (const filter of scopes) {
      const result = await provider.search({
        batchId: input.id, specificTitles: target?.titles ?? criteria?.titles ?? personalGoalTitles(goal!, bucket),
        ...(domains.length && domains.length === companies.length ? { companyDomains: domains } : {}),
        ...(target?.seniorities.length ? {personalScopedSeniorities: target.seniorities} : {}),
        ...(filter?.kind === "apollo" ? {organizationIndustries: filter.values} : {}),
        ...(filter?.kind === "naics" ? {organizationNaicsCodes: filter.values} : {}),
        ...(preferVerifiedEmail ? {emailStatuses:["verified"]} : {}),
        allowSearchFirstNameOnly: true,
        seniorities: [], includeSimilarTitles: false, personLocations: ["United States"], page, perPage: PAGE_SIZE,
      });
      if (page < APOLLO_PAGE_LIMIT && (result.totalAvailable === null
        ? result.records.length + (result.recordRejections?.length ?? 0) >= PAGE_SIZE
        : page * PAGE_SIZE < result.totalAvailable)) nextScopes.push(filter?.kind ?? "unfiltered");
      if (result.recordRejections?.length) count("Provider record lacked usable identity or title", result.recordRejections.length);
      for (const record of result.records) {
        const id = record.providerRecordId;
        if (ids.has(id) || contacts.ids.has(canonicalId(id))) { count("Already known, suppressed, or contacted"); continue; }
        if (employerInOutreach(contacts, record.currentOrganization)) {
          count("Employer already in outreach"); continue;
        }
        if (employerDisallowed(contacts, record.currentOrganization)) {
          count("Employer excluded"); continue;
        }
        const cached = preferVerifiedEmail && !record.currentOrganization.domain ? savedPersonalRecipient(repository,id) : undefined;
        const scopedRecord = cached && sameEmployer(record.currentOrganization,cached.currentOrganization)
          ? {...record,currentOrganization:{...record.currentOrganization,domain:cached.currentOrganization.domain}}
          : record;
        const group = criteria ? assessPersonalLiveResult(criteria, scopedRecord, true, filter) : bucket;
        if (!group || (scopedGroup && group !== scopedGroup)) { count("Outside selected title, group, or company"); continue; }
        const evidence = criteria ? {rank:personalTargetRank(criteria, group, record)} : assessPersonalGoal(goal!, bucket, record, industries, true);
        if ("rejected" in evidence) { count(evidence.rejected.replaceAll("-", " ")); continue; }
        ids.add(id);
        matches.push({ record, ...evidence, bucket: group, ...(filter ? {industryFilter:filter} : {}) });
      }
    }
    matches.sort((a, b) => b.rank - a.rank || a.record.providerRecordId.localeCompare(b.record.providerRecordId));
    const found: SavedSearch = {
      id: input.id, root: previous?.root ?? input.id, previous: previous?.id, bucket,
      goal, criteria, scopedGroup, industries, page, matches, exclusions,
      next: nextScopes.length > 0, nextScopes, preferVerifiedEmail,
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

export const refreshPersonalApolloBalance = (repository: SqliteSimulationRepository, transport: ApolloHttpTransport = personalApolloTransport()) =>
  loadBalance(repository, transport);

function includedBalance(balance: BalanceView): IncludedBalance {
  const {cycleStart,cycleEnd,leadCreditsLimit,leadCreditsConsumed,leadCreditsRemaining} = balance;
  const now = Date.now();
  if (!cycleStart || !cycleEnd || !(Date.parse(cycleStart) <= now && now < Date.parse(cycleEnd)) ||
      leadCreditsLimit === null || leadCreditsConsumed === null || leadCreditsRemaining === null ||
      ![leadCreditsLimit,leadCreditsConsumed,leadCreditsRemaining].every(Number.isSafeInteger) ||
      leadCreditsLimit !== leadCreditsConsumed + leadCreditsRemaining)
    throw new Error("personal-apollo-credit-balance-inconsistent");
  return {...balance,leadCreditsLimit,leadCreditsConsumed,leadCreditsRemaining};
}

export async function verifyPersonalSearchRecipients(repository: SqliteSimulationRepository, input: {requestId: string; searches: string[]; group: string; max: number},
  transport: ApolloHttpTransport = personalApolloTransport()) {
  if (!PART.test(input.requestId)) throw new Error("personal-apollo-request-invalid");
  const lock = "personal.apollo-search-enrichment-lock";
  const command = `personal.apollo-search-enrichment.${input.requestId}`;
  const started = repository.transaction(() => {
    if (repository.getSetting(command) || repository.getSetting(lock)) throw new Error("personal-apollo-enrichment-in-progress-or-uncertain");
    if (!Number.isSafeInteger(input.max) || input.max < 1) throw new Error("personal-apollo-lookup-count-invalid");
    const targets = personalSearchLookupTargets(repository, input.searches, input.group).slice(0, input.max);
    if (targets.length && personalLiveUsage(repository).requiresReconciliation) throw new Error("personal-apollo-lookup-preflight-required");
    repository.setSetting(lock, input.requestId, new Date());
    repository.setSetting(command, "started", new Date());
    return targets;
  });
  let verified = 0, attempted = 0;
  try {
    let balance: IncludedBalance | undefined;
    for (const target of started) {
      const result = await enrichPersonalSearchResult(repository, target, transport, balance);
      if (!result.attempted) continue;
      attempted++;
      balance = result.balance;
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
  await enrichPersonalSearchResult(repository, input, transport);
  return canonicalId(input.personId);
}

async function enrichPersonalSearchResult(repository: SqliteSimulationRepository, input: {searchId: string; personId: string},
  transport: ApolloHttpTransport, priorBalance?: IncludedBalance, allowNoMatch = false): Promise<{
    attempted: boolean; balance?: IncludedBalance; exclusion?: FindRecipientExclusion;
  }> {
  const search = readPersonalSearch(repository, input.searchId);
  const person = search?.matches.find(match => match.record.providerRecordId === input.personId);
  if (!search || !person) throw new Error("personal-apollo-person-not-in-search");
  if (savedPersonalRecipient(repository, input.personId)) return {attempted:false};
  const bucket = person.bucket ?? search.bucket;
  if (search.criteria ? assessPersonalLiveResult(search.criteria, person.record, true, person.industryFilter) !== bucket :
      !search.goal || "rejected" in assessPersonalGoal(search.goal, search.bucket, person.record, search.industries, true))
    throw new Error("personal-apollo-employer-evidence-required");
  const personKey = "personal.apollo-person-attempt." + hash(input.personId);
  const id = randomUUID();
  const lock = "personal.apollo-enrichment-lock";
  const row = repository.transaction(() => {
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
    // The documented lead-credit pool funds standard work-email enrichment.
    // A one-person request excludes phone, personal email and all waterfall.
    const balance = includedBalance(priorBalance ?? await loadBalance(repository, transport, search.root));
    const unresolvedLeadCredits = readUsage(repository).filter(operation => operation.operation === "enrichment" &&
      operation.status === "completed" && operation.balanceCycle === balance.cycleStart &&
      operation.credits === null && operation.accountLeadCreditDelta === 0).length;
    if (balance.leadCreditsRemaining <= unresolvedLeadCredits)
      throw new Error("personal-apollo-no-included-credits");
    const authorizedTransport: ApolloHttpTransport = {
      request: request => {
        repository.setSetting(personKey, "attempted", new Date());
        return transport.request(request);
      },
    };
    let record: CandidateSourceRecord | undefined, providerError: unknown;
    try {
      [record] = await client(repository, row, authorizedTransport).enrich({
        batchId: id, personIds: [input.personId], persistedSearchPersonIds: [input.personId], creditCostPolicy: "disabled-phone-v1",
        allowFirstNameOnly: true, allowNoMatch,
      });
    } catch (error) { providerError = error; }
    if (!row.requests) throw providerError ?? new Error("personal-apollo-request-uncertain");
    let after: IncludedBalance;
    try {
      after = includedBalance(await loadBalance(repository, transport, search.root));
      const accountDelta = after.leadCreditsConsumed - balance.leadCreditsConsumed;
      if (after.cycleStart !== balance.cycleStart || after.cycleEnd !== balance.cycleEnd ||
          after.leadCreditsLimit !== balance.leadCreditsLimit || accountDelta < (row.credits ?? 0) || accountDelta > 1)
        throw new Error("personal-apollo-credit-reconciliation-required");
      if (providerError && accountDelta > 0 && ["provider-authentication-failed", "provider-authorization-failed", "provider-rate-limited"].includes(personalApolloErrorCode(providerError)))
        throw new Error("personal-apollo-credit-reconciliation-required");
      row.balanceCycle = balance.cycleStart ?? undefined;
      row.accountLeadCreditDelta = accountDelta;
    } catch {
      repository.setSetting(ENRICHMENT_RECONCILIATION, id, new Date());
      throw new Error("personal-apollo-credit-reconciliation-required");
    }
    if (providerError) {
      if (personalApolloErrorCode(providerError) === "provider-rate-limited" && row.accountLeadCreditDelta === 0)
        repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(personKey);
      throw providerError;
    }
    if (allowNoMatch && !record) {
      save(repository,{...row,status:"completed",recipientOutcome:"work-email-no-match"});
      return {attempted:true,balance:after,exclusion:"noVerifiedContact"};
    }
    if (!record || !sameEmployer(person.record.currentOrganization, record.currentOrganization) ||
        record.providerMetadata?.matchConfidence === "low" ||
        (search.criteria ? assessPersonalLiveResult(search.criteria, record, true, person.industryFilter) !== bucket :
          !search.goal || "rejected" in assessPersonalGoal(search.goal, search.bucket, record, search.industries))) {
      if (allowNoMatch && record) {
        save(repository,{...row,status:"completed",recipientOutcome:"personal-apollo-employment-changed"});
        return {attempted:true,balance:after,exclusion:"scopeChanged"};
      }
      throw new Error("personal-apollo-employment-changed");
    }
    const emailFailure = personalWorkEmailFailure(record);
    const canEmail = !emailFailure;
    const refreshedContacts = priorContacts(repository);
    if (record.consent.suppressed || record.consent.optedOut || refreshedContacts.ids.has(canonicalId(input.personId)) ||
        employerInOutreach(refreshedContacts, record.currentOrganization) || employerDisallowed(refreshedContacts, record.currentOrganization) ||
        refreshedContacts.emails.has(record.email.address.trim().toLowerCase())) {
      if (allowNoMatch) {
        save(repository,{...row,status:"completed",recipientOutcome:"personal-apollo-contact-blocked"});
        return {attempted:true,balance:after};
      }
      throw new Error("personal-apollo-contact-blocked");
    }
    const lastName = personalSearchName(record) === record.person.firstName ? "" : record.person.lastName;
    repository.transaction(() => {
      repository.setSetting(personDetailsKey(input.personId), JSON.stringify({ ...record,
        person: { ...record.person, lastName }, email: canEmail ? record.email : { address: "", verificationStatus: "unknown" },
      }), new Date());
      if (!search.criteria && canEmail) completeScopedCandidateRecords({
        repository, operationId: `personal-apollo:${id}`, scope: { bucket },
        records: [record], adapterVersion: "personal-live-v1", sourceFingerprint: id, at: new Date(),
      });
      const recipientOutcome = emailFailure ?? (lastName ? "verified-work-email" : "verified-email-without-full-name");
      save(repository, { ...row, status: "completed", recipientOutcome });
    });
    return {attempted:true,balance:after,...((!canEmail || !lastName) ? {exclusion:"noVerifiedContact"} : {})};
  } catch (error) {
    throw new Error(fail(repository, row, error));
  } finally {
    repository.transaction(() => {
      // A crash leaves the lock for operator inspection rather than allowing a double charge.
      if (repository.getSetting(lock) === id) repository.native.prepare("DELETE FROM campaign_settings WHERE key=?").run(lock);
    });
  }
}
