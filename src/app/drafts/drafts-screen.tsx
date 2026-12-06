import { personalModelMode, personalOpenAIModel } from "@/infrastructure/personal/openai-model";
import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { notFound } from "next/navigation";
import {
  humanDraftError,
  humanEditError,
  humanSendError,
} from "@/application/command-center-drafts";
import { activeDrafts } from "@/application/product-workflow";
import { loadCommandCenterDraftReviews } from "@/infrastructure/sqlite/command-center-drafts";
import { loadDailyCommandCenter } from "@/infrastructure/sqlite/daily-command-center";
import { personalTestbenchEnabled } from "@/infrastructure/sqlite/personal-testbench";
import { openPersonalLive, personalCandidateId, personalLiveEnabled, readPersonalFindResult } from "@/infrastructure/sqlite/personal-live-discovery";
import { MAX_PERSONAL_TARGET } from "@/domain/candidates/personal-live-search";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import { DraftsWorkspace } from "./drafts-workspace";
import { buildWorkspaceDrafts, buildWorkspaceResumes } from "./workspace-data";
import {
  fiveBucketEnabled,
  RECIPIENT_BUCKETS,
} from "@/domain/recipient-buckets";
import type {
  BucketSelection,
  RecipientBucketCounts,
} from "@/app/recipient-bucket-navigation";
import {
  loadBucketReserveMetricsForScopes,
} from "@/infrastructure/sqlite/bucket-reserve";

export interface DraftsSearchParams {
  candidate?: string;
  error?: string;
  gmailError?: string;
  sendError?: string;
  sendStatus?: string;
  skipStatus?: string;
  replacementStatus?: string;
  reconciliationStatus?: string;
  bucketCorrection?: string;
  added?: string;
  requested?: string;
  reserveRemaining?: string;
  bucket?: string;
  earlyCareerOnly?: string;
  gmailStatus?: string;
  apolloStatus?: string;
  add?: string;
  reviewRun?: string;
  reviewCandidate?: string | string[];
  prepared?: string;
  unavailable?: string;
}

function feedback(params: DraftsSearchParams, simulated: boolean) {
  if (params.error)
    return { tone: "error" as const, message: humanEditError(params.error) };
  if (params.gmailError)
    return {
      tone: "error" as const,
      message: humanDraftError(params.gmailError),
    };
  if (params.sendError)
    return {
      tone: "error" as const,
      message: humanSendError(params.sendError),
    };
  if (params.sendStatus === "sent")
    return {
      tone: "success" as const,
      message: simulated ? "Simulated send recorded in Sent." : "Sent. Continue with the next draft.",
    };
  if (params.gmailStatus === "created")
    return {
      tone: "success" as const,
      message: "Message prepared. Review it once more before sending.",
    };
  if (params.reconciliationStatus === "recorded")
    return { tone: "success" as const, message: "Send status recorded." };
  if (params.bucketCorrection === "keep-edits")
    return {
      tone: "success" as const,
      message:
        "Your edits were kept against the corrected bucket. The draft remains unapproved.",
    };
  if (params.bucketCorrection === "regenerate")
    return {
      tone: "success" as const,
      message:
        "The draft was regenerated from the corrected bucket. It remains unapproved.",
    };
  if (params.skipStatus === "skipped")
    return {
      tone: "success" as const,
      message: "Skipped without contact, cooldown, or suppression.",
    };
  if (params.skipStatus === "excluded")
    return {
      tone: "success" as const,
      message: "Person removed from future outreach.",
    };
  if (params.replacementStatus === "ready")
    return {
      tone: "success" as const,
      message: "A ready candidate replaced the previous draft.",
    };
  if (params.replacementStatus === "empty")
    return {
      tone: "caution" as const,
      message: "No eligible replacement is ready in this recipient group.",
    };
  if (params.added !== undefined)
    return {
      tone:
        Number(params.added) > 0 ? ("success" as const) : ("caution" as const),
      message:
        Number(params.added) === 0
          ? "No drafts could be created. No candidates are ready right now."
          : Number(params.added) < Number(params.requested)
            ? `${Number(params.added)} of ${Number(params.requested)} drafts created. ${Number(params.reserveRemaining) === 0 ? "No more candidates are ready." : "Some candidates still need attention."}`
            : `${Number(params.added)} ${Number(params.added) === 1 ? "draft" : "drafts"} created.`,
    };
  return null;
}

export async function DraftsScreen({
  params,
  reviewMode = false,
}: {
  params: DraftsSearchParams;
  reviewMode?: boolean;
}) {
  const simulated = personalTestbenchEnabled() || demoLoginConfigured();
  const personalLive = personalLiveEnabled();
  const workflowPromise = loadCommandCenterDraftReviews();
  const commandCenter = loadDailyCommandCenter();
  const workflow = await workflowPromise;
  const rows = activeDrafts(workflow.items, commandCenter.drafts);
  const candidateId = params.candidate;
  if (
    reviewMode &&
    (!candidateId ||
      !rows.some((row) => row.review.candidateId === candidateId))
  )
    notFound();
  const drafts = buildWorkspaceDrafts({
      rows,
      outreach: commandCenter.drafts,
      readiness: simulated ? {available:true, reason:null} : workflow.gmail.readiness,
    }),
    bucketEnabled = fiveBucketEnabled(),
    requested = params.bucket ?? "all",
    selectedBucket: BucketSelection =
      requested === "legacy" ||
      requested === "all" ||
      RECIPIENT_BUCKETS.includes(
        requested as (typeof RECIPIENT_BUCKETS)[number],
      )
        ? (requested as BucketSelection)
        : "all",
    bucketCounts = Object.fromEntries(
      RECIPIENT_BUCKETS.map((bucket) => [
        bucket,
        drafts.filter((draft) => draft.recipientBucket?.bucket === bucket)
          .length,
      ]),
    ) as RecipientBucketCounts;
  const earlyCareerOnly =
    selectedBucket === "peers" && params.earlyCareerOnly === "true";
  if (earlyCareerOnly)
    bucketCounts.peers = drafts.filter(
      (draft) =>
        draft.recipientBucket?.bucket === "peers" &&
        draft.recipientBucket.earlyCareer,
    ).length;
  const scopedReserve = !bucketEnabled ? commandCenter.reserve.filter((candidate) => candidate.stage === "qualified-available") : [];
  const reserveMetrics = bucketEnabled ? loadBucketReserveMetricsForScopes([...RECIPIENT_BUCKETS.map((bucket) => ({ bucket })), { bucket: "peers", earlyCareerOnly: true }]) : null;
  const reserveCapacity = reserveMetrics ? Object.fromEntries(RECIPIENT_BUCKETS.map((bucket) => [bucket, reserveMetrics.byBucket[bucket]?.actionableCapacity ?? 0])) : undefined;
  const hasReserve = !bucketEnabled ? scopedReserve.length > 0 : selectedBucket === "legacy" ? false : selectedBucket === "all" ? Boolean(reserveMetrics?.actionableCapacity) : Boolean(reserveCapacity?.[selectedBucket]);
  const bucketNavigation = bucketEnabled
    ? {
        enabled: true as const,
        current: "drafts" as const,
        selected: selectedBucket,
        counts: bucketCounts,
        total: drafts.length,
        legacyCount: drafts.filter((draft) => !draft.recipientBucket?.bucket)
          .length,
        earlyCareerOnly,
        square: simulated || personalLive,
        preservedQuery: {
          earlyCareerOnly: earlyCareerOnly ? "true" : undefined,
        },
      }
    : undefined;
  let selectedReview: string[] | undefined;
  if (personalLive && privateWorkspaceEnabled() && params.reviewRun) {
    const requested = new Set([params.reviewCandidate ?? []].flat().slice(0, MAX_PERSONAL_TARGET));
    const ready = new Set(drafts.filter(draft => draft.personalDraft && draft.state === "ready").map(draft => draft.candidateId));
    const repository = openPersonalLive(true);
    try {
      const run = readPersonalFindResult(repository, params.reviewRun);
      selectedReview = run?.selected?.map(contact => personalCandidateId(contact.personId))
        .filter(id => requested.has(id) && ready.has(id));
    } finally { repository.close(); }
  }
  const prepared = Number(params.prepared);
  const unavailable = Number(params.unavailable);
  const reviewFeedback = selectedReview?.length && Number.isInteger(prepared) && prepared >= 0 && prepared <= MAX_PERSONAL_TARGET &&
    Number.isInteger(unavailable) && unavailable >= 0 && unavailable <= MAX_PERSONAL_TARGET
    ? { tone: "success" as const, message: `${prepared} new ${prepared === 1 ? "draft" : "drafts"} prepared.${unavailable ? ` ${unavailable} selected ${unavailable === 1 ? "contact was" : "contacts were"} unavailable.` : ""}` }
    : null;
  return (
    <DraftsWorkspace
      drafts={drafts}
      resumes={buildWorkspaceResumes(workflow.resumes)}
      gmailAvailable={simulated || workflow.gmail.readiness.available}
      simulated={simulated}
      personalLive={personalLive}
      editModel={privateWorkspaceEnabled() ? { mode: personalModelMode(), name: personalOpenAIModel() } : undefined}
      gmailReason={
        workflow.gmail.readiness.reason
          ? humanDraftError(workflow.gmail.readiness.reason)
          : null
      }
      hasReserve={hasReserve}
      reserveCapacity={reserveCapacity}
      earlyCareerPeerCapacity={reserveMetrics?.byScope["peers:early-career"]?.actionableCapacity}
      initialCandidateId={candidateId}
      selectedReview={selectedReview}
      initialMobileReview={reviewMode || Boolean(candidateId)}
      feedback={reviewFeedback ?? (personalLive && params.apolloStatus ? {tone: ["details-updated", "balance-updated"].includes(params.apolloStatus) ? "success" : "error", message: personalApolloStatus(params.apolloStatus) ?? ""} : null) ?? feedback(params, simulated)}
      bucketNavigation={bucketNavigation}
      addRequestId={crypto.randomUUID()}
      initialAddOpen={params.add === "true"}
    />
  );
}
