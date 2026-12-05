"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { parsePersonalLiveCriteria } from "@/domain/candidates/personal-live-search";
import { RECIPIENT_BUCKETS } from "@/domain/recipient-buckets";
import {
  createPersonalLocalDraft, openPersonalLive, refreshPersonalApolloBalance,
  savePersonalDraftEdit, searchPersonalApollo, setIncludedEnrichment, setPersonalResultDismissed, verifyPersonalSearchRecipients,
} from "@/infrastructure/sqlite/personal-live-discovery";

function safeStatus(error: unknown) {
  const value = error instanceof Error ? error.message : "";
  return /^(?:personal-apollo|provider)-[a-z-]+$/.test(value) ? value : "personal-apollo-request-uncertain";
}

export async function saveLivePersonalDraftEdit(form: FormData): Promise<boolean> {
  const repository = await openLocalApolloAction();
  try {
    savePersonalDraftEdit(repository, {candidateId: String(form.get("candidateId") ?? ""), snapshotId: String(form.get("snapshotId") ?? ""), edit: {
      subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? ""),
      resumeId: String(form.get("resumeId") ?? "") || undefined,
      continueWithoutAttachment: form.get("continueWithoutAttachment") === "true",
    }});
  } catch { return false; }
  finally { repository.close(); }
  revalidatePath("/drafts");
  return true;
}

async function openLocalApolloAction() {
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
    if (previous) {
      const result = await searchPersonalApollo(repository, { id: requestId, previous });
      if (result) query.append("liveSearch", result.id);
      else query.set("apolloStatus", "personal-apollo-request-already-submitted");
    } else {
      const criteria = parsePersonalLiveCriteria({
        title: form.getAll("title").map(String).join("\n"), groups: view === "all" ? form.getAll("groups").map(String) : [view],
        company: "", companies: form.getAll("company").map(String), industries: form.getAll("industry").map(String), targetRoles: true,
      });
      // Use separate sequential provider pages so a populous group cannot crowd out another.
      for (const group of criteria.groups) {
        const id = createHash("sha256").update(`${requestId}:${group}`).digest("hex");
        try {
          const result = await searchPersonalApollo(repository, { id, criteria, scopedGroup: group });
          if (result) query.append("liveSearch", result.id);
          else query.append("groupError", `${group}:personal-apollo-request-already-submitted`);
        } catch (error) {
          const code = safeStatus(error);
          query.append("groupError", `${group}:${code}`);
          if (code.includes("rate-limited") || code === "provider-authorization-failed" || code === "provider-authentication-failed" || code === "personal-apollo-key-unavailable") {
            for (const pending of criteria.groups.slice(criteria.groups.indexOf(group) + 1))
              query.append("groupError", `${pending}:personal-apollo-group-not-run`);
            break;
          }
        }
      }
    }
  } catch (error) {
    if (previous) query.append("liveSearch", previous);
    query.set("apolloStatus", safeStatus(error));
  } finally { repository.close(); }
  revalidatePath("/");
  redirect(`/candidates?${query}`);
}

export async function createLivePersonalDraft(form: FormData) {
  const searchId = String(form.get("searchId") ?? "");
  const personId = String(form.get("personId") ?? "");
  const bucket = viewBucket(form.get("bucket"));
  const repository = await openLocalApolloAction();
  let id: string | undefined, status: string | undefined;
  try { id = createPersonalLocalDraft(repository, { searchId, personId, requireVerified: true }); }
  catch (error) { status = safeStatus(error); }
  finally { repository.close(); }
  if (!id) {
    const query = new URLSearchParams({ bucket: viewBucket(form.get("returnBucket")), findMore: "true", apolloStatus: status ?? "" });
    appendRetainedSearches(query, form, searchId);
    redirect(`/candidates?${query}`);
  }
  revalidatePath("/drafts");
  revalidatePath("/candidates");
  redirect(`/drafts?${new URLSearchParams({ candidate: id, bucket })}`);
}

export async function verifyLivePersonalSearch(form: FormData) {
  if (form.get("confirmation") !== "included-credit-confirmed") throw new Error("personal-apollo-credit-confirmation-required");
  const bucket = viewBucket(form.get("bucket"));
  const query = new URLSearchParams({ bucket, findMore: "true" });
  appendRetainedSearches(query, form);
  const repository = await openLocalApolloAction();
  try {
    const result = await verifyPersonalSearchRecipients(repository, {
      requestId: String(form.get("requestId") ?? ""), searches: query.getAll("liveSearch"), group: bucket, max: Number(form.get("limit")),
    });
    query.set("apolloStatus", result.verified ? "details-updated" : result.attempted ? "personal-apollo-no-verified-results" : "personal-apollo-no-new-lookups");
  } catch (error) {
    query.set("apolloStatus", safeStatus(error));
  } finally { repository.close(); }
  revalidatePath("/");
  revalidatePath("/candidates");
  revalidatePath("/drafts");
  redirect(`/candidates?${query}`);
}

export async function dismissLivePersonalResult(searchId: string, personId: string, dismissed: boolean) {
  const repository = await openLocalApolloAction();
  try { setPersonalResultDismissed(repository, searchId, personId, dismissed); }
  finally { repository.close(); }
  revalidatePath("/candidates");
}

export async function checkLivePersonalBalance(form: FormData) {
  const searchId = String(form.get("searchId") ?? "");
  const bucket = viewBucket(form.get("bucket"));
  const personId = String(form.get("personId") ?? "");
  const repository = await openLocalApolloAction();
  let status = "balance-updated";
  try { await refreshPersonalApolloBalance(repository); }
  catch (error) { status = safeStatus(error); }
  finally { repository.close(); }
  revalidatePath("/");
  revalidatePath("/candidates");
  revalidatePath("/drafts");
  if (form.get("fromDraft") === "true") redirect(`/drafts?${new URLSearchParams({ candidate: `zz-import:apollo:${personId}`, bucket, apolloStatus: status })}`);
  const query = new URLSearchParams({ bucket, findMore: "true", apolloStatus: status });
  appendRetainedSearches(query, form, searchId);
  redirect(`/candidates?${query}`);
}

export async function refreshLivePersonalBalance() {
  const repository = await openLocalApolloAction();
  let status: string;
  try {
    await refreshPersonalApolloBalance(repository);
    status = "balance-updated";
  } catch (error) {
    status = safeStatus(error);
  } finally { repository.close(); }
  revalidatePath("/");
  redirect(`/?apolloStatus=${status}#apollo-usage`);
}

export async function updateLivePersonalCreditSettings(form: FormData) {
  const repository = await openLocalApolloAction();
  try {
    setIncludedEnrichment(repository, form.get("includedOnly") === "confirmed");
  } finally { repository.close(); }
  revalidatePath("/");
  redirect("/#apollo-usage");
}
