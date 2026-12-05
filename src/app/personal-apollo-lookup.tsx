import Link from "next/link";
import { checkLivePersonalBalance, verifyLivePersonalSearch } from "@/app/personal-apollo-actions";
import type { personalLookupAvailability } from "@/infrastructure/sqlite/personal-live-discovery";
import styles from "@/app/transactional-surface.module.css";
import candidateStyles from "@/app/candidates/candidates-command.module.css";

export type ApolloLookupAvailability = ReturnType<typeof personalLookupAvailability>;

export function PersonalSearchEmailCheck({ bucket, availability, retained, maximum }: {
  bucket: string; availability: ApolloLookupAvailability; retained: string[]; maximum: number;
}) {
  const fields = <>
    <input type="hidden" name="bucket" value={bucket} />
    {retained.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
  </>;
  if (!maximum) return null;
  return <div className={candidateStyles.personalVerify}>
    <strong>Verify work emails</strong>
    {availability === "ready" ? <form action={verifyLivePersonalSearch}>
      {fields}
      <input type="hidden" name="requestId" value={crypto.randomUUID()} />
      <label>Verify up to <select name="limit" defaultValue="1">
        {Array.from({length: maximum}, (_, index) => index + 1).map(count => <option key={count}>{count}</option>)}
      </select> people</label>
      <p>Apollo may use up to one included lead credit per person. Verified contacts are reused.</p>
      <button className={`${styles.secondary} ${candidateStyles.liveSecondary}`} name="confirmation" value="included-credit-confirmed">Verify work emails</button>
    </form> : null}
    {availability === "billing" ? <p>Confirm the lookup uses included credits with no additional charge in <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "configuration" ? <p>The Personal Apollo key is missing or rejected. Check <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "scope" ? <p>Apollo denied the balance check. Check account and key permissions in <Link href="/#apollo-usage">Apollo usage</Link>.</p> : null}
    {availability === "reconcile" ? <p>Resolve the earlier uncertain lookup in <Link href="/#apollo-usage">Apollo usage</Link> first.</p> : null}
    {availability === "fictional" ? <p>Live work-email checks are unavailable in the fictional rehearsal.</p> : null}
    {availability === "balance" || availability === "empty" || availability === "rate" ? <form action={checkLivePersonalBalance}>
      <p>{availability === "empty" ? "Apollo last reported zero lead credits." : availability === "rate" ? "Apollo rate-limited the balance check. Wait before refreshing." : "Check the current included balance to continue."}</p>
      {fields}
      <button className={`${styles.secondary} ${candidateStyles.liveSecondary}`}>Check included balance</button>
    </form> : null}
  </div>;
}
