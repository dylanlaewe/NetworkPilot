import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { BrandMark } from "../brand-mark";
import { openPrivateWorkspace, ownerSessionIsValid, privateWorkspaceEnabled, runtimeWorkspace } from "@/infrastructure/personal/owner-store";
import { profileModelStatus } from "@/infrastructure/personal/profile-model";
import { UnlockForm } from "./unlock-form";
import styles from "../personal-info/personal-info.module.css";

export const metadata = { title: "Sign in to Personal" };

export default async function OwnerSignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!privateWorkspaceEnabled()) notFound();
  const workspace = runtimeWorkspace();
  const token = (await cookies()).get(workspace.cookie)?.value;
  if (token) {
    const db = openPrivateWorkspace(workspace.name, "read");
    try {
      if (ownerSessionIsValid(db, token)) redirect("/personal-info");
    } finally {
      db.close();
    }
  }
  return <main className={styles.signIn}>
    <div className={styles.brand}><span><BrandMark size={27} /><strong>NetworkPilot</strong></span></div>
    <section className={styles.signInBody}>
      <h1>Sign in to Personal</h1>
      <p>{profileModelStatus() === "rehearsal" ? "Fictional rehearsal on this Mac." : "Open your private workspace on this Mac."}</p>
      <UnlockForm workspace={workspace.name} error={(await searchParams).error} />
    </section>
  </main>;
}
