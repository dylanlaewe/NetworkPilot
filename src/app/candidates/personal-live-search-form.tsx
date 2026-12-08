"use client";

import {useRef, useState} from "react";
import {useFormStatus} from "react-dom";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { PERSONAL_TARGET_ROLES } from "@/domain/candidates/personal-discovery";
import { DEFAULT_PERSONAL_TARGET, MAX_PERSONAL_TARGET, PERSONAL_SEARCH_PAGES_PER_GROUP, personalLookupAllowance, type PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import { PersonalSearchChips } from "./personal-search-chips";
import { searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import type { AISearchProposal, AISearchSetup } from "@/application/personal-profile/search-proposal";
import { AISearchControl } from "./ai-search-control";
import { JobPostingInput } from "./job-posting-input";
import { LoadingTiles } from "@/app/ui/loading-tiles";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

function SearchSubmit({ unavailable }: { unavailable: boolean }) {
  const {pending} = useFormStatus();
  return <div className={styles.personalSubmit}>
    {pending && <LoadingTiles label="Finding people…" />}
    <button className={`${transaction.primary} ${styles.livePrimary}`} disabled={pending || unavailable}>Find people</button>
  </div>;
}

export function PersonalLiveSearchForm({ initial, bucket, available, requestId, retained, companies, industryLabels, target, aiSetup, rehearsal = false, postingEnabled = false }: {
  initial?: PersonalLiveSearchCriteria; bucket?: RecipientBucket; available: boolean; requestId: string; retained: string[]; companies: string[];
  industryLabels: Readonly<Record<string,string>>;
  target?: number;
  aiSetup?: AISearchSetup;
  rehearsal?: boolean;
  postingEnabled?: boolean;
}) {
  const initialTarget = target ?? DEFAULT_PERSONAL_TARGET;
  const presets = [1,3,5,10];
  const [custom,setCustom] = useState(!presets.includes(initialTarget));
  const [desired,setDesired] = useState(String(initialTarget));
  const [prepared, setPrepared] = useState<{ roles: string[]; revision: number }>();
  const [postingCompanies, setPostingCompanies] = useState<{ values: string[]; revision: number }>();
  const manualRevision = useRef(0);
  const [groupOverride, setGroupOverride] = useState<readonly RecipientBucket[]>();
  const [proposalMessage, setProposalMessage] = useState("");
  const [awaitingProposal, setAwaitingProposal] = useState(false);
  const selected = groupOverride ?? initial?.groups ?? RECIPIENT_BUCKETS;
  const requestRevision = useRef(0);
  function markManualEdit() {
    manualRevision.current++;
  }
  function prepareProposal(proposal: AISearchProposal) {
    if (manualRevision.current !== requestRevision.current) {
      setProposalMessage("Filters changed after you requested the proposal. Generate a new proposal to use it.");
      return;
    }
    setGroupOverride(proposal.groups);
    setPrepared((prior) => ({ roles: proposal.roles, revision: (prior?.revision ?? 0) + 1 }));
    setProposalMessage("Suggested filters are ready to edit.");
  }
  if (!available && !aiSetup) return <p role="status">Apollo is unavailable. Check the connection in Settings.</p>;
  const initialCompanies = initial?.companies ?? (initial?.company ? [initial.company] : []);
  return <form className={styles.personalSearch} action={searchLivePersonalCandidates}
    onSubmit={(event) => { if (!available || awaitingProposal) event.preventDefault(); }}>
    <input type="hidden" name="confirmation" value="confirmed" />
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="bucket" value={bucket ?? "all"} />
    {retained.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
    <div className={styles.personalSearchHeading}>
      <h2>{bucket ? `Find people in ${BUCKET_LABELS[bucket]}` : "Find people"}</h2>
      {!bucket && aiSetup && <AISearchControl setup={aiSetup}
        onPrepare={prepareProposal} onComplete={() => setAwaitingProposal(false)}
        onRequest={() => { requestRevision.current = manualRevision.current; setProposalMessage(""); setAwaitingProposal(true); }} />}
    </div>
    {proposalMessage && <p role="status" className={styles.aiSearchError}>{proposalMessage}</p>}
    {postingEnabled && <JobPostingInput rehearsal={rehearsal} onUse={({ title, company }) => {
      markManualEdit();
      setPrepared(prior => ({ roles: [title], revision: (prior?.revision ?? 0) + 1 }));
      setPostingCompanies(prior => ({ values: company ? [company] : [], revision: (prior?.revision ?? 0) + 1 }));
    }} />}
    {!bucket ? <fieldset className={styles.personalSearchGroups}>
      <legend>Who do you want to meet?</legend>
      {RECIPIENT_BUCKETS.map(group => <label key={group}>
        <input type="checkbox" name="groups" value={group} checked={selected.includes(group)} onChange={event => {
          markManualEdit();
          setGroupOverride(event.target.checked ? [...selected, group] : selected.filter(value => value !== group));
        }} /> {BUCKET_LABELS[group]}
      </label>)}
    </fieldset> : null}
    <div className={styles.personalSearchFilters}>
      <PersonalSearchChips key={`roles:${prepared?.revision ?? 0}`} label="Target roles" name="title" choices={PERSONAL_TARGET_ROLES}
        initial={prepared?.roles ?? initial?.titles ?? []} onEdit={markManualEdit} />
      <PersonalSearchChips label="Industries (optional)" name="industry" choices={[]} initial={initial?.industries ?? []} initialLabels={industryLabels} maxLength={160} />
      <PersonalSearchChips key={`companies:${postingCompanies?.revision ?? 0}`} label="Companies (optional)" name="company" choices={companies}
        initial={postingCompanies?.values ?? initialCompanies} maxLength={160} />
    </div>
    {!available && <p role="status">Apollo sourcing is unavailable in this workspace. You can still prepare and edit filters.</p>}
    <div className={styles.personalSearchActions}>
      <div>
        <label>People to find <select name={custom ? undefined : "target"} value={custom ? "custom" : desired}
          onChange={event=>{
            const value = event.target.value;
            setCustom(value === "custom");
            if (value !== "custom") setDesired(value);
          }} aria-describedby="personal-apollo-credit-help">
          {presets.map(count=><option key={count} value={count}>{count}</option>)}
          <option value="custom">Custom</option>
        </select></label>
        {custom ? <label>Custom target <input name="target" type="number" min={1} max={MAX_PERSONAL_TARGET} step={1} required value={desired}
          onChange={event=>setDesired(event.target.value)} aria-describedby="personal-apollo-credit-help" /></label> : null}
        {available && !rehearsal ? <p id="personal-apollo-credit-help">Across all selected groups. Reuses verified contacts first, then checks up to {PERSONAL_SEARCH_PAGES_PER_GROUP} result pages per group.
          {/^\d+$/.test(desired) && Number(desired)>=1 && Number(desired)<=MAX_PERSONAL_TARGET
            ? ` Up to ${personalLookupAllowance(Number(desired))} new lookups and included Apollo credits total. A lookup can use a credit even if no usable email is returned.`
            : ` Choose 1–${MAX_PERSONAL_TARGET} people to see the maximum credit use.`}</p> : <p id="personal-apollo-credit-help">
              {rehearsal ? "Fictional contacts across the selected groups. No Apollo credits used." : "Across all selected groups."}</p>}
      </div>
      <SearchSubmit unavailable={!available || awaitingProposal} />
    </div>
  </form>;
}
