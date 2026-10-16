import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./network-command.module.css";
import { RecipientBucketNavigation, type BucketNavigationData } from "./recipient-bucket-navigation";
import { CommandMenu } from "./command-menu";
import { Icon } from "./ui/glyph";

export type NetworkDestination = "today" | "drafts" | "sent" | "candidates" | "resumes" | "system";

const primaryDestinations = [
  { id: "today", label: "Today" },
  { id: "drafts", label: "Drafts" },
  { id: "candidates", label: "Candidates" },
  { id: "sent", label: "Sent" },
] as const;
const routeSteps: Record<(typeof primaryDestinations)[number]["id"], string> = {
  today: "NOW",
  drafts: "WRITE",
  candidates: "FIND",
  sent: "TRACK",
};
const secondaryDestinations = [
  { id: "resumes", label: "Resumes" },
  { id: "system", label: "Settings" },
] as const;

export function NetworkIcon({ name }: { name: NetworkDestination }) {
  return <Icon className={styles.icon} name={name} />;
}

export function NetworkNavigation({ current, status }: { current: NetworkDestination; status: string }) {
  return <>
    <aside className={styles.sidebar} aria-label="NetworkPilot navigation">
      <Link className={styles.brand} href="/today"><span className={styles.brandMark} aria-hidden="true"><i /><i /></span><strong>NetworkPilot</strong></Link>
      <nav className={styles.primaryNav} aria-label="Primary navigation">
        {primaryDestinations.map(({ id, label }) => <Link key={id} href={`/${id}`} aria-current={current === id ? "page" : undefined}><span className={styles.routeNode} aria-hidden="true">{routeSteps[id]}</span><NetworkIcon name={id} /><span>{label}</span></Link>)}
      </nav>
      <nav className={styles.secondaryNav} aria-label="Supporting navigation">
        {secondaryDestinations.map(({ id, label }) => <Link key={id} href={id === "system" ? "/" : `/${id}`} aria-current={current === id ? "page" : undefined}><NetworkIcon name={id} /><span>{label}</span></Link>)}
      </nav>
      <div className={styles.profile} title={status}><span className={styles.profileMark} aria-hidden="true">D</span><span><strong>Dylan</strong><small>{status}</small></span></div>
    </aside>
    <header className={styles.mobileHeader}>
      <Link className={styles.brand} href="/today"><span className={styles.brandMark} aria-hidden="true"><i /><i /></span><strong>NetworkPilot</strong></Link>
    </header>
    <nav className={styles.mobileNav} aria-label="Primary navigation">
      {primaryDestinations.map(({ id, label }) => <Link key={id} href={`/${id}`} aria-current={current === id ? "page" : undefined}><NetworkIcon name={id} /><span>{label}</span></Link>)}
    </nav>
    <CommandMenu />
  </>;
}

export function NetworkCommandShell({ current, status, children, bucketNavigation }: { current: NetworkDestination; status: string; children: ReactNode; bucketNavigation?: BucketNavigationData }) {
  return <main className={styles.shell} data-five-bucket={bucketNavigation ? "true" : undefined}>
    <a className={styles.skipLink} href="#workspace-content">Skip to workspace</a>
    <NetworkNavigation current={current} status={status} />
    <section id="workspace-content" tabIndex={-1} className={styles.workspace}>{bucketNavigation ? <RecipientBucketNavigation data={bucketNavigation} /> : null}{children}</section>
  </main>;
}

export { styles as networkCommandStyles };
