import Link from "next/link";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { isPersonalNaicsCode } from "@/domain/candidates/personal-industries";
import type { readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { createLivePersonalDraft, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import { PersonalResultRow } from "./personal-result-row";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

type Search = NonNullable<ReturnType<typeof readPersonalSearch>>;

export function LiveApolloResults({ byGroup, drafted, details, viewBucket, retained, errors, freePage, selected, findRunId, groupsSearched }: {
  byGroup: Partial<Record<RecipientBucket, Search>>;
  drafted: ReadonlySet<string>;
  details: ReadonlyMap<string, {name: string; email: string; dismissed:boolean; title:string; company:string}>;
  viewBucket: RecipientBucket | "all";
  retained: string[];
  errors: Partial<Record<RecipientBucket, string>>;
  freePage: boolean;
  selected?: Array<{search:Search;personId:string;bucket:RecipientBucket}>;
  findRunId?: string;
  groupsSearched?: RecipientBucket[];
}) {
  const groups = viewBucket === "all" ? groupsSearched ?? RECIPIENT_BUCKETS.filter(group => byGroup[group] || errors[group]) : [viewBucket];
  if (!groups.length) return null;
  if (findRunId && viewBucket !== "all" && !groupsSearched?.includes(viewBucket))
    return <section className={styles.liveApolloResults} aria-label="Apollo search results"><h2>Search results</h2><p>Use Find people to search this group.</p></section>;
  const seen = new Set<string>();
  return <section className={styles.liveApolloResults} aria-label="Apollo search results">
    <header><h2>Search results</h2></header>
    {groups.map(bucket => {
      const search = byGroup[bucket], error = errors[bucket];
      const matches = (search?.matches ?? []).filter(match => (match.bucket ?? search?.bucket) === bucket);
      const others = retained.filter(id => id !== search?.id);
      const candidates = selected?.filter(entry=>entry.bucket===bucket) ??
        (search ? matches.map(({record})=>({personId:record.providerRecordId,search})) : []);
      const ready = candidates.flatMap(({personId,search:source}) => {
        const contact = details.get(`${source.id}:${personId}`);
        if (!contact || seen.has(personId)) return [];
        seen.add(personId);
        return [{personId,contact,source}];
      });
      const visible = ready.filter(({contact}) => !contact.dismissed).length;
      const href = (id: string) => `/candidates?${new URLSearchParams([["bucket",viewBucket],["findMore","true"], ...others.map(value => ["liveSearch",value]),["liveSearch",id]])}`;
      return <section key={bucket} className={styles.personalResultsGroup} aria-label={BUCKET_LABELS[bucket]}>
        <header><h3>{BUCKET_LABELS[bucket]}</h3>{visible > 0 ? <small>{visible} ready for drafts</small> : null}</header>
        {error ? <p role="status">{personalApolloStatus(error)}</p> : null}
        {!ready.length && findRunId ? <p>No draftable contacts in this group.</p> : !search && !ready.length ? (error ? <p>No draftable contacts.</p> : <p>Use Find people to search this group.</p>) : !ready.length ? <p>
          No draftable contacts. {!matches.length ? "No matching people on this page." :
            freePage || (search?.page ?? 0) > 1 ? "No previously verified contacts on this page." : "No matching contacts have both a verified full name and work email."}
          {!matches.length && search?.criteria?.industries.some(value => !isPersonalNaicsCode(value)) ? " If you entered an industry, check Apollo’s exact label or choose a NAICS suggestion." : null}
        </p> : null}
        {ready.length ? <ul>{ready.map(({personId,contact,source}) => {
          const id = `zz-import:apollo:${personId}`;
          return <PersonalResultRow key={personId} searchId={source.id} personId={personId} dismissed={contact.dismissed}>
            <div><strong>{contact.name}</strong><p>{contact.email}</p><p>{contact.title} · {contact.company}</p></div>
            <div className={styles.personalResultActions}>
              {drafted.has(id) ? <Link href={`/drafts?${new URLSearchParams({bucket, candidate:id})}`} className={`${transaction.secondary} ${styles.liveSecondary}`}>Open draft</Link> :
                <form action={createLivePersonalDraft}>
                  <input type="hidden" name="personId" value={personId} />
                  <input type="hidden" name="searchId" value={source.id} />
                  <input type="hidden" name="bucket" value={bucket} />
                  <input type="hidden" name="returnBucket" value={viewBucket} />
                  {findRunId ? <input type="hidden" name="findRun" value={findRunId} /> : null}
                  {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
                  <button className={`${transaction.primary} ${styles.livePrimary}`}>Create draft</button>
                </form>}
            </div>
          </PersonalResultRow>;
        })}</ul> : null}
        {!findRunId && search && (search.previous || search.next) ? <footer className={styles.personalPagination}>
          {search.previous ? <Link href={href(search.previous)}>Previous page</Link> : <span aria-disabled="true">Previous page</span>}
          {search?.next ? <form action={searchLivePersonalCandidates}>
            <input type="hidden" name="confirmation" value="confirmed" />
            <input type="hidden" name="bucket" value={viewBucket} />
            <input type="hidden" name="requestId" value={crypto.randomUUID()} />
            <input type="hidden" name="previous" value={search.id} />
            {others.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
            <button>Next page · free</button>
          </form> : <span aria-disabled="true">Next page</span>}
        </footer> : null}
      </section>;
    })}
  </section>;
}
