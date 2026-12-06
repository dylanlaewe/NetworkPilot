"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { BrandMark } from "../brand-mark";
import motion from "../ui/ai-accent.module.css";
import { LoadingTiles } from "../ui/loading-tiles";
import { aiSearchGroupNames, type AISearchProposal, type AISearchSetup } from "@/application/personal-profile/search-proposal";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

type Props = {
  setup: AISearchSetup;
  onRequest: () => void;
  onComplete: () => void;
  onPrepare: (proposal: AISearchProposal) => void;
};

export function AISearchControl({ setup, onRequest, onComplete, onPrepare }: Props) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<AISearchProposal | null>(null);

  async function generate() {
    if (pending || setup.state !== "ready") return;
    onRequest();
    setError("");
    setProposal(null);
    setPending(true);
    try {
      const response = await fetch("/api/personal/ai-search", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: setup.version, consent: true }),
        cache: "no-store",
      });
      const result = await response.json() as { proposal?: AISearchProposal; error?: string };
      if (!response.ok || !result.proposal) {
        setError(result.error ?? "AI search is unavailable. Your manual search is ready to use.");
        return;
      }
      setProposal(result.proposal);
    } catch {
      setError("AI search is unavailable. Your manual search is ready to use.");
    } finally {
      setPending(false);
      onComplete();
    }
  }

  return <div className={styles.aiSearch}>
    <button type="button" data-ai-search-trigger className={`${styles.aiSearchTrigger} ${motion.accent}`}
      aria-expanded={open} aria-controls={panel} onClick={() => setOpen((value) => !value)}>
      <BrandMark size={19} />
      Search with AI
    </button>
    <section id={panel} className={styles.aiSearchPanel} hidden={!open}>
      {setup.state === "ready" ? <>
        <p className={styles.aiSearchAttribution}>{setup.attribution}</p>
        <p>{setup.mode === "openai"
          ? "Generate a proposal by sharing these details from your saved Personal Info with OpenAI. The request may use OpenAI API credit."
          : "Use these details from your fictional profile to rehearse a search proposal locally."}</p>
        <dl>
          <div><dt>Recognized role titles</dt><dd>{setup.evidence.roles.join(", ")}</dd></div>
          <div><dt>Selected goals</dt><dd>{setup.evidence.goals.join(", ") || "None selected"}</dd></div>
          {setup.evidence.careerStage && <div><dt>Career stage</dt><dd>{setup.evidence.careerStage}</dd></div>}
          <div><dt>Groups the model can choose</dt><dd>{aiSearchGroupNames(setup.evidence.groups)}</dd></div>
        </dl>
        <button type="button" className={transaction.secondary} disabled={pending} onClick={generate}>
          {pending ? "Building proposal…" : setup.mode === "openai" ? "Share details and generate proposal" : "Generate rehearsal proposal"}
        </button>
        {pending && <div><LoadingTiles label="Building a search proposal" /></div>}
        {error && <p className={styles.aiSearchError} role="alert">{error}</p>}
        {proposal && <div className={styles.aiSearchProposal} role="status">
          <strong>Suggested filters</strong>
          <p>Roles suggested: {proposal.roles.join(", ")}.</p>
          <p>{proposal.rationale}</p>
          <p>Groups suggested: {aiSearchGroupNames(proposal.groups)}.</p>
          <button type="button" className={transaction.secondary} onClick={() => {
            onPrepare(proposal);
            setProposal(null);
          }}>Use these filters</button>
        </div>}
      </> : <>
        <p>{setup.state === "no-model" ? "Set up a model in Personal Info to get search suggestions."
          : setup.state === "no-profile" ? "Save your profile in Personal Info to get search suggestions."
          : "Add a recognized target role or a role-only headline in Personal Info to get search suggestions."}</p>
        <Link href="/personal-info">Open Personal Info</Link>
      </>}
    </section>
  </div>;
}
