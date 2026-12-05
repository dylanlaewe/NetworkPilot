import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { personalOpenAIModel } from "@/infrastructure/personal/openai-model";
import { profileModelStatus } from "@/infrastructure/personal/profile-model";
import { readProfile, readRetainedSource } from "@/infrastructure/personal/profile-storage";
import { signOutOwner } from "../owner-sign-in/actions";
import { NetworkCommandShell } from "../network-command-shell";
import { CareerProfileForm } from "./profile-form";
import styles from "./personal-info.module.css";

export const metadata = { title: "Personal Info" };

export default async function PersonalInfo() {
  if (!privateWorkspaceEnabled()) notFound();
  const { name } = await requireOwner();
  const db = openPrivateWorkspace(name, "read");
  try {
    const profile = readProfile(db);
    const source = readRetainedSource(db);
    return <NetworkCommandShell current="system" status="Private workspace" personalTestbench>
      <div className={styles.page}>
        <header className={styles.heading}>
          <div><h1>Personal Info</h1><p>Tell NetworkPilot what you do and what you’d like to do next.</p></div>
          {!demoLoginConfigured() && <form action={signOutOwner}><button className={styles.secondary}>Sign out</button></form>}
        </header>
        {demoLoginConfigured() && <p>Start with fictional career context here. Then find fictional people in Candidates and review your message in Drafts.</p>}
        <CareerProfileForm profile={profile} retainedText={source?.text ?? ""} retainedName={source?.file?.name ?? null}
          model={profileModelStatus()} modelName={personalOpenAIModel()} />
        {demoLoginConfigured()
          ? <Link className={styles.workspaceLink} href="/candidates?bucket=all&findMore=true">Continue to Find people</Link>
          : <Link className={styles.workspaceLink} href="/today">{profile ? "Back to Today" : "Explore workspace"}</Link>}
      </div>
    </NetworkCommandShell>;
  } finally {
    db.close();
  }
}
