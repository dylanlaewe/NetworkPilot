"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { PersonalDraftCopy } from "@/application/personal-profile/draft-copy";
import { parseDraftEditInstruction } from "@/application/personal-profile/draft-edit-plan";
import motion from "../ui/ai-accent.module.css";
import { LoadingTiles } from "../ui/loading-tiles";
import styles from "./drafts-workspace.module.css";

export type DraftEditModel = { mode: "unavailable" | "openai" | "rehearsal"; name: string };

export function DraftAIEditControl({ model, candidateId, snapshotId, revision, enabled, subject, body, onApply }: PersonalDraftCopy & {
  model: DraftEditModel;
  candidateId: string;
  snapshotId: string;
  revision: string;
  enabled: boolean;
  onApply: (copy: PersonalDraftCopy) => void;
}) {
  const [instruction, setInstruction] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<{ before: PersonalDraftCopy; after: PersonalDraftCopy; revision: string }>();
  const details = useRef<HTMLDetailsElement>(null);
  const isCurrent = proposal?.before.subject === subject && proposal.before.body === body && proposal.revision === revision;

  async function preview() {
    if (!enabled || pending) return;
    const wording = parseDraftEditInstruction(instruction);
    if (!wording) {
      setError("Enter a short wording instruction without contact details, links, or keys.");
      return;
    }
    setPending(true);
    setError("");
    setProposal(undefined);
    const before = { subject, body };
    try {
      const response = await fetch("/api/personal/draft-edit", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId, snapshotId, revision, ...before, instruction: wording, consent: true }),
      });
      const result = await response.json() as { copy?: PersonalDraftCopy; error?: string };
      if (!response.ok || !result.copy) {
        setError(result.error ?? "Could not preview the edit. Your draft is unchanged.");
      } else {
        setProposal({ before, after: result.copy, revision });
      }
    } catch {
      setError("Could not preview the edit. Your draft is unchanged.");
    } finally { setPending(false); }
  }

  return <details ref={details} className={styles.draftIntent}>
    <summary className={motion.accent}>Edit with AI</summary>
    <div className={styles.draftIntentPanel}>
      {model.mode === "unavailable" ? <p>Set up a model in <Link href="/personal-info">Personal Info</Link> to preview AI wording edits.</p> : <>
        <p>{model.mode === "openai"
          ? `OpenAI (${model.name}) receives your instruction, the draft intent, and whether a subject or closing can be adjusted. This can use API credit. Put only a wording instruction in the box. The app keeps the draft and its linked records on this Mac.`
          : "Fictional model rehearsal. The wording instruction and draft intent are handled locally."}</p>
        <label className={styles.aiEditInstruction}>Wording instruction
          <textarea rows={2} value={instruction} maxLength={350} disabled={pending}
            placeholder="Try “make the closing warmer” or “shorten the subject”"
            onChange={event => { setInstruction(event.target.value); setProposal(undefined); setError(""); }} />
        </label>
        <button type="button" disabled={!enabled || pending || !instruction.trim()} onClick={preview}>
          {pending ? "Preparing preview…" : model.mode === "openai" ? "Share instruction and preview" : "Preview AI edit"}
        </button>
        {pending && <div><LoadingTiles label="Preparing a wording preview" /></div>}
        {error && <p role="alert">{error}</p>}
        {proposal && <section className={styles.draftIntentPreview} aria-label="AI wording preview">
          {!isCurrent ? <p role="status">The editor changed. Preview the current version before applying an edit.</p> : <>
            {(["subject", "body"] as const).filter(field => proposal.before[field] !== proposal.after[field]).map(field =>
              <div key={field} className={styles.aiEditDiff}>
                <div><strong>Current {field === "body" ? "message" : "subject"}</strong><p>{proposal.before[field]}</p></div>
                <div><strong>Suggested {field === "body" ? "message" : "subject"}</strong><p>{proposal.after[field]}</p></div>
              </div>)}
            <button type="button" disabled={!enabled} onClick={() => {
              onApply(proposal.after);
              setProposal(undefined);
              if (details.current) details.current.open = false;
            }}>Apply wording to editor</button>
            <p>Use Save draft to keep the edit.</p>
          </>}
        </section>}
      </>}
    </div>
  </details>;
}
