"use client";

import {useId, useState, type KeyboardEvent} from "react";
import {useFormStatus} from "react-dom";
import { BUCKET_LABELS, RECIPIENT_BUCKETS, type RecipientBucket } from "@/domain/recipient-buckets";
import { PERSONAL_TARGET_ROLES } from "@/domain/candidates/personal-discovery";
import { normalizeSearchText, type PersonalLiveSearchCriteria } from "@/domain/candidates/personal-live-search";
import { searchLivePersonalCandidates } from "@/app/personal-apollo-actions";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

const industries = ["financial services", "computer software", "information technology & services", "hospital & health care", "industrial automation", "higher education", "research", "retail"];

function SearchChips({label, name, choices, initial, maxLength = 100}: {
  label: string; name: string; choices: readonly string[]; initial: readonly string[]; maxLength?: number;
}) {
  const uid = useId();
  const [selected, setSelected] = useState([...initial]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const normalized = normalizeSearchText(query);
  const remaining = choices.filter(choice => normalizeSearchText(choice).includes(normalized) &&
    !selected.some(value => normalizeSearchText(value) === normalizeSearchText(choice))).slice(0, 7);
  const custom = normalized && !choices.some(choice => normalizeSearchText(choice) === normalized) &&
    !selected.some(value => normalizeSearchText(value) === normalized) ? query.trim() : "";
  const options = [...remaining, ...(custom ? [custom] : [])];
  const expanded = open && options.length > 0 && selected.length < 12;
  function add(value: string) {
    const next = value.trim();
    if (next && selected.length < 12 && !selected.some(item => normalizeSearchText(item) === normalizeSearchText(next)))
      setSelected([...selected, next]);
    setQuery(""); setActive(-1);
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault(); setOpen(true);
      setActive(event.key === "ArrowDown" ? (active + 1) % options.length : (active <= 0 ? options.length - 1 : active - 1));
    } else if (event.key === "Escape") {event.preventDefault(); setOpen(false); setActive(-1);}
    else if ((event.key === "Enter" || event.key === ",") && (query.trim() || active >= 0)) {
      event.preventDefault(); add(options[active] ?? remaining.find(choice => normalizeSearchText(choice) === normalized) ?? query);
    }
  }
  return <div className={styles.personalTypeahead}>
    <label htmlFor={`${uid}-input`}>{label}</label>
    <input id={`${uid}-input`} className={transaction.field} role="combobox" name={name}
      aria-autocomplete="list" aria-expanded={expanded} aria-controls={`${uid}-options`}
      aria-activedescendant={expanded && active >= 0 ? `${uid}-${active}` : undefined}
      placeholder={`Search or add ${name === "title" ? "a role" : name === "industry" ? "an industry" : "a company or domain"}`}
      value={query} maxLength={maxLength} autoComplete="off" onFocus={() => setOpen(true)} onBlur={() => {setOpen(false);setActive(-1);}}
      onChange={event => {setQuery(event.target.value);setActive(-1);setOpen(true);}} onKeyDown={keyDown} />
    <ul className={styles.personalTypeaheadOptions} id={`${uid}-options`} role="listbox" aria-label={label} hidden={!expanded}>
      {options.map((option, index) => <li key={option} role="option" id={`${uid}-${index}`} aria-selected={active === index}
        onPointerDown={event => event.preventDefault()} onClick={() => add(option)}>{option === custom ? `Add “${option}”` : option}</li>)}
    </ul>
    <div className={styles.personalSearchChips} aria-live="polite">
      {selected.map(value => <span key={value}>
        <input type="hidden" name={name} value={value} />
        <button type="button" aria-label={`Remove ${value}`} onClick={() => setSelected(selected.filter(item => item !== value))}>{value} <span aria-hidden="true">×</span></button>
      </span>)}
    </div>
  </div>;
}

function SearchSubmit() {
  const {pending} = useFormStatus();
  return <button className={transaction.primary} disabled={pending}>{pending ? "Searching…" : "Search Apollo"}</button>;
}

export function PersonalLiveSearchForm({ initial, bucket, available, requestId, retained, companies }: {
  initial?: PersonalLiveSearchCriteria; bucket?: RecipientBucket; available: boolean; requestId: string; retained: string[]; companies: string[];
}) {
  if (!available) return <p role="status">Apollo is unavailable. Check the connection in Settings.</p>;
  const selected = initial?.groups ?? RECIPIENT_BUCKETS;
  const initialCompanies = initial?.companies ?? (initial?.company ? [initial.company] : []);
  return <form className={styles.personalSearch} action={searchLivePersonalCandidates}>
    <input type="hidden" name="confirmation" value="confirmed" />
    <input type="hidden" name="requestId" value={requestId} />
    <input type="hidden" name="bucket" value={bucket ?? "all"} />
    {retained.map(id => <input key={id} type="hidden" name="retainSearch" value={id} />)}
    <h2>{bucket ? `Find people in ${BUCKET_LABELS[bucket]}` : "Find people"}</h2>
    {!bucket ? <fieldset className={styles.personalSearchGroups}>
      <legend>Who do you want to meet?</legend>
      {RECIPIENT_BUCKETS.map(group => <label key={group}>
        <input type="checkbox" name="groups" value={group} defaultChecked={selected.includes(group)} /> {BUCKET_LABELS[group]}
      </label>)}
    </fieldset> : null}
    <div className={styles.personalSearchFilters}>
      <SearchChips label="Target roles" name="title" choices={PERSONAL_TARGET_ROLES} initial={initial?.titles ?? []} />
      <SearchChips label="Industries (optional)" name="industry" choices={industries} initial={initial?.industries ?? []} />
      <SearchChips label="Companies (optional)" name="company" choices={companies} initial={initialCompanies} maxLength={160} />
    </div>
    <div className={transaction.actions}><SearchSubmit /></div>
  </form>;
}
