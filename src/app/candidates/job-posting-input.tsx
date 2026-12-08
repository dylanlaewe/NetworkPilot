"use client";

import { useId, useState } from "react";
import type { JobPosting } from "@/infrastructure/personal/job-posting";
import { LoadingTiles } from "@/app/ui/loading-tiles";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

const example = "https://job-boards.greenhouse.io/networkpilot-fixture/jobs/101";

export function JobPostingInput({ rehearsal, onUse }: {
  rehearsal: boolean;
  onUse: (posting: Pick<JobPosting, "title" | "company">) => void;
}) {
  const [url, setUrl] = useState("");
  const descriptionId = useId();
  const [fields, setFields] = useState<JobPosting>({ title: "", company: "", description: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  function update(key: keyof JobPosting, value: string) {
    setFields(previous => ({ ...previous, [key]: value }));
    setStatus("");
  }
  async function load(link: string) {
    if (pending || !link.trim()) return;
    setPending(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/personal/job-posting", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }),
      });
      const result = await response.json().catch(() => null) as { posting?: JobPosting; error?: string } | null;
      if (!response.ok || !result?.posting) throw new Error(result?.error ?? "");
      setFields(result.posting);
      setStatus(result.posting.company ? "Posting loaded. Review the details before using them."
        : "Posting loaded. Enter the employer if you want to limit the search to that company.");
    } catch (error) {
      setError(error instanceof Error && error.message ? error.message : "The posting could not be loaded. Paste the details below.");
    } finally { setPending(false); }
  }
  return <details className={styles.jobPosting}>
    <summary>Start from a job posting</summary>
    <div className={styles.jobFields}>
      <label>Public Greenhouse or Lever job link
        <input className={transaction.field} type="text" inputMode="url" maxLength={2048} disabled={pending} value={url}
          onChange={event => { setUrl(event.target.value); setError(""); setStatus(""); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void load(url); } }} />
      </label>
      <div className={styles.personalSearchActions}>
        <button type="button" className={transaction.secondary} disabled={pending || !url.trim()} onClick={() => void load(url)}>
          Load posting
        </button>
        {rehearsal && <button type="button" className={transaction.secondary} disabled={pending} onClick={() => {
          setUrl(example);
          void load(example);
        }}>Load demo posting</button>}
        {pending && <LoadingTiles label="Loading posting…" />}
      </div>
      {error && <p role="alert">{error}</p>}
      <p>Paste or edit the details below. The title and company fill the search filters. The description stays here as a reference.</p>
      <label>Posting title<input className={transaction.field} value={fields.title} maxLength={120} disabled={pending}
        onChange={event => update("title", event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} /></label>
      <label>Posting company (optional)<input className={transaction.field} value={fields.company} maxLength={160}
        disabled={pending} onChange={event => update("company", event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} /></label>
      <div>
        <label htmlFor={descriptionId}>Posting description (optional)</label>
        <textarea id={descriptionId} className={transaction.field} rows={4} value={fields.description} maxLength={6000}
          disabled={pending} onChange={event => update("description", event.target.value)} />
      </div>
      <div><button type="button" className={transaction.secondary} disabled={pending || !fields.title.trim()} onClick={() => {
        onUse({ title: fields.title.trim(), company: fields.company.trim() });
        setStatus("Search filters are ready to edit. Choose Find people when you’re ready.");
      }}>Use posting filters</button></div>
      <p role="status">{status}</p>
    </div>
  </details>;
}
