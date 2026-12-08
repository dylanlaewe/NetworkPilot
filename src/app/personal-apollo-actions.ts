"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { DEFAULT_PERSONAL_TARGET, MAX_PERSONAL_TARGET, parsePersonalLiveCriteria } from "@/domain/candidates/personal-live-search";
import { parsePersonalDraftChoice } from "@/application/personal-profile/draft-copy";
import { RECIPIENT_BUCKETS } from "@/domain/recipient-buckets";
import {
  createPersonalLocalDraft, findPersonalPeople, openPersonalLive, personalApolloErrorCode, personalLiveApolloConfigured, refreshPersonalApolloBalance,
  previewPersonalDraftCopy, savePersonalDraftEdit, searchPersonalApollo, setPersonalResultDismissed,
  preparePersonalDrafts,
} from "@/infrastructure/sqlite/personal-live-discovery";

export async function saveLivePersonalDraftEdit(form: FormData) {
  const repository = await openLocalApolloAction();
  let revision: string;
  try {
    revision = savePersonalDraftEdit(repository, {
      candidateId: String(form.get("candidateId") ?? ""), snapshotId: String(form.get("snapshotId") ?? ""),
      expectedRevision: String(form.get("expectedRevision") ?? ""),
      edit: {
        subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? "").replace(/\r\n?/g, "\n"),
        resumeId: form.has("resumeId") ? String(form.get("resumeId") ?? "") : undefined,
        continueWithoutAttachment: form.get("continueWithoutAttachment") === "true",
        ...(form.has("intent") ? {choice: parsePersonalDraftChoice(form)} : {}),
      },
    });
  } catch (error) {
    return { error: error instanceof Error && error.message === "personal-apollo-draft-stale"
      ? "The saved draft changed. Keep a copy of your edits, then reload to review the latest version."
      : "This draft couldn’t be saved. Your changes are still in the editor." } as const;
  } finally {
    repository.close();
  }
  revalidatePath("/drafts");
  return { revision } as const;
}

export async function previewLivePersonalDraft(form: FormData) {
  const repository = await openLocalApolloAction();
  try {
    const choice = parsePersonalDraftChoice(form);
    const copy = previewPersonalDraftCopy(repository, {
      candidateId: String(form.get("candidateId") ?? ""), snapshotId: String(form.get("snapshotId") ?? ""), choice,
    });
    return { copy, choice } as const;
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return { error: code === "personal-draft-target-role-invalid"
      ? "Enter a short job title without an email address, link, or line break."
      : code === "personal-draft-intent-unavailable" ? "That intent is unavailable for this recipient."
        : "Could not prepare the preview. Reopen the draft and check that the recipient is verified." } as const;
  } finally {
    repository.close();
  }
}

async function openLocalApolloAction() {
  if (privateWorkspaceEnabled()) {
    await requireOwner(true);
    return openPersonalLive();
  }
  const port = process.env.NETWORKPILOT_PERSONAL_LIVE_PORT;
  const request = await headers();
  const host = request.get("host");
  if (!port || (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) ||
      request.get("origin") !== `http://${host}`)
    throw new Error("personal-apollo-local-origin-required");
  return openPersonalLive();
}

function viewBucket(value: unknown) {
  return RECIPIENT_BUCKETS.find(bucket => bucket === value) ?? "all";
}

function appendRetainedSearches(query: URLSearchParams, form: FormData, primary?: string) {
  const ids = [...new Set([...(primary ? [primary] : []), ...form.getAll("retainSearch").map(String)])];
  for (const id of ids.filter(id => /^[a-zA-Z0-9_-]{8,96}$/.test(id)).slice(0, 5)) query.append("liveSearch", id);
}

export async function searchLivePersonalCandidates(form: FormData) {
  if (form.get("confirmation") !== "confirmed") throw new Error("personal-apollo-search-confirmation-required");
  const previous = String(form.get("previous") ?? "") || undefined;
  const query = new URLSearchParams({ bucket: viewBucket(form.get("bucket")), findMore: "true" });
  const repository = await openLocalApolloAction();
  try {
    const requestId = String(form.get("requestId") ?? "");
    if (!/^[a-f0-9-]{36}$/i.test(requestId)) throw new Error("personal-apollo-request-invalid");
    const view = viewBucket(form.get("bucket"));
    const retained = form.getAll("retainSearch").map(String).filter(id => /^[a-zA-Z0-9_-]{8,96}$/.test(id)).slice(0, 5);
    retained.forEach(id => query.append("liveSearch", id));
    if (!personalLiveApolloConfigured()) throw new Error("personal-apollo-key-unavailable");
    if (previous) {
      const result = await searchPersonalApollo(repository, { id: requestId, previous });
      if (result) {
        query.append("liveSearch", result.id);
        query.set("apolloStatus","personal-apollo-free-page");
      }
      else query.set("apolloStatus", "personal-apollo-request-already-submitted");
    } else {
      const criteria = parsePersonalLiveCriteria({
        title: form.getAll("title").map(String).join("\n"), groups: view === "all" ? form.getAll("groups").map(String) : [view],
        company: "", companies: form.getAll("company").map(String), industries: form.getAll("industry").map(String), targetRoles: true,
      });
      const count = form.get("target");
      const target = count === null ? DEFAULT_PERSONAL_TARGET : /^\d+$/.test(String(count)) ? Number(count) : NaN;
      const result = await findPersonalPeople(repository, {requestId,criteria,target});
      query.delete("liveSearch");
      if (result.target) query.set("findRun",requestId);
      else if (result.status) query.set("apolloStatus",result.status);
    }
  } catch (error) {
    if (previous) query.append("liveSearch", previous);
    query.set("apolloStatus", personalApolloErrorCode(error));
  } finally { repository.close(); }
  revalidatePath("/");
  redirect(`/candidates?${query}${query.has("findRun") ? "#personal-search-results" : ""}`);
}

export async function createLivePersonalDraft(form: FormData) {
  const searchId = String(form.get("searchId") ?? "");
  const personId = String(form.get("personId") ?? "");
  const run = String(form.get("findRun") ?? "");
  const bucket = viewBucket(form.get("bucket"));
  const repository = await openLocalApolloAction();
  let id: string | undefined, status: string | undefined;
  try { id = createPersonalLocalDraft(repository, { searchId, personId, findRunId: run || undefined, requireVerified: true }); }
  catch (error) { status = personalApolloErrorCode(error); }
  finally { repository.close(); }
  if (!id) {
    const query = new URLSearchParams({ bucket: viewBucket(form.get("returnBucket")), findMore: "true", apolloStatus: status ?? "" });
    if (/^[a-f0-9-]{36}$/i.test(run)) query.set("findRun",run);
    else appendRetainedSearches(query, form, searchId);
    redirect(`/candidates?${query}`);
  }
  revalidatePath("/drafts");
  revalidatePath("/candidates");
  redirect(`/drafts?${new URLSearchParams({ candidate: id, bucket })}`);
}

export async function dismissLivePersonalResult(searchId: string, personId: string, dismissed: boolean) {
  const repository = await openLocalApolloAction();
  try { setPersonalResultDismissed(repository, searchId, personId, dismissed); }
  finally { repository.close(); }
  revalidatePath("/candidates");
}

export async function prepareSelectedPersonalDrafts(form: FormData) {
  if (!privateWorkspaceEnabled()) throw new Error("personal-workspace-required");
  const run = String(form.get("findRun") ?? "");
  const view = viewBucket(form.get("bucket"));
  const back = new URLSearchParams({ bucket: view, findMore: "true", findRun: run });
  const ids = [...new Set(form.getAll("people").map(String))];
  if (!/^[0-9a-f-]{36}$/i.test(run) || !ids.length || ids.length > MAX_PERSONAL_TARGET || ids.some(id => !id || id.length > 180)) {
    back.set("prepareStatus", "empty");
    redirect(`/candidates?${back}`);
  }
  const repository = await openLocalApolloAction();
  let outcome: ReturnType<typeof preparePersonalDrafts> | undefined;
  try { outcome = preparePersonalDrafts(repository, run, ids, view); }
  catch { back.set("prepareStatus", "error"); }
  finally { repository.close(); }
  if (!outcome?.candidateIds.length) {
    if (outcome) back.set("prepareStatus", "unavailable");
    redirect(`/candidates?${back}`);
  }
  revalidatePath("/drafts");
  revalidatePath("/candidates");
  const query = new URLSearchParams({ reviewRun: run, candidate: outcome.candidateIds[0],
    prepared: String(outcome.created), unavailable: String(outcome.unavailable) });
  for (const candidateId of outcome.candidateIds) query.append("reviewCandidate", candidateId);
  redirect(`/drafts?${query}`);
}

export async function refreshLivePersonalBalance() {
  const repository = await openLocalApolloAction();
  let status: string;
  try {
    await refreshPersonalApolloBalance(repository);
    status = "balance-updated";
  } catch (error) {
    status = personalApolloErrorCode(error);
  } finally { repository.close(); }
  revalidatePath("/");
  redirect(`/?apolloStatus=${status}#apollo-usage`);
}
