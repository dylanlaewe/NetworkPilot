import { lstatSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { ScopedApolloProvider } from "@/infrastructure/providers/apollo/scoped-provider";
import { readApolloConfig } from "@/infrastructure/providers/apollo/config";
import type { BucketScope } from "@/domain/recipient-buckets";
import { SqliteApolloPersonReservationStore } from "./apollo-person-reservations";
import { SqliteSimulationRepository } from "./database";
import { resolveDatastoreTopology } from "./datastore-topology";

/** Writes in this mode are allowed only against the isolated, marked fixture. */
export function personalTestbenchEnabled(): boolean {
  if (process.env.NETWORKPILOT_PERSONAL_TESTBENCH !== "true") return false;
  const paths = resolveDatastoreTopology();
  const data = resolve("data/personal-testbench");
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

const people = {
  peers: { id: "fixture-product-analyst", first_name: "Avery", title: "Product Analyst", seniority: "entry", employer: "Juniper Product Lab", domain: "juniper-product.example" },
  recruiters: { id: "fixture-technical-recruiter", first_name: "Morgan", title: "Technical Recruiter", seniority: "senior", employer: "Northwind Software Studio", domain: "northwind-software.example" },
};

export function personalTestbenchProvider(scope: BucketScope, repository: SqliteSimulationRepository, now: () => Date) {
  const person = scope.bucket === "peers" ? people.peers : scope.bucket === "recruiters" ? people.recruiters : undefined;
  const fixture = person && {
    id: person.id,
    first_name: person.first_name,
    last_name_obfuscated: "F***",
    title: person.title,
    seniority: person.seniority,
    city: "Boston",
    state: "Massachusetts",
    country: "United States",
    organization: { id: `org-${person.id}`, name: person.employer, primary_domain: person.domain, industry: "Software" },
  };
  const matches = fixture && !(scope.bucket === "peers" && scope.earlyCareerOnly);
  return new ScopedApolloProvider({
    config: { ...readApolloConfig(process.env), enabled: true, apiKey: "fictional-local-key" },
    datasetClassification: "authorized-provider",
    now,
    sleep: async () => {},
    localDate: (at) => at.toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
    personReservations: new SqliteApolloPersonReservationStore(repository),
    transport: {
      async request({ path, body }) {
        if (path === "/api/v1/mixed_people/api_search") {
          const titles = (body as { person_titles?: string[] }).person_titles;
          const people = matches && titles?.includes(fixture.title) ? [fixture] : [];
          return { status: 200, headers: {}, body: JSON.stringify({ people }) };
        }
        if (path !== "/api/v1/people/match" || !fixture || !person || (body as { id?: string }).id !== person.id)
          throw new Error("personal-testbench-unexpected-provider-request");
        return { status: 200, headers: {}, body: JSON.stringify({
          person: {
            ...fixture,
            last_name: "Fixture",
            email: `${person.id}@${person.domain}`,
            email_status: "verified",
            employment_history: [{ start_date: scope.bucket === "peers" ? "2025-01-01" : "2018-01-01", current: true }],
          },
          match_confidence: "high",
          credits_consumed: 1,
        }) };
      },
    },
  });
}
