"use client";

import { useRef, useState } from "react";
import type { RecipientBucket } from "@/domain/recipient-buckets";
import {
  allowedPersonalDraftIntents, personalAskAvailable, type PersonalDraftChoice, type PersonalDraftCopy,
} from "@/application/personal-profile/draft-copy";
import { previewLivePersonalDraft } from "@/app/personal-apollo-actions";
import styles from "./drafts-workspace.module.css";

type Preview = { copy: PersonalDraftCopy; choice: PersonalDraftChoice };

export function PersonalDraftIntentControl({ candidateId, snapshotId, bucket, initial, enabled, onApply }: {
  candidateId: string;
  snapshotId: string;
  bucket: RecipientBucket;
  initial: PersonalDraftChoice;
  enabled: boolean;
  onApply: (preview: Preview) => void;
}) {
  const choices = allowedPersonalDraftIntents(bucket);
  const [choice, setChoice] = useState<PersonalDraftChoice>(() => initial.ask === "future-referral"
    ? { ...initial, ask: "referral-process" } : initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef(0);
  const selection = choices.find(({ id }) => id === choice.intent) ?? choices[0];
  const currentIntent = choices.find(({ id }) => id === initial.intent);
  const disclosure = useRef<HTMLDetailsElement>(null);

  function change(next: PersonalDraftChoice) {
    request.current++;
    setChoice(next);
    setPreview(null);
    setError("");
    setPending(false);
  }

  async function showPreview() {
    const id = ++request.current;
    setPending(true);
    setError("");
    setPreview(null);
    const form = new FormData();
    for (const [key, value] of Object.entries({ candidateId, snapshotId, ...choice }))
      if (value !== undefined) form.set(key, value);
    try {
      const result = await previewLivePersonalDraft(form);
      if (id !== request.current) return;
      if ("error" in result) setError(result.error ?? "Could not prepare this preview.");
      else setPreview(result);
    } catch {
      if (id === request.current) setError("Could not prepare this preview. Your message is still in the editor.");
    } finally {
      if (id === request.current) setPending(false);
    }
  }

  return <details ref={disclosure} data-personal-wording className={styles.draftIntent}>
    <summary>More wording options <small>{currentIntent?.label}</small></summary>
    <div className={styles.draftIntentPanel}>
      <p>Preview a new subject and message. Use the preview to replace the editor text, then save it when you’re ready.</p>
      <div className={styles.draftIntentFields}>
        <label>Intent
          <select value={selection.id} onChange={(event) => {
            const next = choices.find(({ id }) => id === event.currentTarget.value);
            if (next) change({ ...choice, intent: next.id, ask: next.asks[0].id });
          }}>
            {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Ask
          <select value={choice.ask} onChange={(event) => {
            const next = selection.asks.find(({ id }) => id === event.currentTarget.value);
            if (next) change({ ...choice, ask: next.id });
          }}>
            {selection.asks.filter(({ id }) => personalAskAvailable(bucket, id)).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Target role <small>Optional</small>
          <input value={choice.targetRole ?? ""} maxLength={64}
            onChange={(event) => change({ ...choice, targetRole: event.target.value })} />
        </label>
      </div>
      <button type="button" onClick={showPreview} disabled={!enabled || pending}>{pending ? "Preparing preview…" : "Preview wording"}</button>
      {error && <p role="alert">{error}</p>}
      {preview && <section className={styles.draftIntentPreview} aria-label="Draft preview">
        <strong>{preview.copy.subject}</strong>
        <p>{preview.copy.body}</p>
        <button type="button" disabled={!enabled} onClick={() => {
          onApply(preview);
          if (disclosure.current) disclosure.current.open = false;
          setPreview(null);
        }}>Use this wording</button>
      </section>}
    </div>
  </details>;
}
