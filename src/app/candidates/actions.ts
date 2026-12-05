"use server";
import {revalidatePath} from "next/cache";
import {runCandidateRefresh} from "@/infrastructure/sqlite/candidate-refresh";
import {parseBucketScope} from "@/domain/recipient-buckets";
import {redirect} from "next/navigation";
import {ScopedDiscoveryReadinessError} from "@/application/candidate-refresh/scoped-readiness";
import {ScopedDiscoveryProviderFailure} from "@/application/candidate-refresh/scoped";
import {reviewCompanyTrust} from "@/application/company-trust";
import {fiveBucketEnabled} from "@/domain/recipient-buckets";
import {resolveManualOutreachDatabaseSelection} from "@/infrastructure/sqlite/manual-outreach-operator";
import {openRuntimeRepository} from "@/infrastructure/sqlite/runtime";
import {createExactCandidateDraft} from "@/infrastructure/sqlite/daily-refresh";
import {recordCandidateDispositionInRepository} from "@/infrastructure/sqlite/candidate-disposition";
import {personalTestbenchEnabled} from "@/infrastructure/sqlite/personal-testbench";
import {savePersonalGoal,removePersonalGoal} from "@/infrastructure/sqlite/personal-discovery-goals";
import {personalLiveEnabled} from "@/infrastructure/sqlite/personal-live-discovery";

const TRUST_DECISIONS = [
  "trusted-operating",
  "disallowed-recruiting-service",
] as const;

export async function createCandidateDraft(formData: FormData) {
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const requestId = String(formData.get("requestId") ?? "").trim();
  createExactCandidateDraft({ candidateId, requestId });
  revalidatePath("/today");
  revalidatePath("/drafts");
  revalidatePath("/candidates");
  redirect(`/drafts/review?candidate=${encodeURIComponent(candidateId)}`);
}

function refreshCandidateDispositionPages() {
  revalidatePath("/candidates");
  revalidatePath("/drafts");
  revalidatePath("/today");
}

function candidateDispositionDestination(formData: FormData, status: string) {
  const nextCandidateId = String(formData.get("nextCandidateId") ?? "").trim();
  const query = new URLSearchParams({ disposition: status });
  const bucket = String(formData.get("bucket") ?? "").trim();
  if (["recruiters", "peers", "managers", "executives", "ceos", "legacy"].includes(bucket))
    query.set("bucket", bucket);
  if (bucket === "peers" && formData.get("earlyCareerOnly") === "true")
    query.set("earlyCareerOnly", "true");
  if (nextCandidateId) query.set("selected", nextCandidateId);
  return `/candidates?${query}`;
}

export async function skipCandidate(formData: FormData) {
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const repository = openRuntimeRepository(
    resolveManualOutreachDatabaseSelection().path,
  );
  try {
    repository.assertRuntimeSchema();
    recordCandidateDispositionInRepository(repository, {
      candidateId,
      disposition: "skip",
      at: new Date(),
    });
  } finally {
    repository.close();
  }
  refreshCandidateDispositionPages();
  redirect(candidateDispositionDestination(formData, "skipped"));
}

export async function permanentlyExcludeCandidate(formData: FormData) {
  if (formData.get("confirmation") !== "do-not-show-again")
    throw new Error("permanent-exclusion-confirmation-required");
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const repository = openRuntimeRepository(
    resolveManualOutreachDatabaseSelection().path,
  );
  try {
    repository.assertRuntimeSchema();
    recordCandidateDispositionInRepository(repository, {
      candidateId,
      disposition: "do-not-show-again",
      at: new Date(),
    });
  } finally {
    repository.close();
  }
  refreshCandidateDispositionPages();
  redirect(candidateDispositionDestination(formData, "excluded"));
}

export async function reviewCandidateCompanyTrust(formData: FormData) {
  if (!fiveBucketEnabled()) throw new Error("five-bucket-disabled");
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const commandId = String(formData.get("commandId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const decision = String(formData.get("decision") ?? "");
  const expectedVersion = Number(formData.get("expectedVersion"));
  const reviewedAt = new Date(String(formData.get("reviewedAt") ?? ""));
  if (!candidateId) throw new Error("company-trust-candidate-required");
  if (!TRUST_DECISIONS.includes(decision as (typeof TRUST_DECISIONS)[number]))
    throw new Error("company-trust-decision-invalid");
  if (!reason || reason.length > 500)
    throw new Error("company-trust-reason-required");
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0)
    throw new Error("company-trust-version-invalid");
  if (!Number.isFinite(reviewedAt.getTime()))
    throw new Error("company-trust-time-invalid");
  const now = Date.now();
  if (
    reviewedAt.getTime() < now - 24 * 60 * 60 * 1000 ||
    reviewedAt.getTime() > now + 5 * 60 * 1000
  )
    throw new Error("company-trust-time-outside-review-window");

  const repository = openRuntimeRepository(
    resolveManualOutreachDatabaseSelection().path,
  );
  try {
    const candidate = repository
      .listImportedCandidates()
      .find((item) => item.id === candidateId);
    if (!candidate) throw new Error("candidate-not-found");
    const companyId = candidate.strategyCompanyMatch?.companyId;
    if (!companyId) throw new Error("company-trust-company-required");
    reviewCompanyTrust(repository, {
      commandId,
      companyId,
      identity: {
        employerDomain: candidate.source.currentOrganization.domain,
        providerNamespace: candidate.source.currentOrganization.providerId
          ? candidate.source.sourceProviderId
          : null,
        providerEmployerId:
          candidate.source.currentOrganization.providerId ?? null,
      },
      expectedVersion,
      resultingTrustState: decision as (typeof TRUST_DECISIONS)[number],
      reason,
      reviewerActor: "local-operator",
      sourceReference: `candidates-ui:${candidate.id}`,
      at: reviewedAt,
    });
  } finally {
    repository.close();
  }
  revalidatePath("/candidates");
  revalidatePath("/today");
  revalidatePath("/drafts");
  revalidatePath("/candidate-review");
}

export async function refreshCandidates(formData:FormData){
  if (personalLiveEnabled()) throw new Error("personal-apollo-search-only-required");
  if(formData.get("confirmation")!=="confirmed")throw new Error("candidate-refresh-confirmation-required");
  const bucket=formData.get("bucket"),scope=typeof bucket==="string"?parseBucketScope({bucket,earlyCareerOnly:formData.get("earlyCareerOnly")==="true"}):undefined,requestId=formData.get("requestId");
  const goalId = String(formData.get("goalId") ?? "");
  const industries = formData.getAll("industry").map(String);
  const simulated = personalTestbenchEnabled();
  let result;
  try{
    const requested=Number(formData.get("requested")??5);
    result=await runCandidateRefresh({allowProvider:formData.get("allowProvider")==="yes",scope,requestId:typeof requestId==="string"?requestId:undefined,requested:scope?requested:undefined,goalId,industries});
  }catch(error){
    if(scope&&error instanceof ScopedDiscoveryReadinessError){
      const query=new URLSearchParams({bucket:scope.bucket,refreshError:error.readiness.reason==="provider-budget-unavailable"?"local-allowance-exhausted":"scoped-readiness-blocked"});
      if(scope.earlyCareerOnly)query.set("earlyCareerOnly","true");
      redirect(`/candidates?${query}`);
    }
    if(scope&&error instanceof Error&&error.message==="scoped-discovery-live-validation-required"){
      const query=new URLSearchParams({bucket:scope.bucket,refreshError:"scoped-provider-validation-required"});
      if(scope.earlyCareerOnly)query.set("earlyCareerOnly","true");
      redirect(`/candidates?${query}`);
    }
    if(scope&&error instanceof ScopedDiscoveryProviderFailure&&["provider-rate-limited","provider-authorization-failed"].includes(error.message)){
      const query=new URLSearchParams({bucket:scope.bucket,refreshError:"provider-limit-unavailable"});
      if(scope.earlyCareerOnly)query.set("earlyCareerOnly","true");
      redirect(`/candidates?${query}`);
    }
    if (scope && simulated && error instanceof Error) {
      const status = error instanceof ScopedDiscoveryProviderFailure
        ? error.accounting.attempts ? "personal-uncertain" : "personal-retry"
        : ["personal-goal-required", "personal-industry-invalid"].includes(error.message) ? "personal-goal-required"
        : error.message === "scoped-refresh-in-progress" ? "personal-in-progress"
        : error.message === "scoped-refresh-request-conflict" ? "personal-request-conflict"
        : error.message === "scoped-refresh-reconciliation-required" ? "personal-uncertain" : null;
      if (status) {
        const query = new URLSearchParams({ bucket: scope.bucket, refreshError: status });
        if (goalId) query.set("goal", goalId);
        if (scope.earlyCareerOnly) query.set("earlyCareerOnly", "true");
        redirect(`/candidates?${query}`);
      }
    }
    throw error;
  }
  revalidatePath("/candidates");
  revalidatePath("/today");
  const query=new URLSearchParams({
    added:String(result.added??result.qualifiedCandidatesAdded),
    professional:String(result.professionalCandidatesAdded),
    recruiter:String(result.recruiterCandidatesAdded),
    companies:String(result.companiesAdded),
    attempts:String(result.enrichmentCreditsUsed),
    held:String(result.accountedOrHeldCredits??result.enrichmentCreditsUsed),
  });
  if(result.confirmedCredits!==undefined&&result.confirmedCredits!==null)query.set("confirmed",String(result.confirmedCredits));
  if(result.hasUnknownConsumption)query.set("unknown","true");
  if(result.rejectionReasons&&Object.keys(result.rejectionReasons).length)query.set("reasons",JSON.stringify(result.rejectionReasons));
  if(result.requested!==undefined)query.set("requested",String(result.requested));
  if(result.searchedCandidates!==undefined)query.set("searched",String(result.searchedCandidates));
  if(result.enrichedCandidates!==undefined)query.set("enriched",String(result.enrichedCandidates));
  if(result.rejectedCandidates!==undefined)query.set("rejected",String(result.rejectedCandidates));
  query.set("qualified",String(result.qualifiedCandidatesAdded));
  if(result.shortfallCode)query.set("shortfallCode",result.shortfallCode);
  if(scope){query.set("bucket",scope.bucket);if(scope.earlyCareerOnly)query.set("earlyCareerOnly","true");}
  if (goalId && simulated) {
    query.set("goal", goalId);
    if (industries.length) query.set("industries", industries.join(","));
  }
  redirect(`/candidates?${query}`);
}

export async function updatePersonalDiscoveryGoal(formData: FormData) {
  if (!personalTestbenchEnabled() && !personalLiveEnabled()) throw new Error("personal-discovery-mode-required");
  const bucket = formData.get("bucket") === "recruiters" ? "recruiters" : "peers";
  const query = new URLSearchParams({ bucket, findMore: "true" });
  if (bucket === "peers" && formData.get("earlyCareerOnly") === "true")
    query.set("earlyCareerOnly", "true");
  const repository = openRuntimeRepository(resolveManualOutreachDatabaseSelection().path);
  try {
    if (formData.get("intent") === "remove") {
      removePersonalGoal(repository, String(formData.get("goalId") ?? ""), new Date());
    } else {
      const goal = savePersonalGoal(repository, {
        role: String(formData.get("role") ?? ""),
        companyDomain: String(formData.get("companyDomain") ?? ""),
        at: new Date(),
      });
      query.set("goal", goal.id);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (!["personal-goal-domain-invalid", "personal-goal-role-invalid", "personal-goal-limit", "personal-goal-keep-one"].includes(reason))
      throw error;
    query.set("goalError", reason);
  } finally {
    repository.close();
  }
  revalidatePath("/candidates");
  redirect(`/candidates?${query}`);
}
