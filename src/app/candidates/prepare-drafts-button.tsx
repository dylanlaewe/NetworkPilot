"use client";

import { useFormStatus } from "react-dom";
import styles from "./candidates-command.module.css";
import transaction from "@/app/transactional-surface.module.css";

export function PrepareDraftsButton() {
  const { pending } = useFormStatus();
  return <button className={`${transaction.primary} ${styles.livePrimary}`} disabled={pending}>
    {pending ? "Preparing drafts…" : "Prepare selected drafts"}
  </button>;
}
