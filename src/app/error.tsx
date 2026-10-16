"use client";

import { WorkspaceStateShell } from "./workspace-state-shell";
import styles from "./workspace-state.module.css";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <WorkspaceStateShell status="Action needs attention">
      <section className={styles.error} role="alert">
        <small>Your work is unchanged</small>
        <h1>That action could not be completed.</h1>
        <p>Try again. If the problem continues, open Settings to review local system health.</p>
        <button onClick={reset}>Try again</button>
      </section>
    </WorkspaceStateShell>
  );
}
