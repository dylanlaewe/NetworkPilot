import { NextRequest, NextResponse } from "next/server";
import { demoLoginConfigured } from "./infrastructure/personal/demo-login";
import { readProfile } from "./infrastructure/personal/profile-storage";
import { openPrivateWorkspace, ownerSessionIsValid, privateWorkspaceEnabled, runtimeWorkspace } from "./infrastructure/personal/owner-store";

export function proxy(request: NextRequest) {
  if (!privateWorkspaceEnabled()) return NextResponse.next();
  try {
    const workspace = runtimeWorkspace();
    const read = request.method === "GET" || request.method === "HEAD";
    if (request.headers.get("host") !== workspace.host ||
        (!read && request.headers.get("origin") !== workspace.origin))
      return new NextResponse("This workspace is available only from its local address.", { status: 403 });

    const path = request.nextUrl.pathname;
    const demoLogin = demoLoginConfigured();
    if ((path === "/owner-sign-in/redeem" && demoLogin) || ((path === "/owner-sign-in/demo" || path === "/owner-sign-in/logout") && !demoLogin))
      return new NextResponse(null, { status: 404 });
    const signInPath = demoLogin ? "/owner-sign-in/demo" : "/owner-sign-in/redeem";
    if ((path === "/owner-sign-in" && read) ||
        (path === signInPath && request.method === "POST" && !request.headers.has("next-action")) ||
        (read && (path.startsWith("/brand/") || path.startsWith("/_next/static/") ||
          path === "/favicon.ico" || path === "/manifest.webmanifest" || path === "/icon.svg")))
      return NextResponse.next();

    const token = request.cookies.get(workspace.cookie)?.value;
    if (token) {
      const db = openPrivateWorkspace(workspace.name, "read");
      try {
        if (ownerSessionIsValid(db, token)) {
          const inOnboarding = path === "/onboarding";
          const eligibleDuringOnboarding = inOnboarding || path === "/owner-sign-in/logout" ||
            (read && path === "/api/personal/reference");
          const complete = Boolean(readProfile(db));
          if (!complete && !eligibleDuringOnboarding && (!read || path.startsWith("/api/")))
            return new NextResponse("Finish setting up your profile to use the workspace.", { status: 403 });
          const destination = !complete && !eligibleDuringOnboarding ? "/onboarding" :
            complete && inOnboarding && read ? "/today" : null;
          const response = destination ? NextResponse.redirect(new URL(destination, workspace.origin)) : NextResponse.next();
          response.headers.set("Cache-Control", "private, no-store");
          return response;
        }
      } finally {
        db.close();
      }
    }
    if (!read || path.startsWith("/api/"))
      return new NextResponse("Sign in to your local workspace.", { status: 401 });
    return NextResponse.redirect(new URL("/owner-sign-in", workspace.origin));
  } catch {
    return new NextResponse("The private workspace could not be verified. Check its local setup.", { status: 503 });
  }
}
