import styles from "../personal-info/personal-info.module.css";

export function UnlockForm({ workspace, error }: { workspace: string; error?: string }) {
  const message = error === "file" ? "Choose the current one-time sign-in file."
    : error === "expired" ? "That file expired, was used, or belongs to a different workspace. Create a new file and try again."
    : error === "setup" ? "Could not open the workspace. Check your local setup and try again." : null;
  return <form action="/owner-sign-in/redeem" method="post" encType="multipart/form-data" className={styles.signInForm}>
    <label className={styles.field}>One-time sign-in file
      <input type="file" name="unlock" accept=".np" required />
    </label>
    {message && <p className={styles.error} role="alert">{message}</p>}
    <button className={styles.primary}>Sign in</button>
    <details className={styles.disclosure}>
      <summary>Get a new sign-in file</summary>
      <p>Run this command from the Personal project on this Mac. Choose the file at the path it prints within 15 minutes.</p>
      <code>npm run personal:workspace -- sign-in-file {workspace}</code>
      <p>Creating a new file signs out the previous browser session for this workspace.</p>
    </details>
  </form>;
}
