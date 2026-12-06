"use client";

import {useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent} from "react";
import {useFormStatus} from "react-dom";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { PERSONAL_TARGET_ROLES } from "@/domain/candidates/personal-discovery";
import { DEFAULT_PERSONAL_TARGET, MAX_PERSONAL_TARGET, PERSONAL_SEARCH_PAGES_PER_GROUP, personalLookupAllowance, normalizeSearchText, type PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import type {PersonalReferenceChoice} from "@/domain/candidates/reference-catalog";
import { searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import type { AISearchProposal, AISearchSetup } from "@/application/personal-profile/search-proposal";
import { AISearchControl } from "./ai-search-control";
import { JobPostingInput } from "./job-posting-input";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

function SearchChips({label, name, choices, initial, initialLabels, maxLength = 120, onEdit}: {
  label: string; name: string; choices: readonly string[]; initial: readonly string[]; initialLabels?: Readonly<Record<string,string>>; maxLength?: number; onEdit?: () => void;
}) {
  const uid = useId();
  const [selected, setSelected] = useState([...initial]);
  const [labels, setLabels] = useState(initialLabels ?? {});
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [browseCount, setBrowseCount] = useState(25);
  const [result, setResult] = useState<{query: string; options: PersonalReferenceChoice[]; next: number | null; count: number} | null>(null);
  const normalized = normalizeSearchText(query);
  function remove(value: string, event: MouseEvent<HTMLButtonElement>) {
    const input = document.getElementById(`${uid}-input`);
    if (event.detail === 0) input?.focus();
    onEdit?.();
    setSelected(current => current.filter(item => item !== value));
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const options: PersonalReferenceChoice[] = [];
        let next: number | null = 0, count = 0;
        while (next !== null && options.length < browseCount) {
          const response = await fetch(`/api/personal/reference?${new URLSearchParams({kind:name,q:normalized,offset:String(next)})}`, {signal:controller.signal});
          if (!response.ok) throw new Error("personal-catalog-unavailable");
          const data = await response.json() as {choices: PersonalReferenceChoice[]; next: number | null; count: number};
          options.push(...data.choices); next = data.next; count = data.count;
        }
        if (!controller.signal.aborted) setResult({query:normalized,options,next,count});
      } catch { if (!controller.signal.aborted) setResult(null); }
    }, normalized ? 120 : 0);
    return () => {clearTimeout(timer);controller.abort();};
  }, [name, open, normalized, browseCount]);
  const activeResult = result?.query === normalized ? result : null;
  const suggestions: PersonalReferenceChoice[] = activeResult?.options ?? choices.filter(choice => normalizeSearchText(choice).includes(normalized)).map(label => ({label}));
  const remaining = suggestions.filter(choice => !selected.some(value => normalizeSearchText(value) === normalizeSearchText(choice.value ?? choice.label)));
  const custom = normalized && !suggestions.some(choice => normalizeSearchText(choice.label) === normalized || choice.value === normalized) &&
    !selected.some(value => normalizeSearchText(value) === normalized) ? query.trim() : "";
  const options = [...remaining, ...(custom ? [{label:custom,detail:undefined,custom:true}] : []),
    ...(activeResult?.next != null ? [{label:"Show more suggestions", detail:undefined, more:true}] : [])];
  const expanded = open && options.length > 0 && selected.length < 12;
  function add(value: string, label?: string) {
    const next = value.trim();
    if (next && selected.length < 12 && !selected.some(item => normalizeSearchText(item) === normalizeSearchText(next))) {
      onEdit?.();
      setSelected([...selected, next]);
      if (label) setLabels(current => ({...current,[next]:label}));
    }
    setQuery(""); setActive(-1); setBrowseCount(25);
  }
  function choose(option: (typeof options)[number]) {
    if ("more" in option) {setBrowseCount(browseCount + 25); return;}
    add("value" in option ? option.value ?? option.label : option.label, option.label);
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault(); setOpen(true);
      setActive(event.key === "ArrowDown" ? (active + 1) % options.length : (active <= 0 ? options.length - 1 : active - 1));
    } else if (event.key === "Escape") {event.preventDefault(); setOpen(false); setActive(-1);}
    else if (event.key === "Enter" && (query.trim() || active >= 0)) {
      event.preventDefault();
      const option=options[active] ?? remaining.find(choice => normalizeSearchText(choice.label) === normalized || choice.value === normalized);
      if(option)choose(option);else add(query);
    }
  }
  return <div className={styles.personalTypeahead}>
    <label htmlFor={`${uid}-input`}>{label}</label>
    <input id={`${uid}-input`} className={transaction.field} role="combobox" name={name}
      aria-autocomplete="list" aria-expanded={expanded} aria-controls={`${uid}-options`}
      aria-activedescendant={expanded && active >= 0 ? `${uid}-${active}` : undefined}
      placeholder={`Search or add ${name === "title" ? "a role" : name === "industry" ? "an industry" : "a company or domain"}`}
      value={query} maxLength={maxLength} autoComplete="off" onFocus={() => setOpen(true)} onBlur={() => {setOpen(false);setActive(-1);}}
      onChange={event => {onEdit?.();setQuery(event.target.value);setActive(-1);setOpen(true);setBrowseCount(25);}} onKeyDown={keyDown} />
    <div className={styles.personalSearchChips} aria-live="polite">
      {selected.map(value => <span key={value}>
        <input type="hidden" name={name} value={value} />
        <button type="button" aria-label={`Remove ${labels[value] ?? value}`} onClick={event => remove(value, event)}>
          {labels[value] ?? value} <span aria-hidden="true">×</span>
        </button>
      </span>)}
    </div>
    <div className={styles.personalTypeaheadPopup} hidden={!open || (!expanded && !activeResult)}>
      {activeResult && open ? <small role="status">{activeResult.count.toLocaleString()} {normalized ? "matches in the directory" : "directory entries"}</small> : null}
      <ul className={styles.personalTypeaheadOptions} id={`${uid}-options`} role="listbox" aria-label={label} hidden={!expanded}>
        {options.map((option, index) => <li key={"value" in option ? option.value ?? option.label : option.label} role="option" id={`${uid}-${index}`} aria-selected={active === index}
          ref={node => { if (active === index) node?.scrollIntoView({block:"nearest"}); }}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>
          {"custom" in option ? `Add “${option.label}”` : option.label}
          {option.detail ? <small>{option.detail}</small> : null}
        </li>)}
      </ul>
    </div>
  </div>;
}

function SearchSubmit({ unavailable }: { unavailable: boolean }) {
  const {pending} = useFormStatus();
  return <button className={`${transaction.primary} ${styles.livePrimary}`} disabled={pending || unavailable}>{pending ? "Finding people…" : "Find people"}</button>;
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
        }} /> <i data-cutout-checkbox aria-hidden="true" /> {BUCKET_LABELS[group]}
      </label>)}
    </fieldset> : null}
    <div className={styles.personalSearchFilters}>
      <SearchChips key={`roles:${prepared?.revision ?? 0}`} label="Target roles" name="title" choices={PERSONAL_TARGET_ROLES}
        initial={prepared?.roles ?? initial?.titles ?? []} onEdit={markManualEdit} />
      <SearchChips label="Industries (optional)" name="industry" choices={[]} initial={initial?.industries ?? []} initialLabels={industryLabels} maxLength={160} />
      <SearchChips key={`companies:${postingCompanies?.revision ?? 0}`} label="Companies (optional)" name="company" choices={companies}
        initial={postingCompanies?.values ?? initialCompanies} maxLength={160} />
    </div>
    {!available && <p role="status">Apollo sourcing is unavailable in this workspace. You can still prepare and edit filters.</p>}
    {rehearsal && <p role="status">Fictional people only. Find people here uses no Apollo credits.</p>}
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
            : ` Choose 1–${MAX_PERSONAL_TARGET} people to see the maximum credit use.`}</p> : <p id="personal-apollo-credit-help">Across all selected groups.</p>}
      </div>
      <SearchSubmit unavailable={!available || awaitingProposal} />
    </div>
  </form>;
}
