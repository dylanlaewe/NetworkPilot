import Link from "next/link";
import { revealLivePersonalEmail } from "@/app/personal-apollo-actions";
import styles from "@/app/transactional-surface.module.css";

export function PersonalApolloLookup({ searchId, personId, bucket, includedOnly, fromDraft }: {
  searchId: string; personId: string; bucket: string; includedOnly: boolean; fromDraft?: boolean;
}) {
  return <details>
    <summary>Look up contact details</summary>
    {includedOnly ? <form action={revealLivePersonalEmail}>
      <p>Apollo may use one included credit to look up the full name and work email.</p>
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="searchId" value={searchId} />
      <input type="hidden" name="bucket" value={bucket} />
      {fromDraft ? <input type="hidden" name="fromDraft" value="true" /> : null}
      <button className={styles.secondary} name="confirmation" value="included-credit-confirmed">Confirm lookup</button>
    </form> : <p>Enable included-credit lookups in <Link href="/#apollo-usage">Apollo usage</Link> to continue.</p>}
  </details>;
}
