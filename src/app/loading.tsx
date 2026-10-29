import { WorkspaceStateShell } from "./workspace-state-shell";
import styles from "./workspace-state.module.css";
import { BrandMark } from "./brand-mark";

export default function Loading() {
  return (
    <WorkspaceStateShell status="Loading workspace…">
      <section className={styles.loading} role="status" aria-live="polite">
        <BrandMark className={styles.loadingMark} size={28} appearance="thread" loading />
        <strong>Loading workspace…</strong>
        <small>Your local work is still here.</small>
        <div className={styles.lines} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
    </WorkspaceStateShell>
  );
}
