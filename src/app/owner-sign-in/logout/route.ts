import { NextResponse } from "next/server";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, revokeOwnerSession } from "@/infrastructure/personal/owner-store";

export async function POST() {
  if (!demoLoginConfigured()) return new Response(null, { status: 404 });
  let owner: Awaited<ReturnType<typeof requireOwner>>;
  try {
    owner = await requireOwner(true);
  } catch {
    return new Response(null, { status: 403 });
  }
  const db = openPrivateWorkspace(owner.name, "write");
  try {
    revokeOwnerSession(db, owner.token);
  } finally { db.close(); }
  const response = NextResponse.redirect(new URL("/owner-sign-in", owner.origin), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.cookies.delete(owner.cookie);
  return response;
}
