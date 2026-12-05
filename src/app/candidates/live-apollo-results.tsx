import Link from "next/link";
import type { readPersonalSearch } from "@/infrastructure/sqlite/personal-live-discovery";
import { revealLivePersonalEmail, searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import styles from "./candidates-command.module.css";
import transactionStyles from "@/app/transactional-surface.module.css";

export function LiveApolloResults({ search, includedOnly, imported }: {
  search: NonNullable<ReturnType<typeof readPersonalSearch>>;
  includedOnly: boolean;
  imported: ReadonlySet<string>;
}) {
  return <section className={styles.liveApolloResults} aria-label="Apollo search results">
    <header>
      <h2>Apollo results</h2>
      <p>{search.goal.role} · page {search.page} · {search.matches.length} relevant results</p>
    </header>
    {!search.matches.length ? <p>No relevant people on this page. Review exclusions, try the next page, or change the search filters.</p> : null}
    <ul>
      {search.matches.map(({ record, reason }) => {
        const id = `zz-import:apollo:${record.providerRecordId}`;
        return <li key={record.providerRecordId}>
          <div>
            <strong>{record.person.firstName} {record.person.lastName}</strong>
            <p>{record.currentTitle} · {record.currentOrganization.name}</p>
            <small>{reason}</small>
          </div>
          {imported.has(id) ? <Link href={`/candidates?bucket=${search.bucket}&selected=${encodeURIComponent(id)}`}>Review candidate</Link> :
            includedOnly ? <details>
              <summary>Check work email</summary>
              <p>Apollo may use one included lead credit, even without a verified address. The app checks the balance before requesting enrichment.</p>
              {!record.currentOrganization.domain ? <p>This result only has an employer name. It can move forward if Apollo confirms the same employer and returns a verified work address on its domain.</p> : null}
              <form action={revealLivePersonalEmail}>
                <input type="hidden" name="confirmation" value="included-credit-confirmed" />
                <input type="hidden" name="personId" value={record.providerRecordId} />
                <input type="hidden" name="searchId" value={search.id} />
                <input type="hidden" name="bucket" value={search.bucket} />
                <button className={transactionStyles.secondary}>Confirm included credit</button>
              </form>
            </details> : <small>Work-email enrichment requires included-only billing. <Link href="/#apollo-usage">Apollo usage</Link></small>}
        </li>;
      })}
    </ul>
    {Object.keys(search.exclusions).length ? <details>
      <summary>Excluded this page</summary>
      <ul>{Object.entries(search.exclusions).map(([label, count]) => <li key={label}>{count} · {label}</li>)}</ul>
    </details> : null}
    <footer>
      {search.previous ? <Link href={`/candidates?bucket=${search.bucket}&findMore=true&liveSearch=${encodeURIComponent(search.previous)}`}>Previous page</Link> : null}
      {search.next ? <form action={searchLivePersonalCandidates}>
        <input type="hidden" name="confirmation" value="confirmed" />
        <input type="hidden" name="bucket" value={search.bucket} />
        <input type="hidden" name="goalId" value={search.goal.id} />
        <input type="hidden" name="requestId" value={crypto.randomUUID()} />
        <input type="hidden" name="previous" value={search.id} />
        <button className={transactionStyles.secondary}>Load next page</button>
      </form> : null}
    </footer>
  </section>;
}
