import Link from "next/link";
import { notFound } from "next/navigation";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { SignInLockup } from "../../owner-sign-in/sign-in-lockup";
import { MotionSample } from "./motion-sample";
import styles from "./preview.module.css";

export const metadata = { title: "Sign-in animation preview" };

export default function SignInMotionPreview() {
  if (!demoLoginConfigured()) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>Sign-in animation</h1>
        <Link href="/owner-sign-in" prefetch={false}>Open sign-in</Link>
      </header>
      <div className={styles.comparison}>
        <MotionSample><SignInLockup /></MotionSample>
        <figure>
          <figcaption className={styles.caption}>Final lockup</figcaption>
          <div className={styles.stage}>
            <div className={styles.sample}><SignInLockup still /></div>
          </div>
        </figure>
      </div>
    </main>
  );
}
