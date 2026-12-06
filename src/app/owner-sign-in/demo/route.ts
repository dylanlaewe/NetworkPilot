import { NextResponse } from "next/server";
import { demoLoginConfigured, submitDemoCredentials } from "@/infrastructure/personal/demo-login";
import { openPrivateWorkspace, sessionSeconds } from "@/infrastructure/personal/owner-store";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { requirePrivateOrigin } from "@/infrastructure/personal/owner-request";

export async function POST(request: Request) {
  if (!demoLoginConfigured()) return new Response(null, { status: 404 });
  let workspace: ReturnType<typeof requirePrivateOrigin>;
  try {
    workspace = requirePrivateOrigin(request.headers, true);
  } catch {
    return new Response(null, { status: 403 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 4096) return new Response(null, { status: 413 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded")
    return new Response(null, { status: 415 });
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, workspace.origin), 303);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  try {
    const form = new URLSearchParams(await request.text());
    const intent = form.get("intent");
    if (intent !== "create" && intent !== "login") return redirect("/owner-sign-in?error=setup");
    const db = openPrivateWorkspace(workspace.name, "write");
    try {
      const result = submitDemoCredentials(db, {
        intent, username: form.get("username") ?? "", password: form.get("password") ?? "", repeated: form.get("repeat") ?? "",
      });
      if ("error" in result) return redirect(`/owner-sign-in?error=${result.error}`);
      const response = redirect(readProfile(db) ? "/drafts" : "/onboarding");
      response.cookies.set(workspace.cookie, result.session, {
        httpOnly: true, sameSite: "strict", path: "/", maxAge: sessionSeconds,
      });
      return response;
    } finally { db.close(); }
  } catch {
    return redirect("/owner-sign-in?error=setup");
  }
}
