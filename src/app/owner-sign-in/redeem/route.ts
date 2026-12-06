import { NextResponse } from "next/server";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { privateWorkspaceEnabled, openPrivateWorkspace, redeemOwnerUnlock, sessionSeconds } from "@/infrastructure/personal/owner-store";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { requirePrivateOrigin } from "@/infrastructure/personal/owner-request";

export async function POST(request: Request) {
  if (!privateWorkspaceEnabled() || demoLoginConfigured()) return new Response(null, { status: 404 });
  let workspace: ReturnType<typeof requirePrivateOrigin>;
  try {
    workspace = requirePrivateOrigin(request.headers, true);
  } catch {
    return new Response(null, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;"))
    return new Response(null, { status: 415 });
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > 8192)
    return new Response(null, { status: 413 });
  try {
    const form = await request.formData();
    const file = form.get("unlock");
    if (!(file instanceof File) || file.size !== 43)
      return NextResponse.redirect(new URL("/owner-sign-in?error=file", workspace.origin), 303);
    const token = await file.text();
    const db = openPrivateWorkspace(workspace.name, "write");
    try {
      const session = redeemOwnerUnlock(db, token);
      if (!session) return NextResponse.redirect(new URL("/owner-sign-in?error=expired", workspace.origin), 303);
      const response = NextResponse.redirect(new URL(readProfile(db) ? "/personal-info" : "/onboarding", workspace.origin), 303);
      response.cookies.set(workspace.cookie, session, { httpOnly: true, sameSite: "strict", path: "/", maxAge: sessionSeconds });
      return response;
    } finally {
      db.close();
    }
  } catch {
    return NextResponse.redirect(new URL("/owner-sign-in?error=setup", workspace.origin), 303);
  }
}
