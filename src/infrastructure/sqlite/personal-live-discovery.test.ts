import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SqliteSimulationRepository } from "./database";
import { migrateTestDatabase } from "./test-migrations";
import { savePersonalGoal } from "./personal-discovery-goals";
import {
  createPersonalLocalDraft, personalLiveUsage, personalLocalDraftReviews, readPersonalApolloDetails, readPersonalLocalDrafts, refreshPersonalApolloBalance, revealPersonalWorkEmail, savePersonalDraftEdit,
  searchPersonalApollo, setIncludedEnrichment,
} from "./personal-live-discovery";
import type { ApolloHttpTransport } from "@/infrastructure/providers/apollo/types";
import { parsePersonalLiveCriteria, personalSearchName } from "@/domain/candidates/personal-live-search";
import { RECIPIENT_BUCKETS } from "@/domain/recipient-buckets";
import { approvedSnapshot, prepareEditedDraft } from "@/application/command-center-drafts";

let repository: SqliteSimulationRepository;
let directory: string;
const request = (id: string) => ({ id, bucket: "peers" as const, goalId: "product-analyst", industries: [] });
const person = {
  id: "fixture-person", first_name: "Pat", last_name_obfuscated: "F***", title: "Product Analyst",
  seniority: "entry", city: "Boston", state: "Massachusetts", country: "United States",
  organization: { id: "fixture-employer", name: "Fixture Labs", primary_domain: "fixture-labs.example", industry: "Software" },
};
const credit = {
  current_credit_cycle: { start_date: "2026-01-01T00:00:00Z", end_date: "2099-01-01T00:00:00Z" },
  credit_usage_stats: { lead_credit: { limit: 10, consumed: 9, left_over: 1 } },
};
const response = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  ({ body: JSON.stringify(body), status, headers });
function transport(...responses: ReturnType<typeof response>[]) {
  const send = vi.fn<ApolloHttpTransport["request"]>(async () => {
    const next = responses.shift();
    if (!next) throw new Error("fixture request exceeded");
    return next;
  });
  return { request: send };
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "np-personal-apollo-"));
  const history = new SqliteSimulationRepository(join(directory, "history.sqlite"));
  migrateTestDatabase(history);
  history.close();
  vi.stubEnv("NETWORKPILOT_PERSONAL_HISTORY_DATABASE", join(directory, "history.sqlite"));
  vi.stubEnv("NETWORKPILOT_PERSONAL_APOLLO_ENABLED", "true");
  vi.stubEnv("NETWORKPILOT_FIVE_BUCKET_ENABLED", "true");
  vi.stubEnv("NETWORKPILOT_PERSONAL_APOLLO_KEY", "fixture-key");
  repository = new SqliteSimulationRepository(":memory:");
  migrateTestDatabase(repository);
});
afterEach(() => {
  repository.close();
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe("isolated Personal Apollo operations", () => {
  const five = ["Technical Recruiter", "Climate Risk Modeler", "Engineering Manager", "Research Director", "Chief Executive Officer"];

  it("uses literal titles, all five groups individually and together, and truthful name formatting", async () => {
    const all = five.map((title, i) => ({ ...person, id: `person-${i}`, title, last_name: i === 2 ? "Example" : undefined }));
    all.push({ ...person, id: "wrong", title: "Climate Risk Modeler Intern", last_name: undefined });
    const wire = transport(...Array.from({length: 6}, () => response({ people: all })));
    for (const [i, bucket] of RECIPIENT_BUCKETS.entries()) {
      const criteria = parsePersonalLiveCriteria({title: five.join(","), groups: [bucket], company: "", industries: []});
      const saved = await searchPersonalApollo(repository, {id: `individual-${i}`, criteria}, wire);
      expect(saved?.matches.map(match => match.bucket)).toEqual([bucket]);
      expect(personalSearchName(saved!.matches[0]!.record)).toBe(i === 2 ? "Pat Example" : "Pat");
      createPersonalLocalDraft(repository, { searchId: saved!.id, personId: `person-${i}` });
    }
    const criteria = parsePersonalLiveCriteria({title: five.join(","), groups: [...RECIPIENT_BUCKETS], company: "Fixture Labs", industries: ["software", "financial services"]});
    const saved = await searchPersonalApollo(repository, {id: "mixed-search", criteria}, wire);
    expect(saved?.matches.map(match => match.bucket)).toEqual(RECIPIENT_BUCKETS);
    expect(wire.request.mock.lastCall?.[0].body).toMatchObject({ person_titles: five, organization_industries: ["software", "financial services"] });
    expect(readPersonalLocalDrafts(repository)).toHaveLength(5);
    const drafts = personalLocalDraftReviews(repository);
    expect(drafts.map(({review}) => review.blockedReason)).toEqual(Array(5).fill("personal-professional-recipient-required"));
    expect(drafts.every(({review}) => !review.body.includes("***") && review.body.includes(review.title) && !review.recipientEmail)).toBe(true);
    expect(wire.request).toHaveBeenCalledTimes(6);
  });

  it("keeps a local draft idempotent and allows only a verified matching work-email recipient", async () => {
    const arbitrary = { ...person, title: "Climate Risk Modeler" };
    const criteria = parsePersonalLiveCriteria({title: arbitrary.title, groups: ["peers"], company: "", industries: []});
    const wire = transport(response({people:[arbitrary]}), response(credit), response({person:{...arbitrary, last_name:"Example", email:"pat@fixture-labs.example", email_status:"verified"}}));
    const saved = await searchPersonalApollo(repository, {id:"review-draft", criteria}, wire);
    const selection = {searchId:saved!.id, personId:arbitrary.id};
    expect(createPersonalLocalDraft(repository, selection)).toBe(createPersonalLocalDraft(repository, selection));
    const first = personalLocalDraftReviews(repository)[0]!.review;
    savePersonalDraftEdit(repository, {candidateId:first.candidateId, snapshotId:first.snapshotId, edit:{subject:"Climate risk research", body:first.body}});
    expect(personalLocalDraftReviews(repository)[0]!.review.personalSavedEdit?.subject).toBe("Climate risk research");
    expect(() => approvedSnapshot(first, new Date())).toThrow("personal-professional-recipient-required");
    setIncludedEnrichment(repository, true);
    await revealPersonalWorkEmail(repository, selection, wire);
    expect(personalSearchName(readPersonalApolloDetails(repository, arbitrary.id)!)).toBe("Pat Example");
    const ready = personalLocalDraftReviews(repository)[0]!.review;
    expect(ready.snapshotId).toBe(first.snapshotId);
    const edited = prepareEditedDraft(ready, {subject:"Climate risk research", body:ready.body});
    expect(approvedSnapshot(edited, new Date())).toMatchObject({recipientProfessionalEmail:"pat@fixture-labs.example", subject:"Climate risk research"});
    expect(repository.native.prepare("SELECT COUNT(*) FROM gmail_draft_operations").pluck().get()).toBe(0);
  });

  it("can retain a full name without promoting an unverified address", async () => {
    const {name} = person.organization;
    const row = {...person, organization:{name}, title:"Climate Risk Modeler"};
    const criteria = parsePersonalLiveCriteria({title:row.title, groups:["peers"], company:"", industries:[]});
    const wire = transport(response({people:[row]}), response(credit), response({person:{...row, last_name:"Example", email:"pat@fixture-labs.example", email_status:"verified"}}));
    const page = await searchPersonalApollo(repository, {id:"name-only-match", criteria}, wire);
    setIncludedEnrichment(repository, true);
    const selection = {searchId:page!.id, personId:row.id};
    createPersonalLocalDraft(repository, selection);
    await revealPersonalWorkEmail(repository, selection, wire);
    expect(personalLocalDraftReviews(repository)[0]!.review).toMatchObject({recipient:"Pat Example", recipientEmail:"", blockedReason:"personal-professional-recipient-required"});
  });
  it("browses with search only, preserves page boundaries and deduplicates results", async () => {
    const wire = transport(
      response({ people: [person, { ...person, id: "wrong", title: "Product Marketing Analyst" }], total_entries: 26 }),
      response({ people: [person, { ...person, id: "second" }], total_entries: 26 }),
    );
    const first = await searchPersonalApollo(repository, request("first-search"), wire);
    expect(first?.next).toBe(true);
    expect(first?.matches).toHaveLength(1);
    expect(first?.exclusions).toEqual({ "unrelated title": 1 });
    const again = await searchPersonalApollo(repository, request("first-search"), wire);
    expect(again).toEqual(first);
    const second = await searchPersonalApollo(repository, { ...request("second-search"), previous: first!.id }, wire);
    expect(second?.matches[0]?.record.providerRecordId).toBe("second");
    expect(second?.next).toBe(false);
    expect(wire.request.mock.calls.map(([call]) => call.path)).toEqual([
      "/api/v1/mixed_people/api_search", "/api/v1/mixed_people/api_search",
    ]);
    expect(personalLiveUsage(repository)).toMatchObject({ searches: 2, requests: 2, enrichments: 0, confirmed: 0, unknown: 0 });
    expect(repository.listImportedCandidates()).toEqual([]);
  });

  it("reports scope denial and backs off on 429 without converting rate limits into credits", async () => {
    const wire = transport(response({}, 403), response({}, 429, { "retry-after": "90" }));
    await expect(searchPersonalApollo(repository, request("denied-search"), wire)).rejects.toThrow("provider-authorization-failed");
    await expect(searchPersonalApollo(repository, request("limited-search"), wire)).rejects.toThrow("provider-rate-limited");
    await expect(searchPersonalApollo(repository, request("cooldown-search"), wire)).rejects.toThrow("personal-apollo-rate-limited");
    expect(wire.request).toHaveBeenCalledTimes(2);
    expect(personalLiveUsage(repository)).toMatchObject({ searches: 3, requests: 2, enrichments: 0, confirmed: 0 });
  });

  it("browses domain-free search results without asserting an exact company match", async () => {
    const provisional = { ...person, organization: { name: "Fixture Labs", has_industry: true } };
    const wire = transport(
      response({ people: [provisional, { ...provisional, id: "wrong", title: "Product Marketing Analyst" }] }),
      response({ people: [provisional] }),
    );
    const result = await searchPersonalApollo(repository, request("provisional-search"), wire);
    expect(result?.matches.map(match => match.reason)).toEqual(["Exact Product Analyst title · Employer domain unavailable"]);
    expect(result?.exclusions).toEqual({ "unrelated title": 1 });
    expect(wire.request).toHaveBeenCalledTimes(1);
    const company = savePersonalGoal(repository, { role: "Product Analyst", companyDomain: "fixture-labs.example", at: new Date() });
    const scoped = await searchPersonalApollo(repository, { ...request("company-search"), goalId: company.id }, wire);
    expect(scoped?.matches).toHaveLength(0);
    expect(scoped?.exclusions).toEqual({ "employer evidence missing": 1 });
    expect(repository.listImportedCandidates()).toEqual([]);
  });

  it("requires the same employer and a verified employer-domain address after an open search", async () => {
    const provisional = { ...person, organization: { name: "Fixture Labs", has_industry: true } };
    const verified = { ...person, last_name: "Fixture", email: "pat@fixture-labs.example", email_status: "verified" };
    const other = { ...provisional, id: "fixture-other" };
    const wire = transport(
      response({ people: [provisional, other] }), response(credit), response({ person: verified }),
      response(credit), response({ person: { ...verified, id: other.id, organization: { ...person.organization, name: "Other employer" } } }),
    );
    const result = await searchPersonalApollo(repository, request("open-search"), wire);
    setIncludedEnrichment(repository, true);
    await expect(revealPersonalWorkEmail(repository, { searchId: result!.id, personId: person.id }, wire))
      .resolves.toBe("zz-import:apollo:fixture-person");
    await expect(revealPersonalWorkEmail(repository, { searchId: result!.id, personId: other.id }, wire))
      .rejects.toThrow("employment-changed");
    expect(repository.listImportedCandidates()).toHaveLength(1);
    expect(wire.request).toHaveBeenCalledTimes(5);
  });

  it("blocks enrichments without explicit billing verification and confirmed available balance", async () => {
    const wire = transport(response({ people: [person] }), response({}, 403),
      response({ ...credit, credit_usage_stats: { lead_credit: { limit: 10, consumed: 10, left_over: 0 } } }));
    const result = await searchPersonalApollo(repository, request("billing-search"), wire);
    const selection = { searchId: result!.id, personId: person.id };
    await expect(revealPersonalWorkEmail(repository, selection, wire)).rejects.toThrow("included-only-unverified");
    setIncludedEnrichment(repository, true);
    await expect(revealPersonalWorkEmail(repository, selection, wire)).rejects.toThrow("provider-authorization-failed");
    expect(personalLiveUsage(repository).balance).toBeUndefined();
    await expect(revealPersonalWorkEmail(repository, selection, wire)).rejects.toThrow("no-included-credits");
    expect(wire.request.mock.calls.some(([call]) => call.path.endsWith("/match"))).toBe(false);
    expect(personalLiveUsage(repository).enrichments).toBe(0);
  });

  it("persists unknown consumption independently from the account balance and blocks repeated spend", async () => {
    const wire = transport(response({ people: [person] }), response(credit), response({
      person: { ...person, last_name: "Fixture", email: "pat@fixture-labs.example", email_status: "verified" },
      match_confidence: "high",
    }));
    const result = await searchPersonalApollo(repository, request("verify-person"), wire);
    setIncludedEnrichment(repository, true);
    const selection = { searchId: result!.id, personId: person.id };
    await expect(revealPersonalWorkEmail(repository, selection, wire)).resolves.toBe("zz-import:apollo:fixture-person");
    await expect(revealPersonalWorkEmail(repository, selection, wire)).resolves.toBe("zz-import:apollo:fixture-person");
    expect(wire.request).toHaveBeenCalledTimes(3);
    expect(wire.request.mock.calls[2]?.[0].body).toMatchObject({
      reveal_personal_emails: false, reveal_phone_number: false, run_waterfall_email: false, run_waterfall_phone: false,
    });
    expect(personalLiveUsage(repository)).toMatchObject({ requests: 3, enrichments: 1, confirmed: 0, unknown: 1, balance: undefined });
    expect(JSON.stringify(personalLiveUsage(repository).rows)).not.toContain("fixture-person");
    expect(JSON.stringify(personalLiveUsage(repository).rows)).not.toContain("@");
    expect(repository.native.prepare("SELECT COUNT(*) FROM gmail_draft_operations").pluck().get()).toBe(0);
  });

  it("keeps balance snapshots separate from operations", async () => {
    await refreshPersonalApolloBalance(repository, transport(response(credit)));
    expect(personalLiveUsage(repository)).toMatchObject({
      searches: 0, requests: 1, enrichments: 0, confirmed: 0, balance: { leadCreditsRemaining: 1 },
    });
  });
});
