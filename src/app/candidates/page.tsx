import { requireOwner } from "@/infrastructure/personal/owner-request";
import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { aiSearchSetup } from "@/infrastructure/personal/ai-search";
import { NetworkCommandShell } from "@/app/network-command-shell";
import { loadDailyCommandCenter } from "@/infrastructure/sqlite/daily-command-center";
import { CandidateRefreshControl } from "./refresh-control";
import { CandidatesWorkspace } from "./candidates-workspace";
import { candidateWorkspaceRouteKey } from "./workspace-route";
import {
  fiveBucketEnabled,
  RECIPIENT_BUCKETS,
  type RecipientBucket,
} from "@/domain/recipient-buckets";
import type {
  BucketSelection,
  RecipientBucketCounts,
} from "@/app/recipient-bucket-navigation";
import { readApolloConfig } from "@/infrastructure/providers/apollo/config";
import {loadBucketReserveMetricsForScopes} from "@/infrastructure/sqlite/bucket-reserve";
import {loadScopedDiscoveryReadiness} from "@/infrastructure/sqlite/candidate-refresh";
import {migrationRequiredView} from "@/app/migration-required";
import { candidateHealthStatus } from "./sourcing-status";
import {openRuntimeRepository} from "@/infrastructure/sqlite/runtime";
import {resolveManualOutreachDatabaseSelection} from "@/infrastructure/sqlite/manual-outreach-operator";
import {loadSourcingUsage} from "@/infrastructure/sqlite/sourcing-limits";
import {personalTestbenchEnabled} from "@/infrastructure/sqlite/personal-testbench";
import {listPersonalGoals} from "@/infrastructure/sqlite/personal-discovery-goals";
import {assessPersonalGoal,PERSONAL_ENRICHMENT_CAP,PERSONAL_FIXTURE_INDUSTRIES} from "@/domain/candidates/personal-discovery";
import {availablePersonalSearches, latestPersonalFindId, personalLiveEnabled, personalLiveApolloConfigured, personalSearchGroups, readPersonalFindResult, readPersonalSearch, readPersonalLocalDrafts, personalCandidateId, personalDraftableSearchRecipient} from "@/infrastructure/sqlite/personal-live-discovery";
import {TARGET_COMPANIES} from "@/domain/targeting";
import {PersonalLiveSearchForm} from "./personal-live-search-form";
import {personalApolloStatus} from "@/app/personal-apollo-status";
import {LiveApolloResults} from "./live-apollo-results";
import {personalIndustryLabel} from "@/domain/candidates/personal-industries";
import {PersonalFindShortfall} from "./personal-find-shortfall";
import type { CandidateSourceRecord } from "@/domain/candidates/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Candidates" };

async function renderCandidatesPage({
  searchParams,
}: {
  searchParams: Promise<{
    selected?: string;
    filters?: string;
    added?: string;
    searched?: string;
    enriched?: string;
    qualified?: string;
    rejected?: string;
    professional?: string;
    recruiter?: string;
    companies?: string;
    attempts?: string;
    confirmed?: string;
    held?: string;
    unknown?: string;
    reasons?: string;
    requested?: string;
    shortfallCode?: string;
    refreshError?: string;
    bucket?: string;
    earlyCareerOnly?: string;
    findMore?: string;
    disposition?: string;
    goal?: string;
    goalError?: string;
    industries?: string;
    liveSearch?: string | string[];
    groupError?: string | string[];
    apolloStatus?: string;
    findRun?: string;
    prepareStatus?: string;
  }>;
}) {
  const testbench = personalTestbenchEnabled(),
    live = personalLiveEnabled(),
    data = loadDailyCommandCenter(),
    params = await searchParams,
    bucketEnabled = fiveBucketEnabled(),
    requestedBucket = params.bucket ?? "all",
    selectedBucket: BucketSelection =
      requestedBucket === "legacy" ||
      requestedBucket === "all" ||
      RECIPIENT_BUCKETS.includes(
        requestedBucket as (typeof RECIPIENT_BUCKETS)[number],
      )
        ? (requestedBucket as BucketSelection)
        : "all",
    earlyCareerOnly =
      selectedBucket === "peers" && params.earlyCareerOnly === "true",
    classifiedRows=data.reserve.filter((row)=>row.recipientBucket?.bucket),
    counts = Object.fromEntries(
      RECIPIENT_BUCKETS.map((bucket) => [
        bucket,
        classifiedRows.filter((row) => row.recipientBucket?.bucket === bucket)
          .length,
      ]),
    ) as RecipientBucketCounts,
    legacyCount = data.reserve.filter(
      (row) => !row.recipientBucket?.bucket,
    ).length;
  if (earlyCareerOnly)
    counts.peers = data.reserve.filter(
      (row) =>
        row.recipientBucket?.bucket === "peers" &&
        row.recipientBucket.earlyCareer,
    ).length;
  const scopedBucket =
      selectedBucket !== "all" && selectedBucket !== "legacy"
        ? selectedBucket
        : undefined,
    scopeRows = scopedBucket
      ? data.reserve.filter(
          (row) =>
            row.recipientBucket?.bucket === scopedBucket &&
            (!earlyCareerOnly || row.recipientBucket.earlyCareer),
        )
      : selectedBucket === "legacy"
        ? []
        : classifiedRows,
    scopedAvailable = scopeRows.filter(
      (row) =>
        row.stage === "qualified-available" &&
        (!bucketEnabled || row.recipientBucket?.reviewState === "accepted"),
    ),
    allMetrics=bucketEnabled?loadBucketReserveMetricsForScopes([...RECIPIENT_BUCKETS.map((bucket)=>({bucket})),{bucket:"peers",earlyCareerOnly:true}]):null,
    metrics=bucketEnabled&&scopedBucket?(earlyCareerOnly?allMetrics?.byScope["peers:early-career"]??null:allMetrics?.byBucket[scopedBucket]??null):null,
    sourcingReadiness=!live&&bucketEnabled&&scopedBucket?loadScopedDiscoveryReadiness({bucket:scopedBucket,...earlyCareerOnly?{earlyCareerOnly:true}:{}},new Date(),testbench||undefined):undefined,
    showResult = params.added !== undefined;
  const refreshRequestId = crypto.randomUUID(),
    apolloConfig = readApolloConfig(process.env),
    operationalRepository=openRuntimeRepository(resolveManualOutreachDatabaseSelection().path,{readonly:true});
  let sourcingUsage:ReturnType<typeof loadSourcingUsage>;
  let aiSetup: ReturnType<typeof aiSearchSetup> | undefined;
  let profileRoles: string[] = [];
  let goals: ReturnType<typeof listPersonalGoals> | undefined;
  let liveSearch: ReturnType<typeof readPersonalSearch>;
  const searchesByGroup: Partial<Record<RecipientBucket, NonNullable<typeof liveSearch>>> = {};
  const groupErrors: Partial<Record<RecipientBucket, string>> = {};
  const requestedSearches = [params.liveSearch ?? []].flat().slice(0, 8);
  for (const value of [params.groupError ?? []].flat()) {
    const [group, code] = value.split(":", 2);
    const bucket = RECIPIENT_BUCKETS.find(item => item === group);
    if (bucket && code) groupErrors[bucket] = code;
  }
  const drafted = new Set<string>();
  const personDetails = new Map<string, {name:string;email:string;dismissed:boolean;title:string;company:string;source:CandidateSourceRecord}>();
  let findRun: ReturnType<typeof readPersonalFindResult>;
  let findRunId: string | undefined;
  let selectedContacts: Array<{search:NonNullable<typeof liveSearch>;personId:string;bucket:RecipientBucket}> | undefined;
  const sources = new Map<string, ReturnType<typeof operationalRepository.listImportedCandidates>[number]["source"]>();
  try {
    sourcingUsage=loadSourcingUsage(operationalRepository,apolloConfig);
    if (privateWorkspaceEnabled()) {
      await requireOwner();
      const profile = readProfile(operationalRepository.native);
      profileRoles = (profile?.fields.targetRoles ?? "").split(/[,;\n]/).map(role => role.trim()).filter(Boolean).slice(0, 12);
      if (selectedBucket === "all") aiSetup = aiSearchSetup(profile);
    }
    if (testbench || live) {
      goals = listPersonalGoals(operationalRepository);
      for (const candidate of operationalRepository.listImportedCandidates()) sources.set(candidate.id, candidate.source);
    }
    if (live) {
      findRunId = params.findRun ?? (!requestedSearches.length ? latestPersonalFindId(operationalRepository) ?? undefined : undefined);
      findRun = readPersonalFindResult(operationalRepository,findRunId);
      const searches = findRun?.target ? findRun.searches.flatMap(id=>readPersonalSearch(operationalRepository,id) ?? []) :
        Object.keys(groupErrors).length && !requestedSearches.length ? [] : availablePersonalSearches(operationalRepository, requestedSearches);
      Object.assign(groupErrors,findRun?.errors);
      for (const search of searches) for (const group of personalSearchGroups(search)) {
        if (!groupErrors[group] && (findRun?.target || requestedSearches.length || search.matches.some(match => (match.bucket ?? search.bucket) === group))) searchesByGroup[group] = search;
      }
      liveSearch = (scopedBucket ? searchesByGroup[scopedBucket] : undefined) ?? searches.at(-1);
      for (const draft of readPersonalLocalDrafts(operationalRepository)) drafted.add(personalCandidateId(draft.record.providerRecordId));
      if (findRun?.selected) {
        selectedContacts = [];
      }
      if (findRun?.selected?.length && selectedContacts) {
        const projectRecipient = personalDraftableSearchRecipient(operationalRepository);
        const verifiedEmails = new Set<string>();
        for (const {searchId,personId,bucket} of findRun.selected) {
          const search = readPersonalSearch(operationalRepository,searchId);
          const match = search?.matches.find(entry=>entry.record.providerRecordId===personId);
          if (!search || !match) continue;
          const contact = projectRecipient(search,match);
          if (!contact || verifiedEmails.has(contact.email.toLowerCase())) continue;
          verifiedEmails.add(contact.email.toLowerCase());
          personDetails.set(`${searchId}:${personId}`,contact);
          selectedContacts.push({search,personId,bucket});
        }
      } else if (!selectedContacts && searches.some(search=>search.matches.length)) {
        const projectRecipient = personalDraftableSearchRecipient(operationalRepository);
        for (const search of searches) for (const match of search.matches) {
          const verified = projectRecipient(search,match);
          if (verified) personDetails.set(`${search.id}:${match.record.providerRecordId}`,verified);
        }
      }
    }
  } finally {operationalRepository.close();}
  const goal = liveSearch?.goal ?? goals?.find(goal => goal.id === params.goal) ?? goals?.[0];
  const industries = liveSearch?.industries ?? PERSONAL_FIXTURE_INDUSTRIES.filter(industry => params.industries?.split(",").includes(industry));
  const workspaceCandidates = data.reserve.map((candidate) => ({
    ...candidate,
    ...(goal && (candidate.recipientBucket?.bucket === "peers" || candidate.recipientBucket?.bucket === "recruiters") && sources.has(candidate.id)
      ? { goalEvidence: assessPersonalGoal(goal, candidate.recipientBucket.bucket, sources.get(candidate.id)!, industries) } : {}),
    draftRequestId: `candidate-draft-ui:${crypto.randomUUID()}`,
    ...(candidate.employerTrust?.state === "unverified" && candidate.companyId
      ? {
          companyTrustReview: {
            commandId: `company-trust-ui:${crypto.randomUUID()}`,
            reviewedAt: new Date().toISOString(),
          },
        }
      : {}),
  })).sort((left, right) => {
    const rank = (candidate: typeof left) => candidate.goalEvidence && "rank" in candidate.goalEvidence ? candidate.goalEvidence.rank : 0;
    return rank(right) - rank(left);
  });
  const actionableCapacity =
    allMetrics?.actionableCapacity ?? scopedAvailable.length;
  const health = candidateHealthStatus({
    actionableCapacity,
    enabled: data.safety.apolloEnabled,
    ready: data.safety.apolloReady,
    exposure: data.safety.apolloExposure,
    maximumPerDay: sourcingUsage.dailyAllowance,
  });
  const liveSearchIds = [...new Set(Object.values(searchesByGroup).map(search => search.id))];
  const retainedSearchIds = scopedBucket ? liveSearchIds : [];
  const searchInitial = findRun?.criteria ?? liveSearch?.criteria ?? (liveSearch?.goal ? {titles:[liveSearch.goal.role],groups:[liveSearch.bucket],company:liveSearch.goal.companyDomain,industries:liveSearch.industries} : live && (profileRoles.length || goal) ? {
    titles:profileRoles.length && !params.goal ? profileRoles : goal ? [goal.role] : [],
    groups:scopedBucket ? [scopedBucket] : [...RECIPIENT_BUCKETS],
    company:profileRoles.length && !params.goal ? "" : goal?.companyDomain ?? "",
    industries,
  } : undefined);
  const companyChoices = TARGET_COMPANIES.filter(company => company.enabled).map(company => company.canonicalName);
  const liveCounts = Object.fromEntries(RECIPIENT_BUCKETS.map(bucket => [bucket, new Set([
    ...(selectedContacts ? selectedContacts.filter(entry=>entry.bucket===bucket && !personDetails.get(`${entry.search.id}:${entry.personId}`)?.dismissed)
      .map(entry=>personalCandidateId(entry.personId)) : (searchesByGroup[bucket]?.matches ?? []).filter(match => {
      const details = personDetails.get(`${searchesByGroup[bucket]?.id}:${match.record.providerRecordId}`);
      return (match.bucket ?? searchesByGroup[bucket]?.bucket) === bucket && details && !details.dismissed;
    })
      .map(match => personalCandidateId(match.record.providerRecordId))),
  ]).size])) as RecipientBucketCounts;
  const refresh = live ? <PersonalLiveSearchForm key={
    `${selectedBucket}:${findRunId ?? liveSearch?.id ?? "fresh"}:${params.apolloStatus ?? ""}`
  } initial={searchInitial} bucket={scopedBucket} available={personalLiveApolloConfigured()} retained={retainedSearchIds} requestId={refreshRequestId} companies={companyChoices}
    target={findRun?.target} aiSetup={aiSetup} rehearsal={process.env.NETWORKPILOT_PERSONAL_MOCK === "true"} postingEnabled={privateWorkspaceEnabled()}
    industryLabels={Object.fromEntries((searchInitial?.industries ?? []).map(value => [value,personalIndustryLabel(value)]))} /> : (
    <CandidateRefreshControl
      available={metrics?.actionableCapacity??allMetrics?.actionableCapacity??scopedAvailable.length}
      totalReserve={metrics?.totalReserve??scopeRows.length}
      exposure={sourcingUsage.accountedOrHeldExposure}
      maximumPerBatch={testbench ? Math.min(PERSONAL_ENRICHMENT_CAP, sourcingUsage.maximumPerRun) : sourcingUsage.maximumPerRun}
      maximumPerDay={sourcingUsage.dailyAllowance}
      fiveBucketEnabled={bucketEnabled}
      bucket={scopedBucket}
      earlyCareerOnly={earlyCareerOnly}
      legacyView={bucketEnabled && selectedBucket === "legacy"}
      requestId={bucketEnabled && scopedBucket ? refreshRequestId : undefined}
      readiness={sourcingReadiness}
      simulated={testbench}
      open={params.findMore === "true"}
      goals={goals}
      initialGoal={goal?.id}
      goalError={params.goalError}
      initialIndustries={industries}
    />
  );
  const freePage = params.apolloStatus === "personal-apollo-free-page";
  const result = (live && !freePage ? personalApolloStatus(params.apolloStatus ?? findRun?.status) : null) ??
    (
    params.disposition === "skipped"
      ? "Skipped. This person stays out of today’s candidate queue."
      : params.disposition === "excluded"
        ? "Won’t show again. This person was removed from future candidate and draft queues."
    : params.refreshError === "local-allowance-exhausted"
      ? "No candidates were added. NetworkPilot’s local daily allowance is fully accounted or held; this does not establish that the Apollo account is out of credits."
    : params.refreshError === "scoped-readiness-blocked"
      ? "No candidates were added. Find More is blocked until its local data and provider readiness checks pass."
      : params.refreshError === "provider-limit-unavailable"
      ? "No candidates were added. Apollo rejected or rate-limited this request; NetworkPilot’s local daily allowance is a separate control."
      : params.refreshError === "scoped-provider-validation-required"
      ? "No candidates were added. This bucket’s provider search needs validation before it can continue; the existing reserve was left unchanged."
      : params.refreshError === "personal-retry" ? "Search stopped before any enrichment. You can try Find people again."
      : params.refreshError === "personal-uncertain" ? "Search stopped after an enrichment attempt. Its reservation is held for reconciliation. No automatic retry."
      : params.refreshError === "personal-in-progress" ? "This search is already in progress."
      : params.refreshError === "personal-request-conflict" ? "The search was already submitted with different options. Open Find people to start a new search."
      : params.refreshError === "personal-goal-required" ? "Choose a current saved goal in Find people."
      : showResult
        ? testbench
          ? Number(params.added) > 0 ? `${params.added} ${params.added === "1" ? "person" : "people"} added · ${params.qualified ?? 0} ready for drafts` :
            "No new draftable people for this goal. Check exclusions or try another saved goal."
          : `${params.searched ?? 0} searched · ${params.enriched ?? 0} enriched · ${params.qualified ?? params.added ?? 0} qualified · ${params.added} added · ${params.rejected ?? 0} excluded${params.requested && Number(params.added) < Number(params.requested) ? ` · ${Number(params.requested) - Number(params.added)} shortfall` : ""} · ${params.companies ?? 0} companies · ${params.attempts ?? 0} enrichment attempts · ${params.confirmed !== undefined ? `${params.confirmed} confirmed credits` : params.unknown === "true" ? `${params.held ?? params.attempts ?? 0} held with exact consumption unknown` : `${params.held ?? 0} accounted or held`}${params.shortfallCode ? ` · ${params.shortfallCode.replaceAll("-", " ")}` : ""}`
        : null);
  const bucketNavigation = bucketEnabled
    ? {
        enabled: true as const,
        current: "candidates" as const,
        selected: selectedBucket,
        counts: live ? liveCounts : counts,
      total: live ? Object.values(liveCounts).reduce((sum, count) => sum + count, 0) : classifiedRows.length,
        legacyCount,
        earlyCareerOnly,
        square: testbench || live,
        hideEarlyCareer: live,
        preservedQuery: {
          goal: goal?.id,
          industries: industries.length ? industries.join(",") : undefined,
          earlyCareerOnly: earlyCareerOnly ? "true" : undefined,
        },
      }
    : undefined;
  return (
    <NetworkCommandShell
      current="candidates"
      status={testbench || process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? "Simulation" : live ? "Live Apollo · local workspace" : health}
      personalTestbench={testbench || live}
    >
      {selectedBucket !== "legacy" && findRun?.target && findRun.selected && params.findRun && findRun.selected.length < findRun.target
        ? <PersonalFindShortfall key={params.findRun} requestId={params.findRun} count={findRun.selected.length} /> : null}
      <CandidatesWorkspace
        key={candidateWorkspaceRouteKey(selectedBucket, earlyCareerOnly, params.findMore === "true")}
        candidates={live && selectedBucket !== "legacy" ? [] : workspaceCandidates}
        initialSelectedId={params.selected}
        initialFilterOpen={params.filters === "open"}
        refreshControl={refresh}
        refreshResult={result}
        refreshRejectionReasons={params.reasons}
        bucketNavigation={bucketNavigation}
        actionableCapacity={metrics?.actionableCapacity}
        actionableCapacityByBucket={allMetrics?Object.fromEntries(RECIPIENT_BUCKETS.map((bucket)=>[bucket,allMetrics.byBucket[bucket]?.actionableCapacity??0])):undefined}
        unionActionableCapacity={allMetrics?.actionableCapacity}
        earlyCareerPeerCapacity={allMetrics?.byScope["peers:early-career"]?.actionableCapacity}
        blockCounts={allMetrics?.blockCounts}
        blockCountsByBucket={allMetrics?Object.fromEntries(RECIPIENT_BUCKETS.map((bucket)=>[bucket,allMetrics.byBucket[bucket]?.blockCounts])):undefined}
        earlyCareerPeerBlockCounts={allMetrics?.byScope["peers:early-career"]?.blockCounts}
        refreshScope={scopedBucket}
        refreshEarlyCareerOnly={earlyCareerOnly}
        findMoreOpen={params.findMore === "true"}
        apolloEnabled={testbench || live || data.safety.apolloEnabled}
        apolloReady={testbench || live || data.safety.apolloReady}
        simulated={testbench}
        live={live}
        liveSearchIds={liveSearchIds}
        liveFindRunId={findRun?.target ? findRunId : undefined}
        liveResults={(findRun?.target || liveSearch || Object.keys(groupErrors).length) && selectedBucket !== "legacy" && live ? (
          <LiveApolloResults byGroup={searchesByGroup} drafted={drafted} details={personDetails} viewBucket={selectedBucket}
            retained={liveSearchIds} errors={groupErrors} freePage={freePage} selected={selectedContacts}
            findRunId={findRun?.target ? findRunId : undefined} groupsSearched={findRun?.criteria?.groups}
            batchEnabled={privateWorkspaceEnabled()} prepareStatus={params.prepareStatus} />
        ) : null}
      />
    </NetworkCommandShell>
  );
}
export default async function CandidatesPage(input:Parameters<typeof renderCandidatesPage>[0]){try{return await renderCandidatesPage(input);}catch(error){return migrationRequiredView(error);}}
