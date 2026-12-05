import Link from "next/link";
import { checkLivePersonalBalance, revealLivePersonalEmail } from "@/app/personal-apollo-actions";
import type { personalLookupAvailability } from "@/infrastructure/sqlite/personal-live-discovery";
import styles from "@/app/transactional-surface.module.css";

export type ApolloLookupAvailability = ReturnType<typeof personalLookupAvailability>;

export function PersonalApolloLookup({ searchId, personId, bucket, availability, fromDraft, retained = [] }: {
  searchId: string; personId: string; bucket: string; availability: ApolloLookupAvailability; fromDraft?: boolean; retained?: string[];
}) {
  const fields = <>
    <input type="hidden" name="personId" value={personId} />
    <input type="hidden" name="searchId" value={searchId} />
    <input type="hidden" name="bucket" value={bucket} />
    {retained.filter(id => id !== searchId).map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
    {fromDraft ? <input type="hidden" name="fromDraft" value="true" /> : null}
  </>;
  return <details>
    <summary>Look up work email / full name</summary>
    {availability === "ready" ? <form action={revealLivePersonalEmail}>
      <p>Apollo may use one included credit to look up the full name and work email.</p>
      {fields}
      <button className={styles.secondary} name="confirmation" value="included-credit-confirmed">Confirm lookup</button>
    </form> : null}
    {availability === "billing" ? <p>Confirm included credits and that paid overages and automatic purchases are off in <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "configuration" ? <p>The Personal Apollo key is missing or rejected. Check <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "scope" ? <p>Apollo denied access to its credit balance. Check account and key permissions in <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "reconcile" ? <p>Resolve the earlier uncertain lookup in <Link href="/#apollo-usage">Apollo usage</Link> first.</p> : null}
    {availability === "fictional" ? <p>Work-email lookup is disabled in the fictional rehearsal.</p> : null}
    {availability === "balance" || availability === "empty" || availability === "rate" ? <form action={checkLivePersonalBalance}>
      <p>{availability === "empty" ? "Apollo last reported zero lead credits." : availability === "rate" ? "Apollo rate-limited the balance check. Wait before refreshing." : "A current balance is required before lookup."}</p>
      {fields}
      <button className={styles.secondary}>Check included balance</button>
    </form> : null}
  </details>;
}
