"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { parsePersonalIndustries } from "@/domain/candidates/personal-discovery";
import {
  openPersonalLive, refreshPersonalApolloBalance, revealPersonalWorkEmail,
  searchPersonalApollo, setIncludedEnrichment,
} from "@/infrastructure/sqlite/personal-live-discovery";

function safeStatus(error: unknown) {
  const value = error instanceof Error ? error.message : "";
  return /^(?:personal-apollo|provider)-[a-z-]+$/.test(value) ? value : "personal-apollo-request-uncertain";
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

export async function searchLivePersonalCandidates(form: FormData) {
  if (form.get("confirmation") !== "confirmed") throw new Error("personal-apollo-search-confirmation-required");
  const bucket = form.get("bucket");
  if (bucket !== "peers" && bucket !== "recruiters") throw new Error("personal-apollo-goal-required");
  const goalId = String(form.get("goalId") ?? "");
  const previous = String(form.get("previous") ?? "") || undefined;
  const query = new URLSearchParams({ bucket, goal: goalId, findMore: "true" });
  const repository = await openLocalApolloAction();
  try {
    const result = await searchPersonalApollo(repository, {
      id: String(form.get("requestId") ?? ""), bucket, goalId, previous,
      earlyCareerOnly: form.get("earlyCareerOnly") === "true",
      industries: parsePersonalIndustries(form.getAll("industry").map(String)),
    });
    if (result) query.set("liveSearch", result.id);
    else query.set("apolloStatus", "personal-apollo-request-already-submitted");
  } catch (error) {
    if (previous) query.set("liveSearch", previous);
    query.set("apolloStatus", safeStatus(error));
  } finally { repository.close(); }
  revalidatePath("/");
  redirect(`/candidates?${query}`);
}

export async function revealLivePersonalEmail(form: FormData) {
  if (form.get("confirmation") !== "included-credit-confirmed") throw new Error("personal-apollo-credit-confirmation-required");
  const searchId = String(form.get("searchId") ?? "");
  const query = new URLSearchParams({ bucket: form.get("bucket") === "recruiters" ? "recruiters" : "peers", liveSearch: searchId, findMore: "true" });
  const repository = await openLocalApolloAction();
  try {
    const id = await revealPersonalWorkEmail(repository, { searchId, personId: String(form.get("personId") ?? "") });
    query.set("selected", id);
    query.set("apolloStatus", "verified");
  } catch (error) {
    query.set("apolloStatus", safeStatus(error));
  } finally { repository.close(); }
  revalidatePath("/");
  revalidatePath("/candidates");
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
