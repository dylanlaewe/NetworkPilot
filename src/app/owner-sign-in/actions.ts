"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, revokeOwnerSession } from "@/infrastructure/personal/owner-store";

export async function signOutOwner() {
  const { name, cookie, token } = await requireOwner(true);
  const db = openPrivateWorkspace(name, "write");
  try {
    revokeOwnerSession(db, token);
  } finally {
    db.close();
  }
  (await cookies()).delete(cookie);
  redirect("/owner-sign-in");
}
