import Link from "next/link";
import { notFound } from "next/navigation";
import { defaultPersonalDraftChoice, renderPersonalDraftCopy } from "@/application/personal-profile/draft-copy";
import { factFromCareerLine } from "@/application/personal-profile/approved-facts";
import { emptyProfile } from "@/application/personal-profile/profile";
import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import { requireOwner } from "@/infrastructure/personal/owner-request";
import { NetworkCommandShell } from "../../network-command-shell";
import styles from "../../personal-info/personal-info.module.css";

export const metadata = { title: "Outreach examples" };

const profile = { ...emptyProfile, name: "Casey Example", findJob: true, stage: "early-career" as const,
  approvedFacts: [factFromCareerLine("Built SQL dashboards for a public library.")!] };

const examples = [
  {
    title: "Unfamiliar recruiter",
    use: "An employer and recruiting title are verified. No posting or application is known.",
    copy: renderPersonalDraftCopy({
      recipient: { firstName: "Alex", title: "Product Recruiter", company: "Cedar Systems", bucket: "recruiters" },
      profile, choice: { ...defaultPersonalDraftChoice("recruiters"), targetRole: "Product Analyst" },
    }),
  },
  {
    title: "Peer advice",
    use: "The recipient’s title is verified. The first ask can be answered in writing.",
    copy: renderPersonalDraftCopy({
      recipient: { firstName: "Ana", title: "Product Analyst", company: "Cedar Systems", bucket: "peers" },
      profile, choice: { ...defaultPersonalDraftChoice("peers"), targetRole: "Product Analyst" },
    }),
  },
  {
    title: "Hiring manager perspective",
    use: "An Analytics Manager title is verified. Their hiring responsibilities are unknown.",
    copy: renderPersonalDraftCopy({
      recipient: { firstName: "Jamie", title: "Analytics Manager", company: "Cedar Systems", bucket: "managers" },
      profile, choice: { ...defaultPersonalDraftChoice("managers", profile), targetRole: "Product Analyst" },
    }),
  },
  {
    title: "Executive perspective",
    use: "A Director of Analytics title is verified. The sample asks about a career decision without assuming team scope.",
    copy: renderPersonalDraftCopy({
      recipient: { firstName: "Sam", title: "Director of Analytics", company: "Cedar Systems", bucket: "executives" },
      profile, choice: defaultPersonalDraftChoice("executives"),
    }),
  },
  {
    title: "Referral process",
    use: "Use for an unfamiliar employee when a referral process is the question.",
    copy: renderPersonalDraftCopy({
      recipient: { firstName: "Ana", title: "Product Analyst", company: "Cedar Systems", bucket: "peers" },
      profile, choice: { intent: "referral", ask: "referral-process", targetRole: "Product Analyst" },
    }),
  },
  {
    title: "Applied role follow-up",
    use: "Send one manual reply in the original thread if the application and prior outreach are confirmed. This fixture has a November 24 application for posting PA-401.",
    copy: { subject: "Re: Product Analyst application PA-401", body: "Hi Alex,\n\nI applied for the Product Analyst role (PA-401) on November 24 and wanted to follow up on my earlier note. Could you share when applicants should expect to hear about next steps?\n\nThanks,\nCasey" },
  },
  {
    title: "Referral from a collaborator",
    use: "The recipient worked with the sender and knows the project mentioned. The particular role and posting are confirmed.",
    copy: { subject: "Product Analyst referral at Cedar Systems", body: "Hi Jordan,\n\nCedar Systems posted a Product Analyst role (PA-401). Since we built the library reporting dashboard together, would you feel comfortable referring me based on that work?\n\nThanks,\nCasey" },
  },
  {
    title: "Thank-you after a conversation",
    use: "The conversation happened and the recipient shared the specific advice below.",
    copy: { subject: "Thanks for the dashboard advice", body: "Hi Ana,\n\nThanks for talking with me today. Your advice to write down the decision a dashboard should support before choosing metrics gave me a place to start. I’m going to try it on my next report.\n\nCasey" },
  },
];

export default async function OutreachExamples() {
  if (!demoLoginConfigured()) notFound();
  await requireOwner();
  return <NetworkCommandShell current="drafts" status="Fictional rehearsal" personalTestbench>
    <div className={styles.page}>
      <header className={styles.heading}>
        <div><h1>Outreach examples</h1><p>Try editing these fictional messages. Changes stay on this page.</p></div>
      </header>
      {examples.map(({ title, use, copy }) => <section className={styles.section} key={title} aria-label={title}>
        <h2>{title}</h2>
        <p>{use}</p>
        <label className={styles.field}>Subject<input defaultValue={copy.subject} /></label>
        <label className={styles.field}>Message<textarea defaultValue={copy.body} rows={7} /></label>
      </section>)}
      <section className={styles.section} aria-label="Source notes">
        <h2>Source notes</h2>
        <p>Keep the reason specific, ask a question the recipient can answer, and reserve requests to vouch for you for people who know your work.</p>
        <ul>
          <li><a className={styles.inlineLink} href="https://ocs.yale.edu/resources/sample-emails-requesting-an-informational-interview/">Yale’s informational interview guide</a></li>
          <li><a className={styles.inlineLink} href="https://alumniandfriends.tufts.edu/advance-your-career/career-networking-mentoring">Tufts’ networking guidance</a></li>
          <li><a className={styles.inlineLink} href="https://career.berkeley.edu/prepare-for-success/networking/asking-for-a-job-referral/">Berkeley’s referral guide</a></li>
          <li><a className={styles.inlineLink} href="https://handbook.gitlab.com/handbook/hiring/referral-process/#cold-linkedin-outreach">GitLab’s referral procedure</a></li>
          <li><a className={styles.inlineLink} href="https://news.microsoft.com/life/career_connections/">Microsoft’s career resources</a></li>
        </ul>
        <Link className={styles.workspaceLink} href="/drafts">Back to Drafts</Link>
      </section>
    </div>
  </NetworkCommandShell>;
}
