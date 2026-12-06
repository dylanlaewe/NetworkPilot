"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { factFromCareerLine, type ApprovedProfileFact } from "@/application/personal-profile/approved-facts";
import { careerStages, emptyProfile, sourceLimit, type ProfileFields } from "@/application/personal-profile/profile";
import { onboardingProgress, onboardingPrompts as prompts, type OnboardingProgress } from "@/application/personal-profile/onboarding";
import { PERSONAL_TARGET_ROLES } from "@/domain/candidates/personal-discovery";
import { PersonalSearchChips } from "../candidates/personal-search-chips";
import { prepareResume } from "../personal-info/actions";
import { finishOnboarding, keepOnboardingProgress, suggestOnboardingProfile } from "./actions";
import styles from "./onboarding.module.css";

type Step = OnboardingProgress["step"];
const storageKey = "networkpilot.personal.onboarding.v1";
const contextKey = "networkpilot.personal.onboarding.context";
const emptyProgress: OnboardingProgress = { step: "start", fields: emptyProfile, projectApproved: false };

function readSessionProgress(fallback: OnboardingProgress) {
  try {
    const parsed = onboardingProgress.safeParse(JSON.parse(sessionStorage.getItem(storageKey) ?? "null"));
    if (parsed.success) return parsed.data;
  } catch { /* The workspace checkpoint is still available. */ }
  return fallback;
}

export function OnboardingForm({ model, modelName, initial, suggestedFacts }: {
  model: "unavailable" | "openai" | "rehearsal";
  modelName: string;
  initial?: OnboardingProgress;
  suggestedFacts: ApprovedProfileFact[];
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(initial ?? emptyProgress);
  const [context, setContext] = useState("");
  const [fileName, setFileName] = useState("");
  const [consent, setConsent] = useState(false);
  const [facts, setFacts] = useState(suggestedFacts);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const fields = current.fields;
  const step = current.step;
  const index = prompts.findIndex(([key]) => key === step);
  const manualFact = step === "project" || current.projectApproved ? factFromCareerLine(fields.background) : undefined;
  const invalid = step === "goal" ? !fields.findJob && !fields.growNetwork && !fields.customGoal.trim()
    : step === "stage" ? !fields.stage
    : step === "roles" ? fields.findJob && !fields.targetRoles.trim()
    : step === "about" ? !fields.name.trim() : false;

  useLayoutEffect(() => {
    // Restore in-tab edits over the last workspace checkpoint before the first paint.
    const restore = () => {
      setCurrent(readSessionProgress(initial ?? emptyProgress));
      try { setContext(sessionStorage.getItem(contextKey) ?? ""); } catch { /* Source can still be pasted or read. */ }
      setReady(true);
    };
    restore();
    // Server action rerenders must not reload the first checkpoint over current edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    if (ready) title.current?.focus();
  }, [step, ready]);

  function remember(next: OnboardingProgress) {
    setCurrent(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Continue still saves a workspace checkpoint. */ }
  }
  function rememberContext(text: string) {
    setContext(text);
    try {
      if (text) sessionStorage.setItem(contextKey, text);
      else sessionStorage.removeItem(contextKey);
    } catch { /* The text remains available on this page. */ }
  }
  function change(patch: Partial<ProfileFields>) {
    remember({ ...current, fields: { ...fields, ...patch }, projectApproved:
      patch.background === undefined ? current.projectApproved : false });
  }
  function run(callback: () => Promise<void>) {
    setError("");
    start(async () => {
      try { await callback(); }
      catch { setError("This step could not be completed. Your current answers are still here."); }
    });
  }
  function move(destination: Step, editing = false) {
    const next = { ...current, step: destination, editing };
    remember(next);
    setNotice("");
    run(async () => { await keepOnboardingProgress(next); });
  }
  function readFile() {
    const file = upload.current?.files?.[0];
    if (!file) return;
    run(async () => {
      const data = new FormData();
      data.set("resume", file);
      const result = await prepareResume(data);
      if ("error" in result && result.error) setError(result.error);
      else if ("text" in result && result.text) {
        rememberContext(result.text);
        setConsent(false);
        setNotice("Text is ready to review.");
      }
    });
  }
  function generate() {
    const allowed = consent;
    setConsent(false);
    run(async () => {
      const result = await suggestOnboardingProfile(context, allowed, current);
      if ("error" in result) { setError(result.error ?? "This step could not be completed."); return; }
      setFacts(result.facts);
      setNotice("");
      remember(result.progress);
    });
  }
  function submit() {
    run(async () => {
      const result = await finishOnboarding(current);
      if ("error" in result) { setError(result.error ?? "This step could not be completed."); return; }
      try { sessionStorage.removeItem(storageKey); sessionStorage.removeItem(contextKey); } catch { /* Saved profile still takes priority. */ }
      router.replace("/today");
    });
  }

  return <div className={styles.center}>
    <section key={step} className={styles.prompt} aria-labelledby="onboarding-title" aria-busy={busy}>
      <div className={styles.context}>
        <span>{index < 0 ? "Personal setup" : `Profile setup · ${index + 1} of ${prompts.length}`}</span>
        {model === "rehearsal" && <span>Fictional rehearsal</span>}
      </div>
      <h1 ref={title} id="onboarding-title" tabIndex={-1}>
        {step === "start" ? "Set up your profile" : step === "source" ? "Add career context" : prompts[index][1]}
      </h1>
      <fieldset className={styles.answers} disabled={busy}>
        {step === "start" && <>
          <p>Tell NetworkPilot what you’re looking for. Review your profile before it’s used for search or drafts.</p>
          <div className={styles.modeChoices}>
            <button type="button" className={styles.primary} onClick={() => move("source")}>Get context with AI</button>
            <button type="button" onClick={() => move("goal")}>Fill it out manually</button>
          </div>
        </>}
        {step === "source" && <>
          {model === "unavailable" ? <p>OpenAI isn’t connected in this workspace. You can fill out your profile manually and connect a model later.</p> : <>
            <p>{model === "rehearsal" ? "Use fictional text. Suggestions run locally in this rehearsal." :
              `Generating suggestions sends only the displayed text to OpenAI (${modelName}) and may use API credit. Remove details you want to keep on this Mac.`}</p>
            <p>Your résumé file is read on this Mac and isn’t saved as an attachment. Add a copy in the Resumes library if you want to attach it to a message.</p>
            <div className={styles.file}>
              <label>Choose a résumé (PDF or TXT)<input ref={upload} name="resume" type="file" accept=".pdf,.txt"
                onChange={event => setFileName(event.currentTarget.files?.[0]?.name ?? "")} /></label>
              <button type="button" disabled={!fileName} onClick={readFile}>Read file locally</button>
            </div>
            <label>Career text to review
              <textarea rows={6} value={context} maxLength={sourceLimit} placeholder="Paste experience, education, skills, or projects"
                onChange={event => { rememberContext(event.target.value); setConsent(false); setNotice(""); }} />
            </label>
            <label className={styles.check}>
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
              {model === "rehearsal" ? "Use the displayed fictional career text." : "Send the displayed text to OpenAI for this request."}
            </label>
            <button type="button" className={styles.primary} disabled={!consent || !context.trim()} onClick={generate}>
              {busy ? "Generating…" : "Generate suggestions"}
            </button>
          </>}
        </>}
        {step === "goal" && <>
          <label className={styles.check}><input type="checkbox" checked={fields.findJob} onChange={event => change({ findJob: event.target.checked })} /> Find a job</label>
          <label className={styles.check}><input type="checkbox" checked={fields.growNetwork} onChange={event => change({ growNetwork: event.target.checked })} /> Grow my network</label>
          <label>Another goal (optional)<input value={fields.customGoal} maxLength={240} onChange={event => change({ customGoal: event.target.value })} /></label>
        </>}
        {step === "stage" && careerStages.map(([id, label]) => <label key={id} className={styles.check}>
          <input type="radio" name="stage" value={id} checked={fields.stage === id} onChange={() => change({ stage: id })} /> {label}
        </label>)}
        {step === "roles" && <>
          <p>{fields.findJob ? "Choose at least one title. You can also add your own." : "Optional. Choose a title or add your own."}</p>
          <PersonalSearchChips label="Target roles" name="title" choices={PERSONAL_TARGET_ROLES} maxLength={64} maxSelections={6}
            initial={fields.targetRoles.split(", ").filter(Boolean)} onSelection={values => change({ targetRoles: values.join(", ") })} />
        </>}
        {step === "industry" && <>
          <p>Optional. Choose industries you’re interested in.</p>
          <PersonalSearchChips label="Industries" name="industry" choices={[]} maxSelections={6}
            initial={fields.industries?.map(item => item.value) ?? []}
            initialLabels={Object.fromEntries((fields.industries ?? []).map(item => [item.value, item.label]))}
            onSelection={(values, labels) => change({ industries: values.map(value => ({ value, label: labels[value] ?? value })) })} />
        </>}
        {step === "about" && <>
          <label>Name<input autoComplete="name" value={fields.name} maxLength={100} onChange={event => change({ name: event.target.value })} /></label>
          <label>Current role or degree (optional)<input value={fields.headline} maxLength={160}
            placeholder="e.g. Computer Science graduate" onChange={event => change({ headline: event.target.value })} /></label>
        </>}
        {step === "project" && <>
          <label>Project or strength (optional)<input value={fields.background} maxLength={180}
            placeholder="e.g. Built SQL dashboards for a public library" onChange={event => change({ background: event.target.value })} /></label>
          {manualFact && <label className={styles.check}>
            <input type="checkbox" checked={current.projectApproved} onChange={event => remember({ ...current, projectApproved: event.target.checked })} />
            Allow new drafts to use this fact when relevant.
          </label>}
        </>}
        {step === "review" && <>
          <p>Check these details before saving. Choose which suggested facts may be used in drafts.</p>
          <dl className={styles.review}>
            {([
              ["about", "Name and current role", [fields.name, fields.headline].filter(Boolean).join(" · ")],
              ["goal", "Goals", [fields.findJob && "Find a job", fields.growNetwork && "Grow my network", fields.customGoal].filter(Boolean).join(" · ")],
              ["stage", "Career stage", careerStages.find(([id]) => id === fields.stage)?.[1]],
              ["roles", "Target roles", fields.targetRoles],
              ["industry", "Industries", fields.industries?.map(item => item.label).join(", ")],
              ["project", "Project or strength", fields.background],
            ] as const).map(([destination, label, value]) =>
              <div key={destination}><dt>{label}</dt><dd>{value || "None selected"}</dd>
                <button type="button" aria-label={`Edit ${label.toLowerCase()}`} onClick={() => move(destination, true)}>Edit</button></div>)}
          </dl>
          {facts.map((fact) => <label key={fact.evidence} className={styles.check}>
            <input type="checkbox" checked={Boolean(fields.approvedFacts?.some(item => item.evidence === fact.evidence))}
              onChange={event => change({ approvedFacts: event.target.checked ? [...(fields.approvedFacts ?? []), fact] :
                (fields.approvedFacts ?? []).filter(item => item.evidence !== fact.evidence) })} />
            {fact.sentence}
          </label>)}
          {manualFact && current.projectApproved && <p>Approved for relevant drafts: {manualFact.sentence}</p>}
        </>}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {step !== "start" && <div className={styles.actions}>
        {!current.editing && <button type="button" disabled={busy} onClick={() => move(index > 0 ? prompts[index - 1][0] : step === "goal" && current.usedAI ? "source" : "start")}>Back</button>}
        {step === "source" ? <button type="button" disabled={busy}
          onClick={() => move("goal")}>{current.usedAI ? "Continue with current suggestions" : "Fill it out manually"}</button> :
          step === "review" ? <button type="button" className={styles.primary} disabled={busy} onClick={submit}>Save profile</button> :
          <button type="button" className={styles.primary} disabled={busy || invalid} onClick={() => move(current.editing ? "review" : prompts[index + 1][0])}>{current.editing ? "Back to review" : "Continue"}</button>}
      </div>}
    </section>
  </div>;
}
