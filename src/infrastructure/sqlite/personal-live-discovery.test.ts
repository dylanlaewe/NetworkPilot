import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SqliteSimulationRepository } from "./database";
import { migrateTestDatabase } from "./test-migrations";
import { savePersonalGoal } from "./personal-discovery-goals";
import {
  availablePersonalSearches, createPersonalLocalDraft, personalLiveUsage, personalLocalDraftReviews, personalLookupAvailability, readPersonalApolloDetails, readPersonalLocalDrafts, refreshPersonalApolloBalance, revealPersonalWorkEmail, savePersonalDraftEdit,
  searchPersonalApollo, findPersonalPeople, verifyPersonalSearchRecipients, personalVerifiedRecipient, personalResultIsDismissed, setPersonalResultDismissed,
  readPersonalFindResult, readPersonalSearch, personalDraftableSearchRecipient, previewPersonalDraftCopy, preparePersonalDrafts,
} from "./personal-live-discovery";
import type { ApolloHttpTransport } from "@/infrastructure/providers/apollo/types";
import { parsePersonalLiveCriteria, personalMatchReason, personalSearchName } from "@/domain/candidates/personal-live-search";
import { RECIPIENT_BUCKETS } from "@/domain/recipient-buckets";
import { writeProfile } from "../personal/profile-storage";
import { emptyProfile } from "@/application/personal-profile/profile";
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
const spentCredit = {...credit, credit_usage_stats: {lead_credit:{limit:10, consumed:10, left_over:0}}};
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
  it("queries peers and recruiters independently for multiple targets, with strict group and custom industry filters", async () => {
    const org = {...person.organization, industry:"marine engineering"};
    const fixtures = [
      {...person, organization:org},
      {...person, id:"custom-incident", title:"Maritime Risk Modeler", organization:org},
      {...person, id:"product-recruiter", title:"Product Recruiter", organization:org},
      {...person, id:"wrong-recruiter", title:"Sales Recruiter", organization:org},
      {...person, id:"wrong-industry", organization:{...org, industry:"travel"}},
    ];
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst\nMaritime Risk Modeler",groups:["peers","recruiters"],company:"",companies:["Fixture Labs"],industries:["marine engineering"],targetRoles:true});
    const wire = transport(response({people:fixtures,total_entries:30}), response({people:fixtures}), response({people:[fixtures[0], {...fixtures[0],id:"next-peer"}],total_entries:30}));
    const peers = await searchPersonalApollo(repository, {id:"scoped-peers",criteria,scopedGroup:"peers"}, wire);
    const recruiters = await searchPersonalApollo(repository, {id:"scoped-recruiters",criteria,scopedGroup:"recruiters"}, wire);
    const next = await searchPersonalApollo(repository, {id:"next-page",previous:peers!.id}, wire);
    expect(peers?.matches.map(match=>match.record.currentTitle).sort()).toEqual(["Maritime Risk Modeler","Product Analyst"]);
    expect(recruiters?.matches.map(match=>match.record.currentTitle)).toEqual(["Product Recruiter"]);
    expect(next?.matches.map(match=>match.record.providerRecordId)).toEqual(["next-peer"]);
    expect(next?.scopedGroup).toBe("peers");
    expect(wire.request.mock.calls[1]?.[0].body).toMatchObject({organization_industries:["marine engineering"]});
    expect(availablePersonalSearches(repository, []).map(search=>search.scopedGroup).sort()).toEqual(["peers","recruiters"]);
  });

  it("reports an explicit provider industry validation error separately from a successful zero match", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:["marine engineering"],targetRoles:true});
    const wire = transport(response({error_details:{code:"SEARCH.VALIDATION.INVALID_INDUSTRY"}},422),response({people:[]}));
    await expect(searchPersonalApollo(repository,{id:"unsupported-industry",criteria,scopedGroup:"peers"},wire)).rejects.toThrow("personal-apollo-industry-unsupported");
    await expect(searchPersonalApollo(repository,{id:"zero-industry",criteria,scopedGroup:"peers"},wire)).resolves.toMatchObject({matches:[]});
    expect(wire.request).toHaveBeenCalledTimes(2);
  });

  it("preserves OR across NAICS and exact Apollo labels, company scope, and independent pagination", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst", groups:["peers"], company:"", companies:["Fixture Labs"],
      industries:["31-33","622110","Health, research & education"], targetRoles:true});
    const hospital = {...person, id:"hospital-peer", organization:{...person.organization, naics_codes:["622110"]}};
    const manufacturer = {...person, id:"manufacturing-peer", organization:{...person.organization, naics_codes:["336411"]}};
    const wrong = {...person, id:"wrong-sector-peer", organization:{...person.organization, naics_codes:["522110"]}};
    const label = {...person, id:"label-peer", organization:{...person.organization, industry:"health, research & education"}};
    const wire = transport(response({people:[hospital,manufacturer,wrong],total_entries:26}),
      response({people:[label,{...label,id:"other-company",organization:{...label.organization,name:"Unrelated Employer"}}],total_entries:2}),
      response({people:[hospital],total_entries:26}));
    const first = await searchPersonalApollo(repository,{id:"mixed-industries",criteria,scopedGroup:"peers"},wire);
    expect(first?.matches.map(match=>match.record.providerRecordId)).toEqual(["hospital-peer","label-peer","manufacturing-peer"]);
    expect(first?.nextScopes).toEqual(["naics"]);
    const second = await searchPersonalApollo(repository,{id:"mixed-industries-next",previous:first!.id},wire);
    expect(second?.matches).toEqual([]);
    expect(wire.request.mock.calls.map(([request])=>request.body)).toMatchObject([
      {organization_naics_codes:["31-33","622110"],page:1},
      {organization_industries:["health, research & education"],page:1},
      {organization_naics_codes:["31-33","622110"],page:2},
    ]);
    expect(personalLiveUsage(repository)).toMatchObject({searches:2,requests:3,enrichments:0});
  });

  it("ranks exact peers ahead of related titles and keeps clinical, climate, and CEO scope strict", async () => {
    const peerCriteria = parsePersonalLiveCriteria({title:"Product Analyst\nData Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const peers = await searchPersonalApollo(repository,{id:"ranked-matrix-peer",criteria:peerCriteria,scopedGroup:"peers"},transport(response({people:[
      {...person,id:"a-adjacent",title:"Reporting Analyst"}, {...person,id:"b-variation",title:"Senior Product Analyst"},
      {...person,id:"z-exact",title:"Data Analyst"}, {...person,id:"wrong-job",title:"Product Marketing Analyst"},
    ]})));
    expect(peers?.matches.map(m=>m.record.providerRecordId)).toEqual(["z-exact","b-variation","a-adjacent"]);
    const roles = [
      ["managers","Climate Risk Modeler","Climate Risk Manager","Climate Risk Modeler"],
      ["executives","Clinical Research Coordinator","Director of Clinical Research","Director of Billing"],
      ["ceos","Mechanical Engineer","President & Chief Executive Officer","President, Regional Division"],
    ] as const;
    for (const [group,target,title,wrongTitle] of roles) {
      const criteria = parsePersonalLiveCriteria({title:target, groups:[group], company:"", industries:group==="ceos"?["31-33"]:[],targetRoles:true});
      const wire = transport(response({people:[{...person,title},{...person,id:"wrong-role",title:wrongTitle}]}));
      const result = await searchPersonalApollo(repository,{id:`strict-matrix-${group}`,criteria,scopedGroup:group},wire);
      expect(result?.matches.map(m=>[m.bucket,m.record.currentTitle])).toEqual([[group,title]]);
      expect(wire.request.mock.calls[0]?.[0].body).toMatchObject({person_titles:expect.arrayContaining([group==="ceos"?"Chief Executive Officer":title])});
    }
  });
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
    const wire = transport(response({people:[arbitrary]}), response(credit), response({person:{...arbitrary, last_name:"Example", email:"pat@fixture-labs.example", email_status:"verified"}}), response(spentCredit));
    const saved = await searchPersonalApollo(repository, {id:"review-draft", criteria}, wire);
    const selection = {searchId:saved!.id, personId:arbitrary.id};
    expect(createPersonalLocalDraft(repository, selection)).toBe(createPersonalLocalDraft(repository, selection));
    const first = personalLocalDraftReviews(repository)[0]!.review;
    savePersonalDraftEdit(repository, {candidateId:first.candidateId, snapshotId:first.snapshotId, edit:{subject:"Climate risk research", body:first.body}});
    expect(personalLocalDraftReviews(repository)[0]!.review.personalSavedEdit?.subject).toBe("Climate risk research");
    expect(() => approvedSnapshot(first, new Date())).toThrow("personal-professional-recipient-required");
    await revealPersonalWorkEmail(repository, selection, wire);
    expect(personalSearchName(readPersonalApolloDetails(repository, arbitrary.id)!)).toBe("Pat Example");
    const ready = personalLocalDraftReviews(repository)[0]!.review;
    expect(ready.snapshotId).toBe(first.snapshotId);
    const edited = prepareEditedDraft(ready, {subject:"Climate risk research", body:ready.body});
    expect(approvedSnapshot(edited, new Date())).toMatchObject({recipientProfessionalEmail:"pat@fixture-labs.example", subject:"Climate risk research"});
    expect(repository.native.prepare("SELECT COUNT(*) FROM gmail_draft_operations").pluck().get()).toBe(0);
    const identity = {candidateId: ready.candidateId, snapshotId: ready.snapshotId};
    const choice = {intent: "referral", ask: "referral-process", targetRole: "Climate Risk Modeler"} as const;
    const preview = previewPersonalDraftCopy(repository, {...identity, choice});
    expect(preview.body).toContain("how employee referrals work");
    expect(personalLocalDraftReviews(repository)[0]!.review.personalSavedEdit?.subject).toBe("Climate risk research");
    const revision = savePersonalDraftEdit(repository, {
      ...identity, expectedRevision: ready.personalEditRevision, edit: {...preview, choice},
    });
    expect(() => savePersonalDraftEdit(repository, {
      ...identity, expectedRevision: ready.personalEditRevision, edit: { subject: "Stale edit", body: ready.body },
    })).toThrow("personal-apollo-draft-stale");
    const reopened = personalLocalDraftReviews(repository)[0]!.review;
    expect(reopened).toMatchObject({
      snapshotId: ready.snapshotId, personalEditRevision: revision, personalSavedEdit: {...preview, choice},
      recipientEmail: "pat@fixture-labs.example",
    });
    const confirmed = approvedSnapshot(prepareEditedDraft(reopened, preview), new Date());
    expect(confirmed).toMatchObject({
      recipientProfessionalEmail: reopened.recipientEmail, subject: preview.subject, body: preview.body,
    });
    expect(wire.request).toHaveBeenCalledTimes(4);
  });

  it("can retain a full name without promoting an unverified address", async () => {
    const {name} = person.organization;
    const row = {...person, organization:{name}, title:"Climate Risk Modeler"};
    const criteria = parsePersonalLiveCriteria({title:row.title, groups:["peers"], company:"", industries:[]});
    const wire = transport(response({people:[row]}), response(credit), response({person:{...row, last_name:"Example", email:"pat@fixture-labs.example", email_status:"verified"}}), response(spentCredit));
    const page = await searchPersonalApollo(repository, {id:"name-only-match", criteria}, wire);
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
    const initial = {...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:8,left_over:2}}};
    const wire = transport(
      response({ people: [provisional, other] }), response(initial), response({ person: verified }), response(credit),
      response(credit), response({ person: { ...verified, id: other.id, organization: { ...person.organization, name: "Other employer" } } }), response(credit),
    );
    const result = await searchPersonalApollo(repository, request("open-search"), wire);
    await expect(revealPersonalWorkEmail(repository, { searchId: result!.id, personId: person.id }, wire))
      .resolves.toBe("zz-import:apollo:fixture-person");
    await expect(revealPersonalWorkEmail(repository, { searchId: result!.id, personId: other.id }, wire))
      .rejects.toThrow("employment-changed");
    expect(repository.listImportedCandidates()).toHaveLength(1);
    expect(wire.request).toHaveBeenCalledTimes(7);
  });

  it("blocks enrichments without a confirmed available balance", async () => {
    const wire = transport(response({ people: [person] }), response({}, 403),
      response({ ...credit, credit_usage_stats: { lead_credit: { limit: 10, consumed: 10, left_over: 0 } } }));
    const result = await searchPersonalApollo(repository, request("billing-search"), wire);
    const selection = { searchId: result!.id, personId: person.id };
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
    }), response(spentCredit));
    const result = await searchPersonalApollo(repository, request("verify-person"), wire);
    const selection = { searchId: result!.id, personId: person.id };
    await expect(revealPersonalWorkEmail(repository, selection, wire)).resolves.toBe("zz-import:apollo:fixture-person");
    await expect(revealPersonalWorkEmail(repository, selection, wire)).resolves.toBe("zz-import:apollo:fixture-person");
    expect(wire.request).toHaveBeenCalledTimes(4);
    expect(wire.request.mock.calls[2]?.[0].body).toMatchObject({
      reveal_personal_emails: false, reveal_phone_number: false, run_waterfall_email: false, run_waterfall_phone: false,
    });
    expect(personalLiveUsage(repository)).toMatchObject({ requests: 4, enrichments: 1, confirmed: 0, unknown: 1, balance: {leadCreditsRemaining:0} });
    expect(JSON.stringify(personalLiveUsage(repository).rows)).not.toContain("fixture-person");
    expect(JSON.stringify(personalLiveUsage(repository).rows)).not.toContain("@");
    expect(repository.native.prepare("SELECT COUNT(*) FROM gmail_draft_operations").pluck().get()).toBe(0);
  });

  it("keeps balance snapshots separate from operations", async () => {
    expect(personalLookupAvailability(personalLiveUsage(repository))).toBe("ready");
    await refreshPersonalApolloBalance(repository, transport(response(credit)));
    expect(personalLookupAvailability(personalLiveUsage(repository))).toBe("ready");
    expect(personalLiveUsage(repository)).toMatchObject({
      searches: 0, requests: 1, enrichments: 0, confirmed: 0, balance: { leadCreditsRemaining: 1 },
    });
  });

  it("requires batch consent, honors the selected bound, reuses verified results, and only hides the row", async () => {
    const wire = transport(response({people:[person, {...person, id:"other-match"}]}), response(credit), response({
      person: {...person, last_name:"Fixture", email:"pat@fixture-labs.example", email_status:"verified"},
      match_confidence:"high",
    }), response(spentCredit));
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst", groups:["peers"], company:"", industries:[], targetRoles:true});
    const saved = await searchPersonalApollo(repository, {id:"batch-search", criteria, scopedGroup:"peers"}, wire);
    const requisition = {requestId:"batch-verify", searches:[saved!.id], group:"peers", max:1};
    const selection = {searchId:saved!.id, personId:person.id, requireVerified:true};
    expect(() => createPersonalLocalDraft(repository, selection)).toThrow("recipient-unverified");
    expect(() => setPersonalResultDismissed(repository, saved!.id, person.id, true)).toThrow("recipient-unverified");
    await expect(verifyPersonalSearchRecipients(repository, {...requisition,max:0},wire)).rejects.toThrow("count-invalid");
    await expect(verifyPersonalSearchRecipients(repository, requisition, wire)).resolves.toEqual({attempted:1, verified:1});
    expect(wire.request).toHaveBeenCalledTimes(4);
    expect(personalVerifiedRecipient(readPersonalApolloDetails(repository, person.id))).toEqual({name:"Pat Fixture",email:"pat@fixture-labs.example"});
    const draftId = createPersonalLocalDraft(repository, selection);
    const before = readPersonalLocalDrafts(repository);
    setPersonalResultDismissed(repository, saved!.id, person.id, true);
    expect(personalResultIsDismissed(repository, person.id)).toBe(true);
    expect(() => createPersonalLocalDraft(repository, selection)).toThrow("recipient-unverified");
    expect(readPersonalLocalDrafts(repository)).toEqual(before);
    setPersonalResultDismissed(repository, saved!.id, person.id, false);
    expect(personalResultIsDismissed(repository, person.id)).toBe(false);
    expect(createPersonalLocalDraft(repository, selection)).toBe(draftId);
    const noEnrichment = transport();
    await expect(verifyPersonalSearchRecipients(repository, requisition, noEnrichment)).rejects.toThrow("in-progress-or-uncertain");
    const cached = await searchPersonalApollo(repository,{id:"cached-search",criteria,scopedGroup:"peers"},transport(response({people:[person]})));
    await expect(verifyPersonalSearchRecipients(repository,{...requisition,requestId:"batch-cached",searches:[cached!.id]},noEnrichment)).resolves.toEqual({attempted:0,verified:0});
    expect(noEnrichment.request).not.toHaveBeenCalled();
  });

  it("verifies six chosen people sequentially with automatic balance evidence and no local quota", async () => {
    const people = Array.from({length:7}, (_,i)=>({...person,id:`sequential-${i}`,first_name:`Fixture${i}`}));
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const available = (used:number) => response({...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:used,left_over:10-used}}});
    const wire = transport(response({people}),available(0),...people.slice(0,6).flatMap((p,i)=>[
      response({person:{...p,last_name:"Example",email:`fixture${i}@fixture-labs.example`,email_status:"verified"}}),available(i+1),
    ]));
    const page = await searchPersonalApollo(repository,{id:"sequential-search",criteria,scopedGroup:"peers"},wire);
    const result = await verifyPersonalSearchRecipients(repository,{requestId:"sequential-run",searches:[page!.id],group:"peers",max:6},wire);
    expect(result).toEqual({attempted:6,verified:6});
    expect(wire.request.mock.calls.filter(([request])=>request.path.endsWith("/match"))).toHaveLength(6);
    expect(personalLiveUsage(repository)).toMatchObject({enrichments:6,confirmed:0,unknown:6,balance:{leadCreditsRemaining:4}});
  });

  it("stops the entire lookup selection when the post-request balance moves by more than one", async () => {
    const initial = response({...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:7,left_over:3}}});
    const wire = transport(response({people:[person,{...person,id:"unused-fixture"}]}), initial,
      response({person:{...person,last_name:"Example",email:"pat@fixture-labs.example",email_status:"verified"}}),response(spentCredit));
    const page = await searchPersonalApollo(repository,request("anomaly-search"),wire);
    const selection={requestId:"anomaly-verify",searches:[page!.id],group:"peers",max:2};
    await expect(verifyPersonalSearchRecipients(repository,selection,wire)).rejects.toThrow("credit-reconciliation-required");
    expect(personalLookupAvailability(personalLiveUsage(repository))).toBe("reconcile");
    expect(readPersonalApolloDetails(repository,person.id)).toBeUndefined();
    await expect(verifyPersonalSearchRecipients(repository,{...selection,requestId:"anomaly-retry"},wire)).rejects.toThrow("preflight-required");
    expect(wire.request).toHaveBeenCalledTimes(4);
  });

  it("uses one Find People request for all five routes, shares the bound fairly, and makes replay and pagination free of lookups", async () => {
    const titles = ["Product Recruiter","Product Analyst","Product Analytics Manager","Director of Product Analytics","Chief Executive Officer"];
    const people = titles.map((title,i)=>({...person,id:`one-click-${i}`,first_name:`Fiction${i}`,title}));
    const extra = {...person,id:"one-click-peer-alias",title:"Technical Product Analyst"};
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:[...RECIPIENT_BUCKETS],company:"",companies:["fixture-labs.example"],industries:[],targetRoles:true});
    const balance = (used:number) => response({...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:used,left_over:10-used}}});
    const matches = [people[1],people[0],people[2]];
    const wire = transport(...Array.from({length:5},()=>response({people:[...people,extra],total_entries:30})), balance(0),
      ...matches.flatMap((p,i)=>[response({person:{...p,last_name:"Example",email:`verified-${i}@fixture-labs.example`,email_status:"verified"}}),balance(i+1)]),
      response({people:[],total_entries:30}));
    const request = {requestId:"one-click-all-groups",criteria,target:3};
    const inFlight = findPersonalPeople(repository,request,wire);
    await expect(findPersonalPeople(repository,request,wire)).resolves.toMatchObject({status:"personal-apollo-search-in-progress"});
    const run = await inFlight;
    expect(run).toMatchObject({errors:{}});
    expect(run.status).toBeUndefined();
    const pages = run.searches.map(id=>readPersonalSearch(repository,id)!);
    expect(pages.map(page=>page.matches.map(match=>match.bucket))).toEqual([
      ["recruiters"],["peers","peers"],["managers"],["executives"],["ceos"],
    ]);
    const project = personalDraftableSearchRecipient(repository);
    expect(pages.flatMap(page=>page.matches.map(match=>project(page,match)).filter(Boolean))).toHaveLength(3);
    expect(wire.request.mock.calls.filter(([r])=>r.path.endsWith("/match")).map(([r])=>r.body)).toEqual(matches.map(p=>expect.objectContaining({id:p.id})));
    expect(wire.request.mock.calls.slice(0,5).every(([r])=>JSON.stringify(r.body).includes('"contact_email_status":["verified"]'))).toBe(true);
    await expect(findPersonalPeople(repository,request,wire)).resolves.toEqual(run);
    await expect(findPersonalPeople(repository,{...request,target:4},wire)).rejects.toThrow("request-conflict");
    expect(wire.request).toHaveBeenCalledTimes(12);
    await searchPersonalApollo(repository,{id:"one-click-next-free",previous:pages[1].id},wire);
    expect(wire.request).toHaveBeenCalledTimes(13);
    expect(personalLiveUsage(repository).enrichments).toBe(3);
  });

  it("handles no matches and fills a target from cached identities without provider requests", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const wire = transport(response({people:[]}));
    const empty = await findPersonalPeople(repository,{requestId:"one-click-empty",criteria,target:3},wire);
    expect(readPersonalSearch(repository,empty.searches[0])?.matches).toEqual([]);
    expect(empty).toMatchObject({selected:[],status:"personal-apollo-no-people-matched"});
    expect(wire.request).toHaveBeenCalledTimes(1);

    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","true");
    const rehearsed = await findPersonalPeople(repository,{requestId:"one-click-rehearsal",criteria,target:3});
    const page = readPersonalSearch(repository,rehearsed.searches[0])!;
    expect(personalDraftableSearchRecipient(repository)(page,page.matches[0])).toMatchObject({email:"riley@research.example"});
    const cacheWire = transport();
    const cached = await findPersonalPeople(repository,{requestId:"one-click-reuse",criteria:{...criteria,companies:["research.example"]},target:1},cacheWire);
    expect(cached.status).toBeUndefined();
    expect(cached.selected).toHaveLength(1);
    const cachedPage = readPersonalSearch(repository,cached.selected![0].searchId)!;
    expect(personalDraftableSearchRecipient(repository)(cachedPage,cachedPage.matches[0])?.email).toBe("riley@research.example");
    expect(createPersonalLocalDraft(repository,{searchId:cachedPage.id,personId:"personal-mock-product",requireVerified:true})).toBe("zz-import:apollo:personal-mock-product");
    expect(cacheWire.request).not.toHaveBeenCalled();
  });

  it("describes observed evidence without claiming a recruiter owns a job or a leader's scope", () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers","recruiters","managers"],
      company:"",companies:["Fixture Labs"],industries:[],targetRoles:true});
    const employer = { name: "Fixture Labs", domain: "fixture-labs.example" };
    expect(personalMatchReason(criteria, "peers", "Product Analyst", employer))
      .toBe("Reported title matches Product Analyst. Reported employer matches your company filter.");
    expect(personalMatchReason(criteria, "peers", "Senior Product Analyst", employer)).toMatch(/seniority variant/);
    expect(personalMatchReason(criteria, "recruiters", "Product Recruiter", employer)).toMatch(/Hiring ownership is unknown/);
    expect(personalMatchReason(criteria, "managers", "Product Analytics Manager", employer)).toMatch(/scope are unknown/);
  });

  it("prepares distinct eligible drafts from the selected run without rewriting saved copy", async () => {
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","true");
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers","recruiters","managers"],
      company:"",industries:[],targetRoles:true});
    const runId = "batch-review-fixture";
    const run = await findPersonalPeople(repository,{requestId:runId,criteria,target:3});
    const contacts = run.selected!;
    expect(contacts).toHaveLength(3);
    const [first, second, third] = contacts;
    setPersonalResultDismissed(repository, third.searchId, third.personId, true);
    const ids = [first.personId, first.personId, second.personId, third.personId, "different-search"];
    expect(preparePersonalDrafts(repository, runId, [second.personId], first.bucket))
      .toMatchObject({candidateIds:[],created:0,unavailable:1});
    expect(preparePersonalDrafts(repository, runId, ids, "all"))
      .toMatchObject({candidateIds:expect.arrayContaining(contacts.slice(0,2).map(contact => `zz-import:apollo:${contact.personId}`)),created:2,unavailable:2});
    const [draft] = personalLocalDraftReviews(repository);
    const edit = {subject:"A saved subject",body:draft.review.body};
    savePersonalDraftEdit(repository,{candidateId:draft.review.candidateId,snapshotId:draft.review.snapshotId,edit});
    expect(preparePersonalDrafts(repository, runId, ids, "all")).toMatchObject({created:0,unavailable:2});
    expect(personalLocalDraftReviews(repository)).toHaveLength(2);
    expect(personalLocalDraftReviews(repository)[0].review).toMatchObject({recipientEmail:draft.review.recipientEmail,personalSavedEdit:edit});
  });

  it("leaves room to consider a selected recruiter despite a full cache of peers", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","true");
    const seeded = await findPersonalPeople(repository, {requestId:"peer-filled-cache",criteria,target:1});
    expect(seeded.selected?.map(item=>item.bucket)).toEqual(["peers"]);
    const recruiter = {...person, id:"new-recruiter", title:"Product Recruiter", organization:{...person.organization, industry:"Software"}};
    const wire = transport(response({people:[recruiter]}), response(credit),
      response({person:{...recruiter,last_name:"Example",email:"pat@fixture-labs.example",email_status:"verified"}}), response(spentCredit));
    const run = await findPersonalPeople(repository, {requestId:"recruiter-considered",criteria:{...criteria,groups:["peers","recruiters"]},target:1},wire);
    expect(run.selected?.map(item=>item.bucket)).toEqual(["recruiters"]);
    expect(wire.request.mock.calls.map(([req])=>req.path)).toEqual([
      "/api/v1/mixed_people/api_search", "/api/v1/usage_stats/credit_usage_stats", "/api/v1/people/match", "/api/v1/usage_stats/credit_usage_stats",
    ]);
    const emptyRecruiters = transport(response({people:[]}));
    const freshCriteria = {...criteria,groups:["peers","managers"] as typeof criteria.groups};
    const fallback = await findPersonalPeople(repository, {requestId:"manager-cache-fallback",criteria:freshCriteria,target:1},emptyRecruiters);
    expect(fallback.selected?.map(item=>item.bucket)).toEqual(["peers"]);
    expect(fallback.status).toBeUndefined();
    expect(emptyRecruiters.request).toHaveBeenCalledTimes(1);
  });

  it("uses the verified recruiter’s selected search goal and preserves the stored draft across profile changes", async () => {
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","true");
    vi.stubEnv("NETWORKPILOT_PRIVATE_WORKSPACE","true");
    const profile = {...emptyProfile, name:"Casey Example",findJob:true,stage:"early-career" as const,targetRoles:"Data Analyst, Product Analyst"};
    writeProfile(repository.native,0,profile);
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["recruiters"],company:"",industries:[],targetRoles:true});
    const findRunId = "origin-product-search";
    const result = await findPersonalPeople(repository,{requestId:findRunId,criteria,target:1});
    const contact = result.selected![0];
    expect(contact.bucket).toBe("recruiters");
    expect(() => createPersonalLocalDraft(repository,{...contact,findRunId:"forged-find-run",requireVerified:true}))
      .toThrow("personal-apollo-person-not-in-search");
    const candidateId = createPersonalLocalDraft(repository,{...contact,findRunId,requireVerified:true});
    const review = personalLocalDraftReviews(repository)[0].review;
    expect(review.body).toMatch(/Hi Alex,.*Product Analyst roles.*Casey Example/s);
    expect(review.body).not.toContain("Data Analyst");
    const edit = {subject:"A reviewed subject", body:review.body.replace("an early-career applicant should watch for", "a new graduate should watch for")};
    savePersonalDraftEdit(repository,{candidateId,snapshotId:review.snapshotId,edit});
    writeProfile(repository.native,1,{...profile,name:"Changed Profile",targetRoles:"Data Analyst"});
    expect(createPersonalLocalDraft(repository,{...contact,findRunId,requireVerified:true})).toBe(candidateId);
    expect(personalLocalDraftReviews(repository)[0].review).toMatchObject({
      snapshotId:review.snapshotId, recipientEmail:review.recipientEmail, body:review.body, personalSavedEdit:edit,
    });
  });

  it("keeps prior manager draft text and identity when reopening after a copy update", async () => {
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK", "true");
    vi.stubEnv("NETWORKPILOT_PRIVATE_WORKSPACE", "true");
    const profile = { ...emptyProfile, name: "Casey Example", findJob: true, stage: "early-career" as const };
    writeProfile(repository.native, 0, profile);
    const criteria = parsePersonalLiveCriteria({ title: "Product Analyst", groups: ["managers"], company: "", industries: [], targetRoles: true });
    const findRunId = "stored-manager-copy";
    const result = await findPersonalPeople(repository, { requestId: findRunId, criteria, target: 1 });
    const contact = result.selected![0];
    const selection = { ...contact, findRunId, requireVerified: true };
    const candidateId = createPersonalLocalDraft(repository, selection);
    const stored = readPersonalLocalDrafts(repository)[0];
    expect(stored.initialCopy?.body).toContain("which skill you’d recommend sharpening first");
    const prior = { ...stored, initialCopy: { ...stored.initialCopy!,
      body: "Hi Nico,\n\nCould you share what helps someone new to a Product Analyst role contribute early?\n\nThanks,\nCasey Example",
    } };
    repository.native.prepare("UPDATE campaign_settings SET value = ? WHERE key LIKE ?").run(JSON.stringify(prior), "personal.apollo-draft.%");
    const previous = personalLocalDraftReviews(repository)[0].review;
    expect(createPersonalLocalDraft(repository, selection)).toBe(candidateId);
    expect(personalLocalDraftReviews(repository)[0].review).toMatchObject({
      snapshotId: previous.snapshotId, recipientEmail: previous.recipientEmail, body: prior.initialCopy.body,
    });
  });

  it("stops a Find People request on a provider 429 and never retries it on replay", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers","managers"],company:"",industries:[],targetRoles:true});
    const wire = transport(response({people:[person]}),response({people:[{...person,id:"one-click-manager",title:"Product Analytics Manager"}]}),
      response(credit),response({},429,{"retry-after":"120"}),response(credit));
    const request = {requestId:"one-click-limited",criteria,target:3};
    const result = await findPersonalPeople(repository,request,wire);
    expect(result.status).toBe("provider-rate-limited");
    await expect(findPersonalPeople(repository,request,wire)).resolves.toEqual(result);
    expect(wire.request).toHaveBeenCalledTimes(5);
    expect(personalLiveUsage(repository).enrichments).toBe(1);
  });

  it("fills five after unusable lookups on the first page, a confirmed no-match, and a second page", async () => {
    const candidates = Array.from({length:8},(_,i)=>({...person,id:`target-candidate-${i}`,first_name:`Candidate${i}`}));
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const balance = (used:number) => response({...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:used,left_over:10-used}}});
    const enriched = (i:number, verified=true) => response({person:{...candidates[i],last_name:"Example",email:verified?`candidate${i}@fixture-labs.example`:undefined,email_status:verified?"verified":"unavailable"},credits_consumed:1});
    const wire = transport(response({people:candidates.slice(0,4),total_entries:28}),balance(0),
      enriched(0,false),balance(1),response({person:null}),balance(1),enriched(2),balance(2),enriched(3),balance(3),
      response({people:[candidates[2],...candidates.slice(4)],total_entries:28}),balance(3),
      enriched(4),balance(4),enriched(5),balance(5),enriched(6),balance(6));
    const run = await findPersonalPeople(repository,{requestId:"fill-five-candidates",criteria,target:5},wire);
    expect(run.status).toBeUndefined();
    expect(run.selected?.map(candidate=>candidate.personId)).toEqual([2,3,4,5,6].map(i=>candidates[i].id));
    expect(run.searches.map(id=>readPersonalSearch(repository,id)?.page)).toEqual([1,2]);
    expect(wire.request.mock.calls.filter(([r])=>r.path.endsWith("/match"))).toHaveLength(7);
    expect(personalLiveUsage(repository)).toMatchObject({enrichments:7,confirmed:6,requiresReconciliation:false});
  });

  it("returns a partial target and gives up at the shared lookup allowance", async () => {
    const candidates = Array.from({length:5},(_,i)=>({...person,id:`shortfall-candidate-${i}`}));
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const balance = (used:number) => response({...credit,credit_usage_stats:{lead_credit:{limit:10,consumed:used,left_over:10-used}}});
    const wire = transport(response({people:candidates,total_entries:40}),balance(0),
      ...candidates.slice(0,4).flatMap((candidate,i)=>[response({person:{...candidate,last_name:"Example",email:i===0?"one@fixture-labs.example":undefined,email_status:i===0?"verified":"unavailable"},credits_consumed:1}),balance(i+1)]));
    const run = await findPersonalPeople(repository,{requestId:"target-shortfall",criteria,target:2},wire);
    expect(run.selected).toHaveLength(1);
    expect(run.status).toBe("personal-apollo-lookup-allowance-reached");
    expect(run.searches).toHaveLength(1);
    expect(personalLiveUsage(repository).enrichments).toBe(4);
  });

  it("persists only aggregate exclusions when the demo cannot verify every contact at the selected employer", async () => {
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK", "true");
    const criteria = parsePersonalLiveCriteria({ title: "Business Operations Analyst", groups: ["peers"],
      company: "", companies: ["Fictional Cedar College"], industries: [], targetRoles: true });
    const input = { requestId: "demo-posting-shortfall", criteria, target: 3 };
    const result = await findPersonalPeople(repository, input);
    expect(result.excluded).toEqual({ noVerifiedContact: 1, scopeChanged: 1 });
    expect(result.selected?.map(candidate => candidate.personId)).toEqual(["personal-mock-qa-cedar-ready"]);
    const visible = personalDraftableSearchRecipient(repository);
    const search = readPersonalSearch(repository, result.searches[0]);
    expect(search?.matches).toHaveLength(3);
    expect(search?.matches.flatMap(match => visible(search, match)?.email ?? [])).toEqual(["lena@cedar-college.example"]);
    expect(readPersonalFindResult(repository, input.requestId)).toEqual(result);
    expect(personalLiveUsage(repository)).toMatchObject({ requests: 0, confirmed: 0 });
  });

  it("keeps previously verified recipients when Apollo stops and never explores a fourth page", async () => {
    const criteria = parsePersonalLiveCriteria({title:"Product Analyst",groups:["peers"],company:"",industries:[],targetRoles:true});
    const sparse = transport(...Array.from({length:3},()=>response({people:[],total_entries:1000})));
    const limited = await findPersonalPeople(repository,{requestId:"target-page-bound",criteria,target:5},sparse);
    expect(limited).toMatchObject({selected:[],status:"personal-apollo-page-allowance-reached"});
    expect(sparse.request).toHaveBeenCalledTimes(3);

    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","true");
    await findPersonalPeople(repository,{requestId:"target-seed-verified",criteria,target:1});
    vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK","false");
    const denied = transport(response({},403));
    const result = await findPersonalPeople(repository,{requestId:"target-provider-denied",criteria,target:5},denied);
    expect(result.selected).toHaveLength(1);
    expect(result.errors).toEqual({peers:"provider-authorization-failed"});
    expect(denied.request).toHaveBeenCalledTimes(1);
  });
});
