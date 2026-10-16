import { NextResponse } from "next/server";
import { runRuntimeGmailLifecycleSync } from "@/infrastructure/gmail-lifecycle-runtime";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = await runRuntimeGmailLifecycleSync();
    return NextResponse.json(result, {
      status: result.status === "authorization-required" ? 409 : 200,
    });
  } catch (error) {
    const category = error instanceof Error ? error.message : "gmail-sync-failed";
    return NextResponse.json({ status: "needs-attention", category }, { status: 503 });
  }
}
