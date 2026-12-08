# NetworkPilot Personal recording demo

The **Demo** badge identifies the fictional workspace. The posting, people, work-email checks, and assisted writing use local examples. Leave the message saved in Drafts at the end of the recording.

## Open a fresh take

Use a Personal review checkout with dependencies installed and without shared `.env` files. From its root, build once and start a new workspace with a free port:

```sh
NETWORKPILOT_PRIVATE_BUILD=demo-ready npm run build
npm run personal:workspace -- initialize recording-take-01 3603
NETWORKPILOT_PRIVATE_BUILD=demo-ready npm run personal:workspace -- start recording-take-01 3603 --rehearsal --demo-login
```

Open the printed address in a browser on the same Mac. Choose a new demo username and password on the page. Use fictional details and keep passwords out of the recording.

For another take, stop the foreground demo with Control-C and repeat the last two commands with a new name such as `recording-take-02`. The launcher prints the new address. To keep the previous demo running, use a new free port too. A fresh take starts with no profile, searches or drafts. The prior take and the regular Personal workspace retain their data.

## Shot list

1. **Set up your profile.** Choose **Fill it out manually**, **Find a job**, **Early career / New grad**, and **Business Operations Analyst**. Enter the fictional name Casey Fixture. Fill or skip the remaining profile fields as appropriate, review them, then **Save profile**. For a résumé-led take, choose **Get context with AI**, upload a fictional PDF or paste the text below, and approve the relevant fact before saving. The résumé used for onboarding stays separate from draft attachments.
2. **Find people.** From Today, open **Find people** and expand **Start from a job posting**. Choose **Load demo posting**, check Business Operations Analyst and Fictional Cedar College, then **Use posting filters**. Select only **Peers & practitioners**, set **People to find** to **3**, and choose **Find people**. For the manual search shot, enter the same role and company directly instead.
3. **Review the result.** The summary shows **Found 1 of 3 ready for drafts**. One relevant current contact lacks a verified work address and a second contact’s employer changes when checked. Their addresses are excluded. The visible row shows a fictional verified work address, matched title and company, and **Create draft**.
4. **Review and save.** Open **Create draft**, review the recipient, subject and message, and make an edit. **More wording options → Preview wording** previews a different ask before you choose whether to use it. **Save draft**, leave the editor, and reopen the saved message from Drafts. End with the saved draft. Sent is empty in a fresh take.

Fictional career text for onboarding:

```text
Business Operations Analyst
Built a reporting dashboard with SQL.
Target roles: Business Operations Analyst
Goal: Find a job
```

Live Apollo coverage, live model access, Gmail delivery, and Career Outreach Bot exchange are separate milestones. The recording shows the Personal demo.
