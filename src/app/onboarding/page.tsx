import { notFound, redirect } from "next/navigation";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { readOnboarding } from "@/infrastructure/personal/onboarding-storage";
import { personalOpenAIModel } from "@/infrastructure/personal/openai-model";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace, privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { profileModelStatus } from "@/infrastructure/personal/profile-model";
import { readProfile } from "@/infrastructure/personal/profile-storage";
import { signOutOwner } from "../owner-sign-in/actions";
import { SignInLockup } from "../owner-sign-in/sign-in-lockup";
import { OnboardingForm } from "./onboarding-form";
import styles from "./onboarding.module.css";

export const metadata = { title: "Set up your profile" };

export default async function Onboarding() {
  if (!privateWorkspaceEnabled()) notFound();
  const owner = await requireOwner();
  const db = openPrivateWorkspace(owner.name, "read");
  const draft = (() => {
    try {
      if (readProfile(db)) redirect("/today");
      return readOnboarding(db);
    } finally {
      db.close();
    }
  })();

  return <main className={styles.page}>
    <header className={styles.header}>
      <SignInLockup still />
      {demoLoginConfigured() ? <form method="post" action="/owner-sign-in/logout"><button>Sign out</button></form>
        : <form action={signOutOwner}><button>Sign out</button></form>}
    </header>
    <OnboardingForm model={profileModelStatus()} modelName={personalOpenAIModel()} initial={draft?.progress} suggestedFacts={draft?.facts ?? []} />
  </main>;
}
