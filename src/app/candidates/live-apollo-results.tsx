import Link from "next/link";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { isPersonalNaicsCode } from "@/domain/candidates/personal-industries";
import type { readPersonalFindResult, readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { createLivePersonalDraft, prepareSelectedPersonalDrafts, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import { personalMatchReason } from "@/domain/candidates/personal-live-search";
import type { CandidateSourceRecord } from "@/domain/candidates/types";
import { PrepareDraftsButton } from "./prepare-drafts-button";
import { PersonalResultRow } from "./personal-result-row";
import { PersonalFindSummary } from "./personal-find-summary";
import { personalApolloStatus } from "@/app/personal-apollo-status";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

type Search = NonNullable<ReturnType<typeof readPersonalSearch>>;

export function LiveApolloResults({ byGroup, drafted, details, viewBucket, retained, errors, freePage, selected, findRunId, groupsSearched, batchEnabled, prepareStatus, findRun }: {
  byGroup: Partial<Record<RecipientBucket, Search>>;
  drafted: ReadonlySet<string>;
  details: ReadonlyMap<string, {name: string; email: string; dismissed:boolean; title:string; company:string; source: CandidateSourceRecord}>;
  viewBucket: RecipientBucket | "all";
  retained: string[];
  errors: Partial<Record<RecipientBucket, string>>;
  freePage: boolean;
  selected?: Array<{search:Search;personId:string;bucket:RecipientBucket}>;
  findRunId?: string;
  groupsSearched?: RecipientBucket[];
  batchEnabled?: boolean;
  prepareStatus?: string;
  findRun?: ReturnType<typeof readPersonalFindResult>;
}) {
  const groups = viewBucket === "all" ? groupsSearched ?? RECIPIENT_BUCKETS.filter(group => byGroup[group] || errors[group]) : [viewBucket];
  if (!groups.length) return null;
  if (findRunId && viewBucket !== "all" && !groupsSearched?.includes(viewBucket))
    return <section className={styles.liveApolloResults} aria-label="Apollo search results"><h2>Search results</h2><p>Use Find people to search this group.</p></section>;
  const seen = new Set<string>();
  const showSummary = findRun?.target && (viewBucket === "all" || groupsSearched?.length === 1);
  const readyToSelect = selected?.filter(({ search, personId, bucket }) =>
    groups.includes(bucket) && details.get(`${search.id}:${personId}`)?.dismissed === false);
  const selectionForm = batchEnabled && findRunId && (readyToSelect?.length ?? 0) > 1 ? "prepare-personal-drafts" : undefined;
  return <section id="personal-search-results" className={styles.liveApolloResults} aria-label="Apollo search results">
    <header><h2>Search results</h2>
      {selectionForm && <form id={selectionForm} action={prepareSelectedPersonalDrafts}>
        <input type="hidden" name="findRun" value={findRunId} />
        <input type="hidden" name="bucket" value={viewBucket} />
        <PrepareDraftsButton />
      </form>}
    </header>
    {showSummary && findRun ? <PersonalFindSummary result={findRun} /> : null}
    {!showSummary && findRun?.status && <p role="status">{personalApolloStatus(findRun.status)}</p>}
    {prepareStatus && <p role="status">{prepareStatus === "empty" ? "Select at least one person to prepare drafts."
      : prepareStatus === "unavailable" ? "None of the selected contacts are still eligible for a draft."
        : "Drafts could not be prepared. Your search results are still available."}</p>}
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
        {!ready.length && !error && (findRunId ? (!(showSummary && groups.length === 1) && <p>No draftable contacts in this group.</p>) : !search ? <p>Use Find people to search this group.</p> : <p>
          No draftable contacts. {!matches.length ? "No matching people on this page." :
            freePage || (search?.page ?? 0) > 1 ? "No previously verified contacts on this page." : "No matching contacts have both a verified full name and work email."}
          {!matches.length && search?.criteria?.industries.some(value => !isPersonalNaicsCode(value)) ? " If you entered an industry, check Apollo’s exact label or choose a NAICS suggestion." : null}
        </p>)}
        {ready.length ? <ul>{ready.map(({personId,contact,source}) => {
          const id = `zz-import:apollo:${personId}`;
          return <PersonalResultRow key={personId} searchId={source.id} personId={personId} dismissed={contact.dismissed}>
            <div><strong>{contact.name}</strong><p>{contact.email}</p><p>{contact.title} · {contact.company}</p>
              <small>{personalMatchReason(source.criteria, bucket, contact.title, contact.source.currentOrganization)}</small>
            </div>
            <div className={styles.personalResultActions}>
              {selectionForm && <label className={styles.prepareDraftSelect}>
                <input type="checkbox" name="people" value={personId} form={selectionForm} aria-label={`Select ${contact.name} for review`} /> Select
              </label>}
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
