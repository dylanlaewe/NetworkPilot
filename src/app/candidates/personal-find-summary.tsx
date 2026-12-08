import type { readPersonalFindResult } from "@/infrastructure/sqlite/personal-live-discovery";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import styles from "./candidates-command.module.css";

type FindResult = NonNullable<ReturnType<typeof readPersonalFindResult>>;

export function PersonalFindSummary({ result }: { result: FindResult }) {
  const count = result.selected?.length ?? 0;
  const noVerifiedContact = result.excluded?.noVerifiedContact ?? 0;
  const scopeChanged = result.excluded?.scopeChanged ?? 0;
  const missed = count < (result.target ?? 0);
  const hasExclusions = noVerifiedContact > 0 || scopeChanged > 0;
  const explanation = hasExclusions && result.status === "personal-apollo-no-verified-results"
    ? null : personalApolloStatus(result.status);

  return <div className={styles.personalFindSummary} role="status">
    <p><strong>{count === 0 ? "No contacts ready for drafts" : `Found ${count} of ${result.target} ready for drafts`}</strong></p>
    {missed && noVerifiedContact > 0 && <p>{noVerifiedContact} without a verified full name or work email</p>}
    {missed && scopeChanged > 0 && <p>{scopeChanged} whose employer or role didn’t match on verification</p>}
    {explanation && <p>{explanation}</p>}
    {missed && !explanation && !Object.keys(result.errors).length &&
      <p>{count > 0 ? "Create a draft from the results below or adjust your search." : "Try another role or adjust your filters."}</p>}
  </div>;
}
