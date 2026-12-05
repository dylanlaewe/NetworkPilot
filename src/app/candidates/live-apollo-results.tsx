import Link from "next/link";
import { personalSearchName } from "@/domain/candidates/personal-live-search";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import type { readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { createLivePersonalDraft, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import { PersonalApolloLookup, type ApolloLookupAvailability } from "@/app/personal-apollo-lookup";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

type Search = NonNullable<ReturnType<typeof readPersonalSearch>>;

export function LiveApolloResults({ byGroup, availability, drafted, details, viewBucket, retained, errors }: {
  byGroup: Partial<Record<RecipientBucket, Search>>;
  availability: ApolloLookupAvailability;
  drafted: ReadonlySet<string>;
  details: ReadonlyMap<string, {name: string; verified: boolean}>;
  viewBucket: RecipientBucket | "all";
  retained: string[];
  errors: Partial<Record<RecipientBucket, string>>;
}) {
  const groups = viewBucket === "all" ? RECIPIENT_BUCKETS.filter(group => byGroup[group] || errors[group]) : [viewBucket];
  if (!groups.length) return null;
  const seen = new Set<string>();
  return <section className={styles.liveApolloResults} aria-label="Apollo search results">
    <header><h2>Search results</h2></header>
    {groups.map(bucket => {
      const search = byGroup[bucket], error = errors[bucket];
      const matches = (search?.matches ?? []).filter(match => {
        if ((match.bucket ?? search?.bucket) !== bucket || seen.has(match.record.providerRecordId)) return false;
        seen.add(match.record.providerRecordId);
        return true;
      });
      const others = retained.filter(id => id !== search?.id);
      const href = (id: string) => `/candidates?${new URLSearchParams([["bucket",viewBucket],["findMore","true"], ...others.map(value => ["liveSearch",value]),["liveSearch",id]])}`;
      return <section key={bucket} className={styles.personalResultsGroup} aria-label={BUCKET_LABELS[bucket]}>
        <header><h3>{BUCKET_LABELS[bucket]}</h3>{search ? <small>Page {search.page} · {matches.length} {matches.length === 1 ? "match" : "matches"}</small> : null}</header>
        {error ? <p role="status">{personalApolloStatus(error)}</p> : null}
        {!search ? (error ? null : <p>Use Find people to search this group.</p>) : !matches.length ? <p>No {BUCKET_LABELS[bucket].toLowerCase()} matched on this page. {search.next ? "Try the next page or change the filters." : search.criteria?.industries.length ? "Apollo requires exact industry names. No matches can also mean a name isn’t recognized." : "Change the roles or filters to try again."}</p> : null}
        {search && matches.length ? <ul>{matches.map(({record}) => {
          const personId = record.providerRecordId;
          const id = `zz-import:apollo:${personId}`;
          const contact = details.get(personId);
          return <li key={personId}>
            <div><strong>{contact?.name ?? personalSearchName(record)}</strong><p>{record.currentTitle} · {record.currentOrganization.name}</p></div>
            <div className={styles.personalResultActions}>
              {drafted.has(id) ? <Link href={`/drafts?${new URLSearchParams({bucket, candidate:id})}`} className={transaction.secondary}>Open draft</Link> :
                <form action={createLivePersonalDraft}>
                  <input type="hidden" name="personId" value={personId} />
                  <input type="hidden" name="searchId" value={search.id} />
                  <input type="hidden" name="bucket" value={bucket} />
                  <input type="hidden" name="returnBucket" value={viewBucket} />
                  {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
                  <button className={transaction.primary}>Create draft</button>
                </form>}
              {!contact ? <PersonalApolloLookup searchId={search.id} personId={personId} bucket={viewBucket} availability={availability} retained={retained} /> :
                <small>{contact.verified ? "Work email verified" : "Lookup returned no verified work email"}</small>}
            </div>
          </li>;
        })}</ul> : null}
        <footer>
          {search?.previous ? <Link href={href(search.previous)}>Previous page</Link> : null}
          {search?.next ? <form action={searchLivePersonalCandidates}>
            <input type="hidden" name="confirmation" value="confirmed" />
            <input type="hidden" name="bucket" value={viewBucket} />
            <input type="hidden" name="requestId" value={crypto.randomUUID()} />
            <input type="hidden" name="previous" value={search.id} />
            {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
            <button className={transaction.secondary}>Load next {viewBucket === "all" ? BUCKET_LABELS[bucket].toLowerCase() + " " : ""}page</button>
          </form> : null}
        </footer>
      </section>;
    })}
  </section>;
}
