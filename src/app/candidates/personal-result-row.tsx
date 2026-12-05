"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import {dismissLivePersonalResult} from "@/app/personal-apollo-actions";
import styles from "./candidates-command.module.css";

function Trash() {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M4 7h16m-14 0 1 14h10l1-14M9 7V3h6v4m-5 4v6m4-6v6" />
  </svg>;
}

export function PersonalResultRow({searchId, personId, dismissed, children}: {
  searchId:string; personId:string; dismissed:boolean; children:ReactNode;
}) {
  const [revealed, setRevealed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const start = useRef<{x:number;y:number} | null>(null);
  const action = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!pending && restoreFocus.current) {
      action.current?.focus();
      restoreFocus.current = false;
    }
  }, [dismissed, pending]);
  async function dismiss(next: boolean) {
    if (pending) return;
    restoreFocus.current = action.current?.matches(":focus-visible") ?? false;
    setPending(true); setError(false);
    try { await dismissLivePersonalResult(searchId, personId, next); setRevealed(false); }
    catch { setError(true); }
    finally { setPending(false); }
  }
  return <li className={styles.personalReadyRow} data-swipe-revealed={revealed || undefined}
    onPointerDown={event => {if (event.pointerType === "touch" && !(event.target as HTMLElement).closest("button, a")) start.current={x:event.clientX,y:event.clientY};}}
    onPointerCancel={() => {start.current=null;}}
    onPointerUp={event => {
      const initial = start.current;
      start.current=null;
      if (!initial || Math.abs(event.clientY-initial.y) > 45) return;
      const dx=event.clientX-initial.x;
      if(dx <= -55)setRevealed(true);
      if(dx >= 55)setRevealed(false);
    }}>
    {dismissed ? <div className={styles.personalResultUndo}><span role="status">Hidden from these results.</span><button ref={action} type="button" className={styles.liveSecondary} onClick={() => dismiss(false)} disabled={pending}>Undo</button></div> : <>
      <div className={styles.personalReadyContent}>{children}</div>
      <button ref={action} className={styles.personalResultTrash} type="button" aria-label="Dismiss candidate from search results" onClick={() => dismiss(true)} disabled={pending}><Trash /></button>
    </>}
    {error ? <small role="alert">Couldn’t update this result. Try again.</small> : null}
  </li>;
}
