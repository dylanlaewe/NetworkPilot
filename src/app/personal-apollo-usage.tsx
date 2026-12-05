import type { personalLiveUsage } from "@/infrastructure/sqlite/personal-live-discovery";
import { refreshLivePersonalBalance, updateLivePersonalCreditSettings } from "./personal-apollo-actions";
import { personalApolloStatus } from "./personal-apollo-status";
import styles from "./system-command.module.css";

type Summary = ReturnType<typeof personalLiveUsage>;
const dateTime = (at: string) => new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
}).format(new Date(at));

export function PersonalApolloUsage({ live, summary, status }: {
  live: boolean;
  summary?: Summary;
  status?: string;
}) {
  const connection = !live ? "Simulation · disconnected"
    : !summary?.hasKey ? "Key unavailable or disabled"
    : summary.searchConnection?.status === "completed" ? "People Search connected"
    : summary.searchConnection?.reason === "provider-authorization-failed" ? "People Search scope or plan denied"
    : summary.searchConnection?.reason === "provider-authentication-failed" ? "Apollo key rejected"
    : summary.searchConnection?.reason === "provider-rate-limited" ? "Rate limited"
    : "Existing key configured · search unverified";
  const displayedBalance = summary?.balance;
  const feedback = personalApolloStatus(status);
  return <details id="apollo-usage" open={live || Boolean(status) || undefined}>
    <summary><span>Apollo usage</span><strong>{connection}</strong></summary>
    <div>
      {feedback ? <p role="status">{feedback}</p> : null}
      <dl>
        <div><dt>Lead credits remaining</dt><dd>{displayedBalance?.leadCreditsRemaining ?? "Unknown"}</dd></div>
        <div><dt>Live user searches</dt><dd>{summary?.searches ?? 0}</dd></div>
        <div><dt>Provider requests</dt><dd>{summary?.requests ?? 0}</dd></div>
        <div><dt>Enrichment requests</dt><dd>{summary?.enrichments ?? 0}</dd></div>
        <div><dt>Confirmed enrichment credits</dt><dd>{summary?.confirmed ?? 0}</dd></div>
        <div><dt>Enrichments with unknown cost</dt><dd>{summary?.unknown ?? 0}</dd></div>
      </dl>
      {displayedBalance ? <p>Apollo team balance observed {dateTime(displayedBalance.observedAt)} ET. Billing cycle ends {dateTime(displayedBalance.cycleEnd!)} ET.</p> :
        <p>{live ? "A fresh Apollo balance is unavailable. API rate limits are separate from credit allowances." :
          "Fictional searches and enrichments make zero Apollo requests and use zero Apollo credits."}</p>}
      {live ? <>
        {summary?.balanceConnection?.status === "failed" && summary.balanceConnection.reason ? <p>{personalApolloStatus(summary.balanceConnection.reason)}</p> : null}
        <form action={refreshLivePersonalBalance}>
          <button disabled={!summary?.hasKey}>Refresh credit balance</button>
        </form>
        <form action={updateLivePersonalCreditSettings}>
          <label><input type="checkbox" name="includedOnly" value="confirmed" defaultChecked={summary?.allowed} /> I verified that standard API work-email lookups use my included credits and cannot create additional charges on this plan.</label>
          <p>Review <a href="https://knowledge.apollo.io/hc/en-us/articles/4677130104333-Customize-and-Manage-Your-Apollo-Plan" target="_blank" rel="noreferrer">Apollo Plan &amp; billing</a> first. Each lookup requires a fresh positive lead-credit balance.</p>
          <button>Save enrichment permission</button>
        </form>
      </> : null}
      <h3>Request ledger</h3>
      {summary?.rows.length === 30 ? <p>Showing the 30 most recent operations. The totals cover all recorded operations.</p> : null}
      {summary?.rows.length ? <div className={styles.apolloLedger}>
        <table>
          <thead><tr><th scope="col">Time (ET)</th><th scope="col">Operation / endpoint</th><th scope="col">Outcome</th><th scope="col">Credits</th></tr></thead>
          <tbody>{summary.rows.map(row => <tr key={row.id}>
            <td>{dateTime(row.at)}</td>
            <td>{row.operation}<br /><small>{row.endpoint}</small>{row.searchId || row.operation === "search" ? <><br /><small>Search {(row.searchId ?? row.id).slice(0, 8)}</small></> : null}</td>
            <td>{row.status} · {row.requests} request{row.requests === 1 ? "" : "s"}{row.reason ? <><br /><small>{row.reason.replaceAll("-", " ")}</small></> : null}</td>
            <td>{row.creditBasis === "documented-zero" ? "0 · documented" :
              row.credits !== null ? `${row.credits} · Apollo reported` :
              row.requests === 0 ? "No enrichment requested" : `Unknown · estimated maximum ${row.estimate}`}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No live Apollo operations recorded.</p>}
    </div>
  </details>;
}
