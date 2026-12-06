"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { factFromCareerLine, type ApprovedProfileFact } from "@/application/personal-profile/approved-facts";
import { educationSummary, workSummary } from "@/application/personal-profile/career-history";
import { careerStages, emptyProfile, sourceLimit, type ProfileFields } from "@/application/personal-profile/profile";
import { onboardingProgress, onboardingPrompts as prompts, type OnboardingProgress } from "@/application/personal-profile/onboarding";
import { PERSONAL_TARGET_ROLES } from "@/domain/candidates/personal-discovery";
import { PersonalSearchChips } from "../candidates/personal-search-chips";
import { prepareResume } from "../personal-info/actions";
import { finishOnboarding, keepOnboardingProgress, suggestOnboardingProfile } from "./actions";
import { EducationFields, ExperienceFields } from "../personal-info/career-history-fields";
import { ExternalProfileImport } from "./external-profile-import";
import motion from "../ui/ai-accent.module.css";
import styles from "./onboarding.module.css";

type Step = OnboardingProgress["step"];
const storageKey = "networkpilot.personal.onboarding.v1";
const contextKey = "networkpilot.personal.onboarding.context";
const externalKey = "networkpilot.personal.onboarding.external";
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
  const [externalText, setExternalText] = useState("");
  const [externalApplied, setExternalApplied] = useState(false);
  const [resumeText, setResumeText] = useState("");
  const [direction, setDirection] = useState<"forward" | "back">("forward");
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
  const manualFact = factFromCareerLine(fields.background);
  const skipping = (step === "resume" && !resumeText) || (step === "external" && !externalApplied);
  const invalid = step === "goal" ? !fields.findJob && !fields.growNetwork && !fields.customGoal.trim()
    : step === "stage" ? !fields.stage
    : step === "roles" ? fields.findJob && !fields.targetRoles.trim()
    : step === "about" ? !fields.name.trim()
    : step === "education" ? (fields.education?.status === "studying" || fields.education?.status === "completed") &&
      !fields.education.school.trim() && !fields.education.credential.trim()
    : step === "work" ? fields.work?.status === "has-work" && !fields.work.role.trim()
    : false;

  useLayoutEffect(() => {
    // Restore in-tab edits over the last workspace checkpoint before the first paint.
    const restore = () => {
      setCurrent(readSessionProgress(initial ?? emptyProgress));
      try {
        setContext(sessionStorage.getItem(contextKey) ?? "");
        setResumeText(sessionStorage.getItem(`${contextKey}.resume`) ?? "");
        setExternalText(sessionStorage.getItem(externalKey) ?? "");
      } catch { /* Source can still be entered on each step. */ }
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
  function rememberExternal(text: string) {
    setExternalText(text);
    try {
      if (text) sessionStorage.setItem(externalKey, text);
      else sessionStorage.removeItem(externalKey);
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
  function move(destination: Step, editing = false, back = false) {
    const next = { ...current, step: destination, editing };
    setDirection(back ? "back" : "forward");
    setFileName("");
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
        if (step === "resume") {
          setResumeText(result.text);
          try { sessionStorage.setItem(`${contextKey}.resume`, result.text); } catch { /* Text remains visible on this page. */ }
        } else {
          rememberContext(result.text);
          setConsent(false);
        }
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
      try {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem(contextKey);
        sessionStorage.removeItem(`${contextKey}.resume`);
        sessionStorage.removeItem(externalKey);
      } catch { /* Saved profile still takes priority. */ }
      router.replace("/today");
    });
  }

  const filePicker = <div className={styles.file}>
    <label>Choose a résumé (PDF or TXT)<input ref={upload} name="resume" type="file" accept=".pdf,.txt"
      onChange={event => setFileName(event.currentTarget.files?.[0]?.name ?? "")} /></label>
    <button type="button" disabled={!fileName} onClick={readFile}>Read file locally</button>
  </div>;
  const resumeFacts = [...new Map(resumeText.split("\n").flatMap(line => {
    const fact = factFromCareerLine(line);
    return fact ? [[fact.evidence, fact] as const] : [];
  })).values()].slice(0, 5);

  return <div className={styles.center}>
    <div className={styles.ambient} aria-hidden="true" />
    <section key={step} className={styles.prompt} data-direction={direction} aria-labelledby="onboarding-title" aria-busy={busy}>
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
            <button type="button" className={`${styles.primary} ${motion.accent}`} onClick={() => move("source")}>Get context with AI</button>
            <button type="button" onClick={() => move("goal")}>Fill it out manually</button>
          </div>
        </>}
        {step === "source" && <>
          {model === "unavailable" ? <p>OpenAI isn’t connected in this workspace. You can fill out your profile manually and connect a model later.</p> : <>
            <p>{model === "rehearsal" ? "Use fictional text. Suggestions run locally in this rehearsal." :
              `Generating suggestions sends only the displayed text to OpenAI (${modelName}) and may use API credit. Remove details you want to keep on this Mac.`}</p>
            <p>Your résumé file is read on this Mac and isn’t saved as an attachment. Add a copy in the Resumes library if you want to attach it to a message.</p>
            {filePicker}
            <label>Career text to review
              <textarea rows={6} value={context} maxLength={sourceLimit} placeholder="Paste experience, education, skills, or projects"
                onChange={event => { rememberContext(event.target.value); setConsent(false); setNotice(""); }} />
            </label>
            <label className={styles.check}>
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
              {model === "rehearsal" ? "Use the displayed fictional career text." : "Send the displayed text to OpenAI for this request."}
            </label>
            <button type="button" className={`${styles.primary} ${motion.accent}`} disabled={!consent || !context.trim()} onClick={generate}>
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
          <label>Profile headline (optional)<input value={fields.headline} maxLength={160}
            placeholder="e.g. Early-career computer science graduate" onChange={event => change({ headline: event.target.value })} /></label>
        </>}
        {step === "education" && <>
          <p>Add one school or credential if it applies to you.</p>
          <EducationFields value={fields.education} onChange={education => change({ education })} />
        </>}
        {step === "work" && <>
          <p>Add a current or recent role. You can use an internship, volunteer role, or project.</p>
          <ExperienceFields value={fields.work} onChange={work => change({ work })} />
          <label>Project or strength (optional)<input value={fields.background} maxLength={180}
            placeholder="e.g. Built SQL dashboards for a public library" onChange={event => change({ background: event.target.value })} /></label>
          {manualFact && <label className={styles.check}>
            <input type="checkbox" checked={current.projectApproved} onChange={event => remember({ ...current, projectApproved: event.target.checked })} />
            Allow new drafts to use this fact when relevant.
          </label>}
        </>}
        {step === "resume" && <>
          <p>Optional. Read a PDF or text file on this Mac to check your answers or pick a project. The file stays out of your Resumes library.</p>
          {filePicker}
          {resumeText && <>
            <label>Text read from résumé<textarea rows={5} readOnly value={resumeText} /></label>
            {!fields.background && resumeFacts.length > 0 && <div className={styles.projectChoices}>
              <p>Use a line as your project</p>
              {resumeFacts.map(fact => <button type="button" key={fact.evidence}
                onClick={() => change({ background: fact.evidence })}>{fact.evidence}</button>)}
            </div>}
            {fields.background && <p>Project on your profile: {fields.background}</p>}
          </>}
        </>}
        {step === "external" && <ExternalProfileImport fields={fields} pasted={externalText} onPaste={rememberExternal} onApply={patch => { change(patch); setExternalApplied(true); }} />}
        {step === "review" && <>
          <p>Check these details before saving. Choose which suggested facts may be used in drafts.</p>
          <dl className={styles.review}>
            {([
              ["about", "Name and headline", [fields.name, fields.headline].filter(Boolean).join(" · ")],
              ["goal", "Goals", [fields.findJob && "Find a job", fields.growNetwork && "Grow my network", fields.customGoal].filter(Boolean).join(" · ")],
              ["stage", "Career stage", careerStages.find(([id]) => id === fields.stage)?.[1]],
              ["roles", "Target roles", fields.targetRoles],
              ["industry", "Industries", fields.industries?.map(item => item.label).join(", ")],
              ["education", "Education", educationSummary(fields.education)],
              ["work", "Work experience", [workSummary(fields.work), fields.background].filter(Boolean).join(" · ")],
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
          {manualFact && <label className={styles.check}>
            <input type="checkbox" checked={current.projectApproved}
              onChange={event => remember({ ...current, projectApproved: event.target.checked })} />
            Allow drafts to use this project when relevant: {manualFact.sentence}
          </label>}
        </>}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {step !== "start" && <div className={styles.actions}>
        {!current.editing && <button type="button" disabled={busy} onClick={() => move(index > 0 ? prompts[index - 1][0] : step === "goal" && current.usedAI ? "source" : "start", false, true)}>Back</button>}
        {step === "source" ? <button type="button" disabled={busy}
          onClick={() => move("goal")}>{current.usedAI ? "Continue with current suggestions" : "Fill it out manually"}</button> :
          step === "review" ? <button type="button" className={styles.primary} disabled={busy} onClick={submit}>Save profile</button> :
          <button type="button" className={styles.primary} disabled={busy || invalid} onClick={() => move(current.editing ? "review" : prompts[index + 1][0])}>{current.editing ? "Back to review" : skipping ? "Skip for now" : "Continue"}</button>}
      </div>}
    </section>
  </div>;
}
