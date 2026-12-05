"use client";

import {useEffect,useState} from "react";
import styles from "./candidates-command.module.css";

export function PersonalFindShortfall({requestId,count}: {requestId:string;count:number}) {
  const [visible,setVisible] = useState(false);
  const [fading,setFading] = useState(false);
  useEffect(()=>{
    const key = `networkpilot.find-shortfall.${requestId}`;
    let fade:number, remove:number;
    try { if (sessionStorage.getItem(key)) return; } catch { /* Storage may be unavailable. */ }
    const show = window.requestAnimationFrame(()=>{
      try { sessionStorage.setItem(key,"shown"); } catch { /* The alert still works without storage. */ }
      setVisible(true);
      fade = window.setTimeout(()=>setFading(true),6000);
      remove = window.setTimeout(()=>setVisible(false),8000);
    });
    return ()=>{window.cancelAnimationFrame(show);window.clearTimeout(fade);window.clearTimeout(remove);};
  },[requestId]);
  return <div role="status" aria-atomic="true">
    {visible ? <div className={styles.personalFindToast} data-fading={fading || undefined}>
      {count === 0 ? "Could not find any candidates!" : `Could only find ${count} ${count === 1 ? "candidate" : "candidates"}.`}
    </div> : null}
  </div>;
}
