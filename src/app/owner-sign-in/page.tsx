import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { openPrivateWorkspace, ownerSessionIsValid, privateWorkspaceEnabled, runtimeWorkspace } from "@/infrastructure/personal/owner-store";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { profileModelStatus } from "@/infrastructure/personal/profile-model";
import { demoAccountExists, demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { DemoLoginForm } from "./demo-login-form";
import { SignInLockup } from "./sign-in-lockup";
import { UnlockForm } from "./unlock-form";
import styles from "../personal-info/personal-info.module.css";

export const metadata = { title: "Sign in to Personal" };

export default async function OwnerSignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!privateWorkspaceEnabled()) notFound();
  const workspace = runtimeWorkspace();
  const token = (await cookies()).get(workspace.cookie)?.value;
  const demo = demoLoginConfigured();
  const params = await searchParams;
  let accountExists = false;
  if (token || demo) {
    const db = openPrivateWorkspace(workspace.name, "read");
    try {
      if (token && ownerSessionIsValid(db, token)) redirect(readProfile(db) ? demo ? "/drafts" : "/personal-info" : "/onboarding");
      if (demo) accountExists = demoAccountExists(db);
    } finally {
      db.close();
    }
  }
  return <main className={styles.signIn}>
    <div className={styles.brand}><SignInLockup /></div>
    <section className={styles.signInBody}>
      <h1>{demo ? accountExists ? "Sign in to the demo" : "Create demo login" : "Sign in to Personal"}</h1>
      <p>{profileModelStatus() === "rehearsal" ? "Fictional rehearsal on this Mac." : "Open your private workspace on this Mac."}</p>
      {demo ? <DemoLoginForm creating={!accountExists} error={params.error} /> : <UnlockForm workspace={workspace.name} error={params.error} />}
    </section>
  </main>;
}
