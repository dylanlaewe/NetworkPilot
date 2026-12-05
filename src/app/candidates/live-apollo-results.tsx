import Link from "next/link";
import { personalSearchName } from "@/domain/candidates/personal-live-search";
import { BUCKET_LABELS } from "@/domain/recipient-buckets";
import type { readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { createLivePersonalDraft, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import { PersonalApolloLookup } from "@/app/personal-apollo-lookup";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

export function LiveApolloResults({ search, includedOnly, drafted, details, viewBucket }: {
  search: NonNullable<ReturnType<typeof readPersonalSearch>>;
  includedOnly: boolean;
  drafted: ReadonlySet<string>;
  details: ReadonlyMap<string, {name: string; verified: boolean}>;
  viewBucket: string;
}) {
  return <section className={styles.liveApolloResults} aria-label="Apollo search results">
    <header>
      <h2>Search results</h2>
      <p>Page {search.page} · {search.matches.length} {search.matches.length === 1 ? "match" : "matches"}</p>
    </header>
    {!search.matches.length ? <p>No matches on this page. {search.next ? "Try the next page or change your filters." : "Change the titles, groups, or filters and search again."}</p> : null}
    <ul>
      {search.matches.map(({ record, bucket = search.bucket }) => {
        const personId = record.providerRecordId;
        const id = `zz-import:apollo:${personId}`;
        const contact = details.get(personId);
        return <li key={personId}>
          <div>
            <strong>{contact?.name ?? personalSearchName(record)}</strong>
            <p>{record.currentTitle} · {record.currentOrganization.name}</p>
            <small>{BUCKET_LABELS[bucket]}</small>
          </div>
          <div className={styles.personalResultActions}>
            {drafted.has(id) ? <Link href={`/drafts?${new URLSearchParams({bucket, candidate: id})}`} className={transaction.secondary}>Open draft</Link> :
              <form action={createLivePersonalDraft}>
                <input type="hidden" name="personId" value={personId} />
                <input type="hidden" name="searchId" value={search.id} />
                <input type="hidden" name="bucket" value={bucket} />
                <input type="hidden" name="returnBucket" value={viewBucket} />
                <button className={transaction.primary}>Create draft</button>
              </form>}
            {search.criteria && !contact ? <PersonalApolloLookup searchId={search.id} personId={personId} bucket={viewBucket} includedOnly={includedOnly} /> : null}
          </div>
        </li>;
      })}
    </ul>
    <footer>
      {search.previous ? <Link href={`/candidates?${new URLSearchParams({bucket: viewBucket, findMore: "true", liveSearch: search.previous})}`}>Previous page</Link> : null}
      {search.next ? <form action={searchLivePersonalCandidates}>
        <input type="hidden" name="confirmation" value="confirmed" />
        <input type="hidden" name="bucket" value={viewBucket} />
        <input type="hidden" name="requestId" value={crypto.randomUUID()} />
        <input type="hidden" name="previous" value={search.id} />
        <button className={transaction.secondary}>Load next page</button>
      </form> : null}
    </footer>
  </section>;
}
