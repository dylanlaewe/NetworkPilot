import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "../../../docs/fixtures/personal-review-handoff.json";
import { approvedSnapshot, prepareEditedDraft } from "@/application/command-center-drafts";
import { emptyProfile } from "@/application/personal-profile/profile";
import { matchReviewApplication } from "@/application/personal-profile/review-handoff";
import { parsePersonalLiveCriteria, personalMatchReason } from "@/domain/candidates/personal-live-search";
import type { ApolloHttpTransport } from "@/infrastructure/providers/apollo/types";
import { writeProfile } from "../personal/profile-storage";
import { SqliteSimulationRepository } from "./database";
import {
  createPersonalLocalDraft, findPersonalPeople, personalDraftableSearchRecipient, personalLiveUsage,
  personalLocalDraftReviews, readPersonalSearch, savePersonalDraftEdit,
} from "./personal-live-discovery";
import { migrateTestDatabase } from "./test-migrations";

const { target } = fixture;
const verified = {
  id: "fictional-cedar-recruiter", first_name: "Lane", last_name_obfuscated: "F***",
  title: "Product Recruiter", has_email: true,
  organization: { name: target.employer, primary_domain: target.employerDomain },
};
const balance = (consumed: number) => ({
  current_credit_cycle: { start_date: "2026-01-01T00:00:00Z", end_date: "2099-01-01T00:00:00Z" },
  credit_usage_stats: { lead_credit: { limit: 10, consumed, left_over: 10 - consumed } },
});
const approvedAt = new Date("2026-12-07T17:00:00Z");
let repository: SqliteSimulationRepository;
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "np-review-handoff-"));
  const history = new SqliteSimulationRepository(join(directory, "history.sqlite"));
  try { migrateTestDatabase(history); } finally { history.close(); }
  vi.stubEnv("NETWORKPILOT_PERSONAL_HISTORY_DATABASE", join(directory, "history.sqlite"));
  vi.stubEnv("NETWORKPILOT_PERSONAL_APOLLO_ENABLED", "true");
  vi.stubEnv("NETWORKPILOT_PERSONAL_APOLLO_KEY", "fictional-test-key");
  vi.stubEnv("NETWORKPILOT_FIVE_BUCKET_ENABLED", "true");
  vi.stubEnv("NETWORKPILOT_PRIVATE_WORKSPACE", "true");
  vi.stubEnv("NETWORKPILOT_PERSONAL_MOCK", undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("offline test must not fetch"); }));
  repository = new SqliteSimulationRepository(":memory:");
  migrateTestDatabase(repository);
});

afterEach(() => {
  repository.close();
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Personal to Career Outreach Bot dry run", () => {
  it.each([1, null])("builds the fictional handoff and reports exact or unknown usage (%s)", async exactCredit => {
    const pathCalls: string[] = [];
    let checks = 0;
    const transport: ApolloHttpTransport = { async request({ path }) {
      pathCalls.push(path);
      let payload: unknown;
      switch (path) {
        case "/api/v1/mixed_people/api_search":
          payload = { people: [verified, verified, { ...verified, id: "fictional-wrong-role", title: "Sales Recruiter" },
            { ...verified, id: "fictional-wrong-employer", organization: { name: "Other Fixture", primary_domain: "other.example" } }] };
          break;
        case "/api/v1/usage_stats/credit_usage_stats":
          payload = balance(checks++);
          break;
        case "/api/v1/people/match":
          payload = { person: { ...verified, last_name: "Fixture", email: fixture.contact.workEmail, email_status: "verified" },
            ...(exactCredit === null ? {} : { credits_consumed: exactCredit }) };
          break;
        default:
          throw new Error("unexpected fixture operation");
      }
      return { status: 200, headers: {}, body: JSON.stringify(payload) };
    } };

    writeProfile(repository.native, 0, { ...emptyProfile, name: "Casey Fixture", findJob: true, stage: "early-career" });
    const criteria = parsePersonalLiveCriteria({
      title: target.role, groups: ["recruiters"], company: "", companies: [target.employerDomain], industries: [], targetRoles: true,
    });
    const started = performance.now();
    const requestId = "fictional-review-handoff";
    const run = await findPersonalPeople(repository, { requestId, criteria, target: 2 }, transport);
    const elapsedMs = Math.round(performance.now() - started);
    expect(run.errors).toEqual({});
    expect(run.selected).toHaveLength(1);
    const [recipient] = run.selected!;
    const page = readPersonalSearch(repository, recipient.searchId)!;
    expect(page.matches).toHaveLength(1);
    expect(page.matches[0].record.providerRecordId).toBe(verified.id);
    expect(page.exclusions["Outside selected title, group, or company"]).toBe(2);
    const contact = personalDraftableSearchRecipient(repository)(page, page.matches[0]);
    expect(contact).not.toBeNull();
    const source = contact!.source;

    const candidateId = createPersonalLocalDraft(repository, { ...recipient, findRunId: requestId, requireVerified: true });
    const [draft] = personalLocalDraftReviews(repository);
    expect(draft.review.blockedReason).toBeNull();
    expect(draft.review.personalDraftChoice?.targetRole).toBe(target.role);
    expect(draft.review.subject).toBe("Product Analyst roles at Fictional Cedar Works");
    expect(draft.review.body).toBe(fixture.draft.body);
    const edit = { subject: "A question about Product Analyst roles", body: draft.review.body, continueWithoutAttachment: true };
    savePersonalDraftEdit(repository, { candidateId, snapshotId: draft.review.snapshotId, expectedRevision: "", edit });
    const reopened = personalLocalDraftReviews(repository)[0].review;
    expect(reopened.personalSavedEdit).toEqual(edit);
    const snapshot = approvedSnapshot(prepareEditedDraft(reopened, reopened.personalSavedEdit!), approvedAt,
      undefined, "continue-without-attachment");
    const packet = {
      version: fixture.version,
      mode: "fictional",
      purpose: "review-only",
      target,
      contact: {
        bucket: recipient.bucket,
        name: snapshot.recipientDisplayName,
        title: snapshot.professionalTitle,
        workEmail: snapshot.recipientProfessionalEmail,
        verification: "fixture-verified-employer-domain",
        matchReason: personalMatchReason(criteria, recipient.bucket, source.currentTitle, source.currentOrganization),
        evidenceFields: [source.fieldProvenance.currentTitle.sourceField, source.fieldProvenance.currentOrganization.sourceField,
          source.fieldProvenance.email.sourceField],
      },
      draft: { state: "fictional-wording-review-complete", subject: snapshot.subject, body: snapshot.body, attachment: "none" },
    };
    expect(packet).toEqual(fixture);
    expect(matchReviewApplication(packet.target, [target])).toBe(target);
    expect(snapshot.resumeAttachment).toBeUndefined();
    expect(repository.native.prepare("SELECT count(*) FROM gmail_draft_operations").pluck().get()).toBe(0);
    expect(fetch).not.toHaveBeenCalled();

    const usage = personalLiveUsage(repository);
    expect(pathCalls).toEqual([
      "/api/v1/mixed_people/api_search", "/api/v1/usage_stats/credit_usage_stats", "/api/v1/people/match",
      "/api/v1/usage_stats/credit_usage_stats",
    ]);
    expect(usage).toMatchObject({
      searches: 1, requests: 4, enrichments: 1, confirmed: exactCredit ?? 0,
      unknown: exactCredit === null ? 1 : 0, requiresReconciliation: false,
    });
    expect(usage.rows.find(row => row.operation === "enrichment")).toMatchObject({
      credits: exactCredit, accountLeadCreditDelta: 1, creditBasis: exactCredit === null ? "unknown" : "observed",
    });
    expect(elapsedMs).toBeGreaterThanOrEqual(0);
    if (process.env.NETWORKPILOT_REPORT_REVIEW_FIXTURE === "1") {
      console.log(JSON.stringify({
        mode: "fictional", scope: "fresh-search-through-verified-result",
        uniqueRoleRelevantVerified: run.selected!.length, elapsedMs, searchRequests: usage.searches,
        providerFixtureRequests: usage.requests, enrichmentAttempts: usage.enrichments,
        confirmedFixtureCredits: usage.confirmed, unknownCreditAttempts: usage.unknown, realProviderRequests: 0,
      }));
    }
  });

  it("uses exact receipt and employer/source scope, and rejects disagreement", () => {
    const differentReceipt = { ...target, receiptId: "APP-0190" };
    const differentEmployer = { ...target, employerDomain: "other.example" };
    const differentNamespace = { ...target, source: "another-tracker" };
    const candidates = [differentReceipt, differentEmployer, differentNamespace, target];
    expect(matchReviewApplication(target, candidates)).toBe(target);
    expect(matchReviewApplication({ ...target, receiptId: "app-0182" }, candidates)).toBeUndefined();
    expect(matchReviewApplication({ ...target, receiptId: "" }, candidates)).toBeUndefined();
    expect(matchReviewApplication({ ...target, receiptId: " " }, candidates)).toBeUndefined();
    expect(matchReviewApplication({ ...target, requisitionId: "PA-041" }, candidates)).toBeUndefined();
    expect(matchReviewApplication({ ...target, role: "Analyst" }, candidates)).toBeUndefined();
    expect(matchReviewApplication(target, [target, { ...target, requisitionId: "PA-0042" }])).toBeUndefined();
    expect(matchReviewApplication({ ...target, role: " product   analyst " }, candidates)).toBe(target);
  });

  it("allows a unique exact requisition or receipt and refuses a requisition-only ambiguity", () => {
    const { employerDomain, source, role, requisitionId, receiptId } = target;
    expect(matchReviewApplication({ employerDomain, source, role, receiptId }, [target])).toBe(target);
    const requisition = { employerDomain, source, role, requisitionId };
    expect(matchReviewApplication(requisition, [target])).toBe(target);
    expect(matchReviewApplication(requisition, [target, { ...target, receiptId: "APP-0183" }])).toBeUndefined();
    expect(matchReviewApplication(requisition, [])).toBeUndefined();
  });
});
