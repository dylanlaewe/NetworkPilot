"use server";

import { revalidatePath } from "next/cache";
import { runRuntimeGmailLifecycleSync } from "@/infrastructure/gmail-lifecycle-runtime";

export async function syncGmailLifecycleNow() {
  try {
    await runRuntimeGmailLifecycleSync({ force: true });
  } catch {
    // The sync run persists its own actionable failure state.
  }
  revalidatePath("/sent");
  revalidatePath("/today");
}
