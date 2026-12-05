"use client";

import Link from "next/link";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { recordOutcome } from "@/app/today/actions";
import { syncGmailLifecycleNow } from "./actions";
import { Icon, type IconName } from "@/app/ui/glyph";
import type {
  GmailLifecyclePresentation,
  RelationshipWorkspaceEntry,
} from "@/infrastructure/sqlite/relationship-workspace";
import styles from "./sent-command.module.css";

const labels: Record<string, string> = {
  "awaiting-response": "Awaiting reply",
  replied: "Replied",
  "meeting-scheduled": "Meeting",
  declined: "Declined",
  "hard-bounce": "Bounced",
  "opt-out": "Opt-out",
  "no-response": "No response",
};
const filters = ["awaiting-response", "replied", "meeting-scheduled", "declined", "hard-bounce", "opt-out"];
const date = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value))
    : "—";
const elapsed = (sent: string | null) => {
  if (!sent) return "—";
  const days = Math.max(0, Math.floor((Date.now() - new Date(sent).getTime()) / 86_400_000));
  return days === 0 ? "Today" : days === 1 ? "1 day ago" : `${days} days ago`;
};
const relativeSync = (value: string | null) => {
  if (!value) return "Not synced yet";
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "Synced just now";
  if (minutes < 60) return `Synced ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `Synced ${hours}h ago` : `Synced ${Math.floor(hours / 24)}d ago`;
};
const bucketName = (bucket: string) => ({ recruiters: "Recruiters", peers: "Peers & practitioners", managers: "Managers & team leaders", executives: "Executives", ceos: "CEOs & presidents" })[bucket] ?? "Legacy / unclassified";

function OutcomeSubmitButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? "Updating…" : "Update outcome"}</button>;
}

function SyncButton({ label = "Sync now" }: { label?: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} aria-label={pending ? "Syncing Gmail" : label} title={label}><Icon name="refresh" /><span>{pending ? "Syncing…" : label}</span></button>;
}

function SyncStatus({ sync }: { sync: GmailLifecyclePresentation }) {
  if (!sync.enabled) return <div className={styles.syncStatus} data-state="quiet"><Icon name="clock" /><span>Gmail tracking is off</span><Link href="/">Settings</Link></div>;
  if (!sync.authorized) return <div className={styles.syncStatus} data-state="attention" role="status"><Icon name="attention" /><span>Reconnect Gmail to track replies and bounces</span><Link href="/gmail/reconnect">Reconnect</Link></div>;
  const needsAttention = sync.status === "needs-attention";
  return <div className={styles.syncStatus} data-state={needsAttention ? "attention" : "healthy"} role={needsAttention ? "status" : undefined}><Icon name={needsAttention ? "attention" : "check"} /><span>{needsAttention ? "Gmail sync needs attention" : relativeSync(sync.lastSuccessAt)}</span><form action={syncGmailLifecycleNow}><SyncButton label={needsAttention ? "Try sync again" : "Sync now"} /></form></div>;
}

function lifecycleIcon(row: RelationshipWorkspaceEntry): IconName {
  if (row.gmailLifecycleState === "uncertain") return "attention";
  if (row.outcome === "hard-bounce") return "bounce";
  if (row.outcome === "replied" || row.outcome === "meeting-scheduled") return "reply";
  return row.gmailLifecycleState === "sent" ? "check" : "clock";
}
const rowLabel = (row: RelationshipWorkspaceEntry) => row.gmailLifecycleState === "uncertain" ? "Needs review" : labels[row.outcome ?? "awaiting-response"];

function RelationshipRow({ row, selected, showHistoricalBucket, onOpen }: { row: RelationshipWorkspaceEntry; selected: boolean; showHistoricalBucket: boolean; onOpen: () => void }) {
  const pointer = useRef<{ id: number; startX: number; startY: number; horizontal: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const reset = () => { pointer.current = null; setOffset(0); };
  useEffect(() => { window.addEventListener("blur", reset); return () => window.removeEventListener("blur", reset); }, []);
  const end = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const shouldOpen = offset < -56;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    reset();
    if (shouldOpen) onOpen();
  };
  return <div className={styles.rowShell} data-selected={selected || undefined}>
    <span className={styles.swipeHint} aria-hidden="true"><Icon name="chevron" /> Open</span>
    <button id={`relationship-${row.operatorId}`} type="button" aria-pressed={selected} onClick={onOpen}
      onPointerDown={(event) => { if (event.pointerType !== "touch") return; pointer.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, horizontal: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={(event) => { const active = pointer.current; if (!active || active.id !== event.pointerId) return; const x = event.clientX - active.startX, y = event.clientY - active.startY; if (!active.horizontal && Math.abs(y) > Math.abs(x)) return; active.horizontal = true; setOffset(Math.max(-84, Math.min(0, x))); }}
      onPointerUp={end} onPointerCancel={reset} onLostPointerCapture={reset}
      style={{ "--swipe-offset": `${offset}px` } as CSSProperties}>
      <span className={styles.identity}>
        <strong>{row.redactedRecipient}</strong>
        <span className={styles.rowSubject}>{row.subject}</span>
        {showHistoricalBucket ? <small className={styles.bucket}>{row.historicalRecipientBucket?.bucket ? bucketName(row.historicalRecipientBucket.bucket) : "Legacy / unclassified"}</small> : null}
      </span>
      <span className={styles.state} data-outcome={row.outcome}><small>{elapsed(row.effectiveSentAt)}</small><span><Icon name={lifecycleIcon(row)} />{rowLabel(row)}</span></span>
      <span className={styles.rowOpen} aria-hidden="true"><Icon name="chevron" /></span>
    </button>
  </div>;
}

export function RelationshipWorkspace({ rows, total, hasAny = total > 0, outcome, initialSelectedId, showHistoricalBucket = false, bucket = "all", page = 1, pageCount = 1, sync, simulated = false }: { rows: RelationshipWorkspaceEntry[]; total: number; hasAny?: boolean; outcome?: string; initialSelectedId?: string; showHistoricalBucket?: boolean; bucket?: string; page?: number; pageCount?: number; sync: GmailLifecyclePresentation; simulated?: boolean }) {
  const [pending, setPending] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reader = useRef<HTMLElement>(null);
  const selected = useMemo(() => rows.find((row) => row.operatorId === selectedId) ?? rows[0] ?? null, [rows, selectedId]);
  const detailOpen = Boolean(selected && selected.operatorId === selectedId);
  useEffect(() => {
    reader.current?.scrollTo({ top: 0, behavior: "instant" });
    if (!detailOpen || !window.matchMedia("(max-width: 760px)").matches) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      heading.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [detailOpen, selected?.operatorId]);
  const closeDetail = () => {
    setSelectedId(null);
    requestAnimationFrame(() => {
      if (selected) document.getElementById(`relationship-${selected.operatorId}`)?.focus();
    });
  };
  const filterHref = (value: string) => { const params = new URLSearchParams(); if (value) params.set("outcome", value); if (bucket !== "all") params.set("bucket", bucket); const query = params.toString(); return `/sent${query ? `?${query}` : ""}`; };
  return <div className={styles.page} data-detail-open={detailOpen}>
    <header className={styles.header}><div><h1>Sent</h1><span>{simulated ? "Fictional test bench · simulated correspondence" : "Review sent messages and track what happens next."}</span></div><div className={styles.headerStatus}><strong>{total} {simulated ? "simulated" : "contacted"}</strong><details className={styles.mailboxStatus}><summary>Mailbox</summary><SyncStatus sync={sync} /></details></div></header>
    <div className={styles.filterBar}>
      <nav className={styles.filters} aria-label="Outcome filters"><Link data-outcome-href={filterHref("")} aria-current={!outcome ? "page" : undefined} href={filterHref("")}>All</Link>{filters.map((filter) => <Link data-outcome-href={filterHref(filter)} aria-current={outcome === filter ? "page" : undefined} key={filter} href={filterHref(filter)}>{labels[filter]}</Link>)}</nav>
      <label className={styles.mobileFilter}><span>Relationship view</span><select aria-label="Filter relationships by outcome" defaultValue={outcome ?? ""} disabled={pending} onChange={(event) => { const href = filterHref(event.currentTarget.value); setPending(true); document.querySelector<HTMLAnchorElement>(`a[data-outcome-href="${CSS.escape(href)}"]`)?.click(); }}><option value="">All relationships</option>{filters.map((filter) => <option key={filter} value={filter}>{labels[filter]}</option>)}</select></label>
      {pending ? <span className={styles.pending} role="status">Updating relationships…</span> : null}
    </div>
    {!rows.length ? <section className={styles.empty}><Icon name={hasAny ? "search" : "sent"} /><strong>{hasAny ? "No relationships match this view." : "No outreach sent yet."}</strong><p>{hasAny ? "Choose another recipient group or outcome to continue." : "Sent messages will settle here as durable relationship history."}</p></section> : <div className={styles.workspace}>
      <section className={styles.list} aria-label="Relationships">{rows.map((row) => <RelationshipRow key={row.operatorId} row={row} selected={selected?.operatorId === row.operatorId} showHistoricalBucket={showHistoricalBucket} onOpen={() => setSelectedId(row.operatorId)} />)}</section>
      {pageCount > 1 ? <nav className={styles.pagination} aria-label="Relationship pages">{page <= 1 ? <span aria-disabled="true">Previous</span> : <Link href={`${filterHref(outcome ?? "")}${filterHref(outcome ?? "").includes("?") ? "&" : "?"}page=${page - 1}`}>Previous</Link>}<span>Page {page} of {pageCount}</span>{page >= pageCount ? <span aria-disabled="true">Next</span> : <Link href={`${filterHref(outcome ?? "")}${filterHref(outcome ?? "").includes("?") ? "&" : "?"}page=${page + 1}`}>Next</Link>}</nav> : null}
      {selected ? <aside ref={reader} className={styles.inspector} aria-label={`Relationship with ${selected.redactedRecipient}`}><button className={styles.mobileBack} onClick={closeDetail}><Icon name="back" /> Sent</button>
        <div className={styles.readingContent} key={selected.operatorId}>
        <header className={styles.messageHeader}>
          <h2 ref={heading} tabIndex={-1}>{selected.redactedRecipient}</h2>
          <p>{selected.title} · {selected.company}</p>
          <p><Icon name={lifecycleIcon(selected)} /> {rowLabel(selected)} · {date(selected.effectiveSentAt)}</p>
          {selected.resumeLabel ? <p>Attachment · {selected.resumeLabel}</p> : null}
        </header>
        <section className={styles.message}><small>{simulated ? "Simulated message" : "Message sent"}</small><h3>{selected.subject}</h3><p>{selected.body}</p></section>
        <details className={styles.history}><summary>Relationship details</summary>
          <dl className={styles.facts}><div><dt>{simulated ? "Simulated" : "Sent"}</dt><dd>{date(selected.effectiveSentAt)}</dd></div><div><dt>Track</dt><dd>{selected.outreachTrack === "recruiter" ? "Recruiter" : "Professional"}</dd></div>{showHistoricalBucket ? <><div><dt>Bucket at send</dt><dd>{selected.historicalRecipientBucket?.bucket ? bucketName(selected.historicalRecipientBucket.bucket) : "Legacy / unclassified"}</dd></div>{selected.currentRecipientBucket?.bucket && selected.currentRecipientBucket.bucket !== selected.historicalRecipientBucket?.bucket ? <div><dt>Current bucket</dt><dd>{bucketName(selected.currentRecipientBucket.bucket)} · current classification</dd></div> : null}</> : null}<div><dt>Provenance</dt><dd>{simulated ? "Local simulated send" : selected.confirmationSource === "networkpilot-gmail-send" ? "Sent through NetworkPilot Gmail" : "Operator-confirmed manual send"}</dd></div>{selected.resumeLabel ? <div><dt>Attachment</dt><dd>{selected.resumeLabel}</dd></div> : null}</dl>
          {!simulated ? <section className={styles.timeline}><h3>Timeline</h3><ol>{selected.timeline.map((item, index) => <li key={`${item.at}-${index}`}><i aria-hidden="true" /><div><strong>{item.label}</strong>{item.detail ? <span>{item.detail}</span> : null}<time>{date(item.at)}</time></div></li>)}</ol></section> : null}
        {selected.gmailLifecycleState === "uncertain" ? <p className={styles.needsReview}>Gmail found activity in this thread, but the evidence is not strong enough to call it a reply. Review the thread before changing the outcome.</p> : null}
        {selected.outcome === "hard-bounce" ? <p className={styles.blocked}>Delivery failed. This address remains suppressed.</p> : <form action={recordOutcome} className={styles.outcome}><input type="hidden" name="id" value={selected.operatorId} /><label htmlFor="relationship-outcome">Current outcome</label><div><select id="relationship-outcome" name="outcome" defaultValue={selected.outcome ?? "awaiting-response"}><option value="awaiting-response">Awaiting reply</option><option value="replied">Replied</option><option value="meeting-scheduled">Meeting</option><option value="declined">Declined</option><option value="opt-out">Opt-out</option><option value="no-response">No response</option></select><OutcomeSubmitButton /></div></form>}
        </details>
        </div>
      </aside> : <aside className={styles.placeholder}><Icon name="sent" /><strong>Select a person</strong><p>Review the sent message, timeline, and current next move without losing your place.</p></aside>}
    </div>}
  </div>;
}
