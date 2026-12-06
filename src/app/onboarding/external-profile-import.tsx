"use client";

import { useRef, useState } from "react";
import { educationSummary, externalCareerSuggestions, externalProfilePrompt, parseExternalCareerProfile, workSummary } from "@/application/personal-profile/career-history";
import type { ProfileFields } from "@/application/personal-profile/profile";
import styles from "./onboarding.module.css";

type Suggestions = ReturnType<typeof externalCareerSuggestions>;

export function ExternalProfileImport({ fields, pasted, onPaste, onApply }: {
  fields: ProfileFields;
  pasted: string;
  onPaste: (value: string) => void;
  onApply: (fields: Suggestions) => void;
}) {
  const prompt = useRef<HTMLTextAreaElement>(null);
  const [candidate, setCandidate] = useState<Suggestions>();
  const [checked, setChecked] = useState<(keyof Suggestions)[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(externalProfilePrompt);
      setMessage("Prompt copied.");
    } catch {
      prompt.current?.focus();
      prompt.current?.select();
      setMessage("Prompt selected. Copy it with your keyboard or the Copy menu.");
    }
  }

  function review() {
    setChecked([]);
    setMessage("");
    const parsed = parseExternalCareerProfile(pasted);
    if (!parsed) {
      setCandidate(undefined);
      setError("Paste the JSON reply from the prompt. You can also skip this step and enter details manually.");
      return;
    }
    setError("");
    const possible = externalCareerSuggestions(fields, parsed);
    setCandidate(possible);
    if (!Object.keys(possible).length)
      setMessage("There are no new details to add. Your existing answers are kept.");
  }

  const entries = candidate ? [
    ["education", "Education", educationSummary(candidate.education)],
    ["work", "Work experience", workSummary(candidate.work)],
    ["background", "Project or strength", candidate.background],
  ] as const : [];

  return <>
    <p>Optional. Copy this prompt into an AI chat you already use. Share only the details you’re comfortable sending to that service. NetworkPilot only reads what you paste here.</p>
    <label>Prompt for ChatGPT or Claude<textarea ref={prompt} readOnly value={externalProfilePrompt} rows={4} /></label>
    <button type="button" onClick={copy}>Copy prompt</button>
    <label>Paste the AI reply
      <textarea value={pasted} maxLength={6000} rows={5} spellCheck={false} onChange={event => {
        onPaste(event.target.value);
        setCandidate(undefined);
        setChecked([]);
        setMessage("");
        setError("");
      }} />
    </label>
    <button type="button" disabled={!pasted.trim()} onClick={review}>Review pasted details</button>
    {candidate && entries.some(([, , value]) => value) && <section className={styles.importReview} aria-label="Review imported details">
      <h2>Choose details to add</h2>
      <p>Confirm only facts you recognize. Existing answers stay in place. Choose project facts for drafts separately on the final review.</p>
      {entries.map(([key, label, value]) => value && <label key={key} className={styles.check}>
        <input type="checkbox" checked={checked.includes(key)} onChange={event =>
          setChecked(event.target.checked ? [...checked, key] : checked.filter(item => item !== key))} />
        <span><strong>{label}</strong> {value}</span>
      </label>)}
      <button type="button" disabled={!checked.length} onClick={() => {
        const patch = {
          ...(checked.includes("education") && candidate.education ? { education: candidate.education } : {}),
          ...(checked.includes("work") && candidate.work ? { work: candidate.work } : {}),
          ...(checked.includes("background") && candidate.background ? { background: candidate.background } : {}),
        };
        onApply(patch);
        onPaste("");
        setCandidate(undefined);
        setChecked([]);
        setMessage("Selected details added. Review them before saving your profile.");
      }}>Add selected details</button>
    </section>}
    {message && <p role="status">{message}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </>;
}
