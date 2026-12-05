import Link from "next/link";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { isPersonalNaicsCode } from "@/domain/candidates/personal-industries";
import type { readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { createLivePersonalDraft, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import { PersonalSearchEmailCheck, type ApolloLookupAvailability } from "@/app/personal-apollo-lookup";
import { PersonalResultRow } from "./personal-result-row";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

type Search = NonNullable<ReturnType<typeof readPersonalSearch>>;

export function LiveApolloResults({ byGroup, availability, drafted, details, viewBucket, retained, errors, lookupMaximum }: {
  byGroup: Partial<Record<RecipientBucket, Search>>;
  availability: ApolloLookupAvailability;
  drafted: ReadonlySet<string>;
  details: ReadonlyMap<string, {name: string; email: string; dismissed:boolean}>;
  viewBucket: RecipientBucket | "all";
  retained: string[];
  errors: Partial<Record<RecipientBucket, string>>;
  lookupMaximum: number;
}) {
  const groups = viewBucket === "all" ? RECIPIENT_BUCKETS.filter(group => byGroup[group] || errors[group]) : [viewBucket];
  if (!groups.length) return null;
  const seen = new Set<string>();
  return <section className={styles.liveApolloResults} aria-label="Apollo search results">
    <header><h2>Search results</h2></header>
    <section id="verified-work-emails" aria-label="Work email verification">
      <PersonalSearchEmailCheck bucket={viewBucket} availability={availability} retained={retained} maximum={lookupMaximum} />
    </section>
    {groups.map(bucket => {
      const search = byGroup[bucket], error = errors[bucket];
      const matches = (search?.matches ?? []).filter(match => {
        if ((match.bucket ?? search?.bucket) !== bucket || seen.has(match.record.providerRecordId)) return false;
        seen.add(match.record.providerRecordId);
        return true;
      });
      const others = retained.filter(id => id !== search?.id);
      const ready = matches.filter(({record}) => details.has(record.providerRecordId));
      const visible = ready.filter(({record}) => !details.get(record.providerRecordId)?.dismissed).length;
      const partial = matches.length - ready.length;
      const href = (id: string) => `/candidates?${new URLSearchParams([["bucket",viewBucket],["findMore","true"], ...others.map(value => ["liveSearch",value]),["liveSearch",id]])}`;
      return <section key={bucket} className={styles.personalResultsGroup} aria-label={BUCKET_LABELS[bucket]}>
        <header><h3>{BUCKET_LABELS[bucket]}</h3>{search ? <small>Page {search.page} · {visible} ready{partial ? ` · ${partial} without verified details` : ""}</small> : null}</header>
        {error ? <p role="status">{personalApolloStatus(error)}</p> : null}
        {!search ? (error ? null : <p>Use Find people to search this group.</p>) : !matches.length ? <p>No {BUCKET_LABELS[bucket].toLowerCase()} matched on this page. {search.next ? "Try the next page or change the filters." : search.criteria?.industries.some(value => !isPersonalNaicsCode(value)) ? "If you typed an industry name, check Apollo’s exact label or choose a NAICS suggestion." : "Change the roles or filters to try again."}</p> : null}
        {partial ? <details className={styles.personalPartialResults}><summary>View {partial} unverified {partial === 1 ? "match" : "matches"}</summary><ul>{matches.filter(({record}) => !details.has(record.providerRecordId)).map(({record}) =>
          <li key={record.providerRecordId}>{record.currentTitle} · {record.currentOrganization.name}</li>)}</ul></details> : null}
        {search && ready.length ? <ul>{ready.map(({record}) => {
          const personId = record.providerRecordId;
          const id = `zz-import:apollo:${personId}`;
          const contact = details.get(personId)!;
          return <PersonalResultRow key={personId} searchId={search.id} personId={personId} dismissed={contact.dismissed}>
            <div><strong>{contact.name}</strong><p>{contact.email}</p><p>{record.currentTitle} · {record.currentOrganization.name}</p></div>
            <div className={styles.personalResultActions}>
              {drafted.has(id) ? <Link href={`/drafts?${new URLSearchParams({bucket, candidate:id})}`} className={`${transaction.secondary} ${styles.liveSecondary}`}>Open draft</Link> :
                <form action={createLivePersonalDraft}>
                  <input type="hidden" name="personId" value={personId} />
                  <input type="hidden" name="searchId" value={search.id} />
                  <input type="hidden" name="bucket" value={bucket} />
                  <input type="hidden" name="returnBucket" value={viewBucket} />
                  {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
                  <button className={`${transaction.primary} ${styles.livePrimary}`}>Create draft</button>
                </form>}
            </div>
          </PersonalResultRow>;
        })}</ul> : null}
        {search && (search.previous || search.next) ? <footer className={styles.personalPagination}>
          {search.previous ? <Link href={href(search.previous)}>Previous page</Link> : <span aria-disabled="true">Previous page</span>}
          {search?.next ? <form action={searchLivePersonalCandidates}>
            <input type="hidden" name="confirmation" value="confirmed" />
            <input type="hidden" name="bucket" value={viewBucket} />
            <input type="hidden" name="requestId" value={crypto.randomUUID()} />
            <input type="hidden" name="previous" value={search.id} />
            {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
            <button>Next page</button>
          </form> : <span aria-disabled="true">Next page</span>}
        </footer> : null}
      </section>;
    })}
  </section>;
}
