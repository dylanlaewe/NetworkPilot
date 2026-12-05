import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import type { PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import { searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

export function PersonalLiveSearchForm({ initial, bucket, available }: {
  initial?: PersonalLiveSearchCriteria; bucket?: RecipientBucket; available: boolean;
}) {
  if (!available) return <p role="status">Apollo is unavailable. Check the connection in Settings.</p>;
  const selected = initial?.groups ?? (bucket ? [bucket] : RECIPIENT_BUCKETS);
  return <form className={styles.personalSearch} action={searchLivePersonalCandidates}>
    <input type="hidden" name="confirmation" value="confirmed" />
    <input type="hidden" name="requestId" value={crypto.randomUUID()} />
    <input type="hidden" name="bucket" value={bucket ?? "all"} />
    <h2>Find people</h2>
    <fieldset className={styles.personalSearchGroups}>
      <legend>Who do you want to meet?</legend>
      {RECIPIENT_BUCKETS.map(group => <label key={group}>
        <input type="checkbox" name="groups" value={group} defaultChecked={selected.includes(group)} /> {BUCKET_LABELS[group]}
      </label>)}
    </fieldset>
    <div className={styles.personalSearchFilters}>
      <label>Job titles<input className={transaction.field} name="title" required maxLength={600}
        defaultValue={initial?.titles.join(", ")} placeholder="e.g. Product Analyst, Research Director" />
        <small>Separate exact titles with commas.</small></label>
      <label>Company <span>(optional)</span><input className={transaction.field} name="company" maxLength={160}
        defaultValue={initial?.company} placeholder="Company name or domain" /></label>
      <label>Industries <span>(optional)</span><input className={transaction.field} name="industry" maxLength={600}
        defaultValue={initial?.industries.join(", ")} placeholder="All industries" />
        <small>Separate Apollo industry names with commas.</small></label>
    </div>
    <div className={transaction.actions}><button className={transaction.primary}>Search Apollo</button></div>
  </form>;
}
