import { lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { ScopedApolloProvider } from "@/infrastructure/providers/apollo/scoped-provider";
import { readApolloConfig } from "@/infrastructure/providers/apollo/config";
import { unavailableCompanyDomains } from "@/infrastructure/providers/apollo/scoped-runtime";
import { PERSONAL_ENRICHMENT_CAP, type PersonalSearchGoal, type PersonalIndustry } from "@/domain/candidates/personal-discovery";
import { SqliteApolloPersonReservationStore } from "./apollo-person-reservations";
import { SqliteSimulationRepository } from "./database";
import { resolveDatastoreTopology } from "./datastore-topology";

/** Writes in this mode are allowed only against the isolated, marked fixture. */
export function personalTestbenchEnabled(): boolean {
  if (process.env.NETWORKPILOT_PERSONAL_TESTBENCH !== "true") return false;
  const paths = resolveDatastoreTopology();
  const fixture = process.env.NETWORKPILOT_PERSONAL_FIXTURE ?? "default";
  if (!/^[a-z0-9-]{1,32}$/.test(fixture)) throw new Error("personal-testbench-fixture-invalid");
  const base = resolve("data/personal-testbench");
  const data = fixture === "default" ? base : resolve(base, fixture);
  const database = resolve(data, "fixture.sqlite");
  if (
    process.env.NETWORKPILOT_APOLLO_ENABLED !== "false" ||
    process.env.NETWORKPILOT_GMAIL_ENABLED !== "false" ||
    process.env.APOLLO_API_KEY ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    paths.canonical.path !== database ||
    paths.system.path !== database ||
    paths.recruiterSource.path !== database ||
    process.env.NETWORKPILOT_RESUME_STORAGE_PATH !== resolve(data, "resumes") ||
    realpathSync(database) !== database ||
    realpathSync(resolve(data, "resumes")) !== resolve(data, "resumes") ||
    lstatSync(database).nlink !== 1
  ) throw new Error("personal-testbench-isolation-required");
  const repository = new SqliteSimulationRepository(database, { readonly: true, fileMustExist: true });
  try {
    if (repository.getSetting("datasetType") !== "fictional" ||
        repository.getSetting("personalTestbench") !== "v1")
      throw new Error("personal-testbench-fixture-required");
  } finally {
    repository.close();
  }
  return true;
}

const people = [
  { id: "fixture-product-adjacent", name: "Casey", title: "Product Operations Analyst", employer: "Alder Digital", domain: "alder-digital.example", industry: "Financial Services" },
  { id: "fixture-product-analyst", name: "Avery", title: "Product Analyst", employer: "Juniper Product Lab", domain: "juniper-product.example" },
  { id: "fixture-product-alias", name: "Jamie", title: "Technical Product Analyst", employer: "Cedar Product Studio", domain: "cedar-product.example" },
  { id: "fixture-product-no-address", name: "Rowan", title: "Product Analyst", employer: "Larch Works", domain: "larch-works.example", noAddress: true },
  { id: "fixture-reporting", name: "Quinn", title: "Reporting Analyst", employer: "Alder Digital", domain: "alder-digital.example", industry: "Financial Services" },
  { id: "fixture-data-analyst", name: "Drew", title: "Data Analyst", employer: "Birch Data", domain: "birch-data.example", industry: "Industrial Automation" },
  { id: "fixture-technical-recruiter", name: "Morgan", title: "Technical Recruiter", employer: "Northwind Software Studio", domain: "northwind-software.example", recruiter: true },
  { id: "fixture-product-recruiter", name: "Reese", title: "Product Recruiter", employer: "Juniper Product Lab", domain: "juniper-product.example", recruiter: true },
  { id: "fixture-data-recruiter", name: "Taylor", title: "Data Recruiter", employer: "Birch Data", domain: "birch-data.example", recruiter: true },
  { id: "fixture-general-recruiter", name: "Jordan", title: "Recruiter", employer: "Cedar Product Studio", domain: "cedar-product.example", recruiter: true },
  { id: "fixture-sales", name: "Blake", title: "Account Executive", employer: "Juniper Product Lab", domain: "juniper-product.example" },
  { id: "fixture-near-name", name: "Skyler", title: "Product Marketing Analyst", employer: "Juniper Product Lab", domain: "juniper-product.example" },
] as const;

function searchShape(person: (typeof people)[number]) {
  return {
    id: person.id, first_name: person.name, last_name_obfuscated: "F***",
    title: person.title, seniority: "recruiter" in person ? "senior" : "entry",
    city: "Boston", state: "Massachusetts", country: "United States",
    organization: { id: `org-${person.domain}`, name: person.employer, primary_domain: person.domain, industry: "industry" in person ? person.industry : "Software" },
  };
}

export function personalTestbenchProvider(goal: PersonalSearchGoal, industries: readonly PersonalIndustry[], repository: SqliteSimulationRepository, now: () => Date) {
  const known = repository.listImportedCandidates();
  return new ScopedApolloProvider({
    config: { ...readApolloConfig(process.env), enabled: true, apiKey: "fictional-local-key", maxEnrichmentsPerBatch: PERSONAL_ENRICHMENT_CAP },
    datasetClassification: "authorized-provider",
    now,
    sleep: async () => {},
    localDate: (at) => at.toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
    personReservations: new SqliteApolloPersonReservationStore(repository),
    personalGoal: goal,
    personalIndustries: industries,
    excludedCompanyDomains: () => unavailableCompanyDomains(repository),
    existingProviderIds: () => new Set(known
      .filter(candidate => candidate.source.sourceProviderId === "apollo")
      .map(candidate => candidate.source.providerRecordId)),
    existingWorkEmails: () => new Set(known
      .filter(candidate => candidate.source.email.verificationStatus === "verified")
      .map(candidate => candidate.source.email.address.trim().toLowerCase()).filter(Boolean)),
    transport: {
      async request({ path, body }) {
        if (path === "/api/v1/mixed_people/api_search") {
          const query = body as { person_titles: string[]; q_organization_domains_list?: string[]; per_page: number };
          const recruiterQuery = query.person_titles.some(title => title.endsWith("Recruiter"));
          const matches = people.filter(person =>
            (!query.q_organization_domains_list || query.q_organization_domains_list.includes(person.domain)) &&
            (query.person_titles.includes(person.title) ||
              (recruiterQuery && person.id === "fixture-general-recruiter") ||
              (!recruiterQuery && (person.id === "fixture-sales" || person.id === "fixture-near-name"))));
          return { status: 200, headers: {}, body: JSON.stringify({
            people: matches.slice(0, query.per_page).map(searchShape), total_entries: matches.length,
          }) };
        }
        const person = people.find(person => person.id === (body as { id?: string }).id);
        if (path !== "/api/v1/people/match" || !person)
          throw new Error("personal-testbench-unexpected-provider-request");
        return { status: 200, headers: {}, body: JSON.stringify({
          person: {
            ...searchShape(person),
            last_name: "Fixture",
            ...("noAddress" in person ? { email_status: "unavailable" } : { email: `${person.id}@${person.domain}`, email_status: "verified" }),
            employment_history: [{ start_date: "recruiter" in person ? "2018-01-01" : "2025-01-01", current: true }],
          },
          match_confidence: "high",
          credits_consumed: 1,
        }) };
      },
    },
  });
}
