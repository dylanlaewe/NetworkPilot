"use client";

import { useId, useRef, useState, useTransition } from "react";
import { PersonalSearchChips } from "../candidates/personal-search-chips";
import { EducationFields, ExperienceFields } from "./career-history-fields";
import { educationSummary, workSummary } from "@/application/personal-profile/career-history";
import { careerStages, emptyProfile, sourceLimit, type ProfileFields } from "@/application/personal-profile/profile";
import type { ProposedProfileFact } from "@/application/personal-profile/approved-facts";
import { prepareResume, removeCareerSource, saveCareerProfile, saveCareerSource, suggestCareerProfile } from "./actions";
import styles from "./personal-info.module.css";

type Props = {
  profile: { version: number; fields: ProfileFields } | null;
  model: "unavailable" | "openai" | "rehearsal";
  modelName: string;
  retainedText: string;
  retainedName: string | null;
};
type Message = { text: string; error?: boolean };

function Feedback({ message }: { message: Message | null }) {
  return <div role={message?.error ? "alert" : "status"} className={message?.error ? styles.error : styles.feedback}>{message?.text}</div>;
}

export function CareerProfileForm({ profile, model, modelName, retainedText, retainedName }: Props) {
  const [fields, setFields] = useState(profile?.fields ?? emptyProfile);
  const [proposedFacts, setProposedFacts] = useState<ProposedProfileFact[]>([]);
  const [suggestionSource, setSuggestionSource] = useState<string>();
  const [factTokens, setFactTokens] = useState<Record<string, string>>({});
  const [preferences, setPreferences] = useState<{roles: string[]; findJob: boolean; growNetwork: boolean; voice?: ProfileFields["voice"]}>();
  const [version, setVersion] = useState(profile?.version ?? 0);
  const [context, setContext] = useState(retainedText);
  const [retained, setRetained] = useState(Boolean(retainedText || retainedName));
  const [retainedFile, setRetainedFile] = useState(retainedName);
  const [consent, setConsent] = useState(false);
  const [sourceMessage, setSourceMessage] = useState<Message | null>(null);
  const [profileMessage, setProfileMessage] = useState<Message | null>(null);
  const [busy, start] = useTransition();
  const uploadId = useId();
  const upload = useRef<HTMLInputElement>(null);
  const [selectedFileName, setSelectedFileName] = useState("");
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const contextField = useRef<HTMLTextAreaElement>(null);
  const suggestionsAreCurrent = suggestionSource === context;

  function update<Key extends keyof ProfileFields>(field: Key, value: ProfileFields[Key]) {
    setFields((current) => ({ ...current, [field]: value }));
  }
  function sourceForm() {
    const form = new FormData();
    const file = upload.current?.files?.[0];
    if (file) form.set("resume", file);
    form.set("context", context);
    return form;
  }
  function run(callback: () => Promise<void>, onFailure: (message: Message) => void) {
    start(async () => {
      try {
        await callback();
      } catch {
        onFailure({ text: "The action could not be completed. If your session expired, sign in again.", error: true });
      }
    });
  }

  return <>
    <section className={styles.section} aria-labelledby="career-source">
      <h2 id="career-source">Career context <span>Optional</span></h2>
      <p>Paste career context or choose a résumé. Then generate suggestions, approve the facts you want to use, and save your profile.</p>
      <label className={styles.field}>Career context to review
        <textarea ref={contextField} value={context} maxLength={sourceLimit} rows={6} disabled={busy} onChange={(event) => {
          setContext(event.target.value);
          setConsent(false);
        }} placeholder="Paste experience, education, skills, or projects" />
      </label>
      <div className={styles.resumePicker}>
        <div className={styles.fileLine}>
          <div className={styles.fileChoice}>
            <input ref={upload} id={uploadId} name="resume" type="file" accept=".pdf,.txt,.md"
              className={styles.nativeFile} disabled={busy} aria-describedby={`${uploadId}-help ${uploadId}-status`}
              onChange={(event) => {
                setSelectedFileName(event.currentTarget.files?.[0]?.name ?? "");
                setSourceMessage(null);
              }} />
            <label htmlFor={uploadId} className={styles.secondary}>Choose résumé file</label>
          </div>
          <button type="button" className={styles.secondary} disabled={busy || !selectedFileName} onClick={() => run(async () => {
            setSourceMessage(null);
            const data = new FormData();
            const file = upload.current?.files?.[0];
            if (file) data.set("resume", file);
            const result = await prepareResume(data);
            if (result.error !== undefined) setSourceMessage({ text: result.error, error: true });
            else {
              setContext(result.text);
              setConsent(false);
              setSourceMessage({ text: "Text is ready to review." });
              requestAnimationFrame(() => contextField.current?.focus());
            }
          }, setSourceMessage)}>Read file locally</button>
        </div>
        <p id={`${uploadId}-help`}>Optional · PDF, TXT, or Markdown up to 4 MB.</p>
        <p id={`${uploadId}-status`} role="status">{selectedFileName || "No file selected"}</p>
      </div>
      <details className={styles.disclosure}>
        <summary>Keep a local copy of the source</summary>
        <p>This copy stays in this workspace, separate from the Resumes library and its attachments.</p>
        {retainedFile && <p><a className={styles.inlineLink} href="/personal-info/resume" download>Download {retainedFile}</a></p>}
        <div className={styles.controls}>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => run(async () => {
            const result = await saveCareerSource(sourceForm());
            if (result.error !== undefined) setSourceMessage({ text: result.error, error: true });
            else {
              setRetained(true);
              setRetainedFile(result.name);
              setSourceMessage({ text: "Career source saved locally." });
            }
          }, setSourceMessage)}>Save source locally</button>
          {retained && <button type="button" className={styles.secondary} disabled={busy} onClick={() => run(async () => {
            await removeCareerSource();
            setRetained(false);
            setRetainedFile(null);
            setContext("");
            setConsent(false);
            if (upload.current) upload.current.value = "";
            setSelectedFileName("");
            setSourceMessage({ text: "Saved source removed." });
          }, setSourceMessage)}>Remove saved source</button>}
        </div>
      </details>
      <div className={styles.model}>
        <h3>Profile suggestions</h3>
        {model === "unavailable" ? <>
          <p>Model setup needed. You can write and save your profile below.</p>
          <details className={styles.disclosure}>
            <summary>Set up OpenAI on this Mac</summary>
            <p>In Keychain Access, add your approved OpenAI project key as a password item named <strong>NetworkPilot Personal Profile OpenAI</strong>. Use your macOS short account name. Start a separate private workspace with <code>--openai</code> after its port.</p>
          </details>
        </> : <>
          <p>{model === "openai"
            ? `OpenAI (${modelName}) is configured. Generating sends the career text above and may use API credit. Remove any details you prefer to keep on this Mac.`
            : "Fictional model rehearsal. Suggestions use the text above locally and make no model request."}</p>
          <label className={styles.check}>
            <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
            {model === "openai" ? "I agree to send the displayed career text to OpenAI for this request." : "Use the displayed fictional career text for this rehearsal."}
          </label>
          <button type="button" className={styles.secondary} disabled={busy || !consent || !context.trim()} onClick={() => run(async () => {
            setConsent(false);
            setSourceMessage({ text: model === "openai" ? "Requesting suggestions…" : "Reading fictional career text…" });
            const result = await suggestCareerProfile(context, consent);
            if (!("suggestions" in result) || !result.suggestions) setSourceMessage({ text: result.error ?? "No suggestions were available.", error: true });
            else {
              setFields((current) => ({
                ...current,
                headline: result.suggestions.headline || current.headline,
                background: result.suggestions.background || current.background,
              }));
              setProposedFacts(result.suggestions.facts);
              setSuggestionSource(context);
              setPreferences(result.suggestions.preferences);
              setSourceMessage({ text: "Suggestions are ready. Review and edit them before saving." });
              setProfileMessage({ text: "Review the suggested headline and background before saving." });
              reviewTitle.current?.focus();
            }
          }, setSourceMessage)}>Generate suggestions</button>
        </>}
      </div>
      <Feedback message={sourceMessage} />
    </section>

    <form className={styles.section} aria-labelledby="review-profile" onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        const result = await saveCareerProfile(version, fields, (fields.approvedFacts ?? []).flatMap(fact => factTokens[fact.evidence] ? [factTokens[fact.evidence]] : []));
        if ("error" in result) setProfileMessage({ text: result.error, error: true });
        else {
          setVersion(result.profile.version);
          setFields(result.profile.fields);
          setProfileMessage({ text: "Profile saved on this Mac." });
        }
      }, setProfileMessage);
    }}>
      <h2 ref={reviewTitle} id="review-profile" tabIndex={-1}>{version ? "Your profile" : "Review your profile"}</h2>
      <fieldset className={styles.profileFields} disabled={busy}>
        <label className={styles.field}>Name<input value={fields.name} maxLength={100} onChange={(event) => update("name", event.target.value)} autoComplete="name" /></label>
        <label className={styles.field}>Professional headline<input value={fields.headline} maxLength={160} onChange={(event) => update("headline", event.target.value)} /></label>
        <label className={styles.field}>Background<textarea rows={5} value={fields.background} maxLength={4000} onChange={(event) => update("background", event.target.value)} /></label>
      </fieldset>
      <details className={styles.careerDetails}>
        <summary>Education and work experience</summary>
        <p>{[educationSummary(fields.education), workSummary(fields.work)].filter(Boolean).join(" · ") || "Add your current or most recent details."}</p>
        <fieldset disabled={busy}>
          <EducationFields value={fields.education} onChange={value => update("education", value)} />
          <ExperienceFields value={fields.work} onChange={value => update("work", value)} />
        </fieldset>
      </details>
      <fieldset className={styles.goals} disabled={busy}>
        <legend>Facts approved for drafts</legend>
        <p>Confirm each source line you’d like NetworkPilot to use in a relevant message. Saving your profile applies these choices.</p>
        {!proposedFacts.length && !(fields.approvedFacts ?? []).length &&
          <p>Generate profile suggestions to review facts from your career context.</p>}
        {!suggestionsAreCurrent && suggestionSource !== undefined &&
          <p>Career text changed. Generate suggestions again to review the current text. Facts you already checked are kept.</p>}
        {[...new Map([...(fields.approvedFacts ?? []), ...(suggestionsAreCurrent ? proposedFacts : [])].map(fact => [fact.evidence, fact])).values()].map(fact =>
          <div key={fact.evidence} className={styles.fact}>
            <label className={styles.check}>
              <input type="checkbox" checked={fields.approvedFacts?.some(value => value.evidence === fact.evidence) ?? false}
                disabled={(fields.approvedFacts?.length ?? 0) >= 8 && !fields.approvedFacts?.some(value => value.evidence === fact.evidence)}
                onChange={(event) => {
                  if ("approvalToken" in fact && typeof fact.approvalToken === "string") {
                    const token = fact.approvalToken;
                    setFactTokens(current => ({ ...current, [fact.evidence]: token }));
                  }
                  const reviewed = (fields.approvedFacts ?? []).filter(value => value.evidence !== fact.evidence);
                  update("approvedFacts", event.target.checked ? [...reviewed, { evidence: fact.evidence, sentence: fact.sentence, topics: fact.topics }] : reviewed);
                }} />
              {fact.sentence}
            </label>
            <p>Source: {fact.evidence}</p>
          </div>)}
      </fieldset>
      <fieldset className={styles.goals} disabled={busy}>
        <legend>Writing voice</legend>
        <label className={styles.field}>Tone
          <select value={fields.voice ?? "direct"} onChange={(event) => update("voice", event.target.value === "warm" ? "warm" : "direct")}>
            <option value="direct">Plain and direct</option>
            <option value="warm">Warm and direct</option>
          </select>
        </label>
      </fieldset>
      {suggestionsAreCurrent && preferences && (preferences.roles.length > 0 || preferences.findJob || preferences.growNetwork || preferences.voice) &&
        <div className={styles.fact}>
          <strong>Suggested preferences from your source</strong>
          <p>{[...preferences.roles, preferences.findJob ? "Find a job" : "", preferences.growNetwork ? "Grow my network" : "",
            preferences.voice === "warm" ? "Warm and direct" : preferences.voice === "direct" ? "Plain and direct" : ""].filter(Boolean).join(" · ")}</p>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => {
            setFields(current => ({ ...current,
              targetRoles: preferences.roles.length ? preferences.roles.join(", ").slice(0, 500) : current.targetRoles,
              findJob: current.findJob || preferences.findJob, growNetwork: current.growNetwork || preferences.growNetwork,
              voice: preferences.voice ?? current.voice }));
            setPreferences(undefined);
          }}>Use these preferences</button>
        </div>}
      <fieldset className={styles.goals} disabled={busy}>
        <legend>What would you like to do?</legend>
        <label className={styles.check}><input type="checkbox" checked={fields.findJob} onChange={(event) => update("findJob", event.target.checked)} />Find a job</label>
        <div className={styles.jobDetails}>
          <label className={styles.field}>Career stage
            <select value={fields.stage} onChange={(event) => update("stage", event.target.value as ProfileFields["stage"])}>
              <option value="">Select a stage (optional)</option>
              {careerStages.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className={styles.field}>Target roles <span>Optional</span>
            <input value={fields.targetRoles} maxLength={500} onChange={(event) => update("targetRoles", event.target.value)} />
          </label>
        </div>
        <PersonalSearchChips label="Industries (optional)" name="industry" choices={[]} maxSelections={6}
          initial={fields.industries?.map(item => item.value) ?? []}
          initialLabels={Object.fromEntries((fields.industries ?? []).map(item => [item.value, item.label]))}
          onSelection={(values, labels) => update("industries", values.map(value => ({ value, label: labels[value] ?? value })))} />
        <label className={styles.check}><input type="checkbox" checked={fields.growNetwork} onChange={(event) => update("growNetwork", event.target.checked)} />Grow my network</label>
        <label className={styles.field}>Another goal <span>Optional</span>
          <input value={fields.customGoal} maxLength={240} onChange={(event) => update("customGoal", event.target.value)} />
        </label>
      </fieldset>
      <div className={styles.controls}>
        <button className={styles.primary} disabled={busy}>Save profile</button>
        <Feedback message={profileMessage} />
      </div>
    </form>
  </>;
}
