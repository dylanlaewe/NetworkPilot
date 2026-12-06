"use client";

import {useEffect, useId, useState, type KeyboardEvent, type MouseEvent} from "react";
import { normalizeSearchText } from "@/domain/candidates/personal-live-search";
import type {PersonalReferenceChoice} from "@/domain/candidates/reference-catalog";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

export function PersonalSearchChips({label, name, choices, initial, initialLabels, maxLength = 120, maxSelections = 12, onEdit, onSelection}: {
  label: string; name: string; choices: readonly string[]; initial: readonly string[]; initialLabels?: Readonly<Record<string,string>>; maxLength?: number; maxSelections?: number; onEdit?: () => void; onSelection?: (values: string[], labels: Record<string, string>) => void;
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
    const next = selected.filter(item => item !== value);
    setSelected(next);
    onSelection?.(next, labels);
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
  const expanded = open && options.length > 0 && selected.length < maxSelections;
  function add(value: string, label?: string) {
    const next = value.trim();
    if (next && selected.length < maxSelections && !selected.some(item => normalizeSearchText(item) === normalizeSearchText(next))) {
      onEdit?.();
      const nextSelected = [...selected, next];
      const nextLabels = label ? { ...labels, [next]: label } : labels;
      setSelected(nextSelected);
      setLabels(nextLabels);
      onSelection?.(nextSelected, nextLabels);
    }
    setQuery(""); setActive(-1); setBrowseCount(25); setOpen(false);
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
