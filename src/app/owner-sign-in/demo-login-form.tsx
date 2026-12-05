import styles from "../personal-info/personal-info.module.css";

export function DemoLoginForm({ creating, error }: { creating: boolean; error?: string }) {
  const errors: Record<string, string> = {
    rules: "Choose a username with 3–32 letters, numbers, dots, hyphens, or underscores, and enter the same password of at least 12 characters twice.",
    invalid: "The demo username or password didn’t match.",
    limited: "Too many attempts. Wait a minute and try again.",
    exists: "A demo login already exists. Sign in with those credentials.",
    setup: "The demo sign-in couldn’t be completed. Try again.",
  };
  const message = error && Object.hasOwn(errors, error) ? errors[error] : "";
  return <form action="/owner-sign-in/demo" method="post" className={styles.signInForm}>
    <input type="hidden" name="intent" value={creating ? "create" : "login"} />
    {creating && <p>Choose credentials just for this fictional workspace. You’ll use them to sign in again on this Mac.</p>}
    <label className={styles.field}>Demo username
      <input name="username" required minLength={3} maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} />
    </label>
    <label className={styles.field}>Demo password
      <input name="password" type="password" required minLength={creating ? 12 : undefined} maxLength={128} autoComplete={creating ? "new-password" : "current-password"} />
      {creating && <small>Use at least 12 characters.</small>}
    </label>
    {creating && <label className={styles.field}>Confirm demo password
      <input name="repeat" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
    </label>}
    {message && <p className={styles.error} role="alert">{message}</p>}
    <button className={styles.primary}>{creating ? "Create demo login" : "Sign in"}</button>
  </form>;
}
