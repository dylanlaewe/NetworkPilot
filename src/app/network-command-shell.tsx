import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./network-command.module.css";
import { RecipientBucketNavigation, type BucketNavigationData } from "./recipient-bucket-navigation";
import { CommandMenu } from "./command-menu";
import { Icon } from "./ui/glyph";
import { BrandMark } from "./brand-mark";

export type NetworkDestination = "today" | "drafts" | "sent" | "candidates" | "resumes" | "system";

const primaryDestinations = [
  { id: "today", label: "Today" },
  { id: "candidates", label: "Candidates" },
  { id: "drafts", label: "Drafts" },
  { id: "sent", label: "Sent" },
] as const;
const secondaryDestinations = [
  { id: "resumes", label: "Resumes" },
  { id: "system", label: "Settings" },
] as const;

export function NetworkIcon({ name }: { name: NetworkDestination }) {
  return <Icon className={styles.icon} name={name} />;
}

export function NetworkNavigation({ current, status, demoLogin = false }: { current: NetworkDestination; status: string; demoLogin?: boolean }) {
  const mode = process.env.NETWORKPILOT_PERSONAL_LIVE_DISCOVERY === "true" ?
    process.env.NETWORKPILOT_PERSONAL_MOCK === "true" ? "Rehearsal" : "Live Personal" : "Personal";
  const signOut = demoLogin ? <form action="/owner-sign-in/logout" method="post" className={styles.demoSignOut}><button>Sign out</button></form> : null;
  return <>
    <aside className={styles.sidebar} aria-label="NetworkPilot navigation">
      <div className={styles.sidebarHeader}>
        <Link className={styles.brand} href="/today"><BrandMark className={styles.brandMark} /><strong>NetworkPilot</strong></Link>
        <span className={styles.personalBadge} title={mode === "Personal" ? undefined : `Build ${process.env.NEXT_PUBLIC_NETWORKPILOT_BUILD_REVISION ?? "local"}`}>{mode}</span>
      </div>
      <Link className={styles.newOutreach} href="/candidates"><Icon name="candidates" /><span>New outreach</span><kbd>⌘ N</kbd></Link>
      <p className={styles.navLabel}>Workspace</p>
      <nav className={styles.primaryNav} aria-label="Primary navigation">
        {primaryDestinations.map(({ id, label }) => <Link key={id} href={`/${id}`} aria-current={current === id ? "page" : undefined}><NetworkIcon name={id} /><span>{label}</span></Link>)}
      </nav>
      <p className={`${styles.navLabel} ${styles.libraryLabel}`}>Library</p>
      <nav className={styles.secondaryNav} aria-label="Supporting navigation">
        {secondaryDestinations.map(({ id, label }) => <Link key={id} href={id === "system" ? "/" : `/${id}`} aria-current={current === id ? "page" : undefined}><NetworkIcon name={id} /><span>{label}</span></Link>)}
      </nav>
      {signOut}
      <div className={styles.profile} title={status}><span className={styles.profileMark} aria-hidden="true">D</span><span><strong>Dylan</strong><small>{status}</small></span><Icon className={styles.profileChevron} name="chevron" /></div>
    </aside>
    <header className={styles.mobileHeader}>
      <Link className={styles.brand} href="/today"><BrandMark className={styles.brandMark} size={26} /><strong>NetworkPilot</strong></Link>
      {signOut}
      <Link href="/" className={styles.mobileSettings} aria-label="Settings"><Icon name="system" /></Link>
    </header>
    <nav className={styles.mobileNav} aria-label="Primary navigation">
      {primaryDestinations.map(({ id, label }) => <Link key={id} href={`/${id}`} aria-current={current === id ? "page" : undefined}><NetworkIcon name={id} /><span>{label}</span></Link>)}
    </nav>
    <CommandMenu />
  </>;
}

export function NetworkCommandShell({ current, status, children, bucketNavigation, personalTestbench }: { current: NetworkDestination; status: string; children: ReactNode; bucketNavigation?: BucketNavigationData; personalTestbench?: boolean }) {
  return <main className={styles.shell} data-appearance={personalTestbench ? "angular" : undefined} data-five-bucket={bucketNavigation ? "true" : undefined}>
    <a className={styles.skipLink} href="#workspace-content">Skip to workspace</a>
    <NetworkNavigation current={current} status={status} />
    <section id="workspace-content" tabIndex={-1} className={styles.workspace}>{bucketNavigation ? <div className={styles.recipientViews}><RecipientBucketNavigation data={bucketNavigation} /></div> : null}{children}</section>
  </main>;
}

export { styles as networkCommandStyles };
