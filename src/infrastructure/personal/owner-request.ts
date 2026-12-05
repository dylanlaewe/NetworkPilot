import { cookies, headers } from "next/headers";
import { openPrivateWorkspace, ownerSessionIsValid, runtimeWorkspace } from "./owner-store";

export function requirePrivateOrigin(requestHeaders: Headers, mutation = false) {
  const workspace = runtimeWorkspace();
  if (
    requestHeaders.get("host") !== workspace.host ||
    (mutation && requestHeaders.get("origin") !== workspace.origin)
  ) throw new Error("private-workspace-origin-required");
  return workspace;
}

export async function requireOwner(mutation = false) {
  const workspace = requirePrivateOrigin(await headers(), mutation);
  const token = (await cookies()).get(workspace.cookie)?.value ?? "";
  const db = openPrivateWorkspace(workspace.name, "read");
  try {
    if (!ownerSessionIsValid(db, token)) throw new Error("owner-sign-in-required");
    return { ...workspace, token };
  } finally {
    db.close();
  }
}
