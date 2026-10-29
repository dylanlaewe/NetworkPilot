"use client";

import { useState } from "react";
import { NetworkCommandShell } from "@/app/network-command-shell";
import { DEMO_FIXTURE, DEMO_PROFILE } from "@/demo/mode";
import { Icon } from "@/app/ui/glyph";
import { BrandMark } from "@/app/brand-mark";
import styles from "./today-command.module.css";

type Stage = "generated" | "approved" | "draft-created" | "sent" | "replied";
const labels: Record<Stage, string> = { generated: "Review draft", approved: "Create mock Gmail draft", "draft-created": "Simulate send", sent: "Record sample reply", replied: "Reply recorded" };
const next: Partial<Record<Stage, Stage>> = { generated: "approved", approved: "draft-created", "draft-created": "sent", sent: "replied" };
const lifecycle = ["Candidate", "Draft", "Sent", "Reply"] as const;

export function DemoToday() {
  const [stage, setStage] = useState<Stage>("generated");
  const recipient = DEMO_FIXTURE.recipients[0];
  const company = DEMO_FIXTURE.companies[0];
  return <NetworkCommandShell current="today" status="Demo mode · synthetic data only">
    <div className={styles.today}>
      <header className={styles.topbar}><strong>Today</strong><span>Demo mode · synthetic data</span></header>
      <section className={styles.conversation}>
        <header className={styles.welcome}><BrandMark className={styles.assistantMark} size={32}/><div><h1>Good morning, {DEMO_PROFILE.name}</h1><p>Here’s the safest next step in your demo workspace.</p></div></header>
        <article className={styles.primaryTask}>
          <div className={styles.taskCopy}><span className={styles.taskLabel}>Recommended next</span><h2>{labels[stage]}</h2><p>{recipient} at {company} · No live provider, Gmail, or real contact is available in demo mode.</p></div>
          <div className={styles.taskMeta}><span><b>1</b> waiting</span><ol className={styles.journey} aria-label="Relationship lifecycle">{lifecycle.map((label,index)=>{const active=stage==="sent"?2:stage==="replied"?3:1;return <li key={label} data-state={index<active?"complete":index===active?"active":"upcoming"}><i aria-hidden="true"/><span>{label}</span></li>;})}</ol></div>
          <button className={styles.continueAction} type="button" disabled={!next[stage]} onClick={() => next[stage] && setStage(next[stage]!)}><span>{labels[stage]}</span><Icon name="chevron" /></button>
        </article>
        <section className={styles.later}><div className={styles.sectionHeading}><h2>Also on your radar</h2><span>1 item</span></div><div><b>1</b><span><strong>Review the simulated relationship</strong><small>The demo preserves the same explicit lifecycle without external side effects.</small></span><Icon name="chevron" /></div></section>
      </section>
    </div>
  </NetworkCommandShell>;
}
