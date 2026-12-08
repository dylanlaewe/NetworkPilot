# NetworkPilot

NetworkPilot is a private, local, single-user dashboard for operating Dylan's human-reviewed professional-networking workflow. Authorized provider access is isolated and explicitly gated. NetworkPilot can create a Gmail draft after approval and send that exact draft only after a separate, explicit confirmation.

## Requirements and setup

Node.js 22 or newer is required. The persistence driver is `better-sqlite3`, which supports Node 22 and is automatically treated as an external server package by Next.js.

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Open [http://localhost:3000/today](http://localhost:3000/today). The default campaign timezone is `America/New_York`.

Use the secondary **Resumes** workspace at [http://localhost:3000/resumes](http://localhost:3000/resumes) to upload private PDF resume versions. Files are retained byte-for-byte under gitignored `data/resumes/` by default, capped at 10 MB, and selected explicitly during draft review. Set `NETWORKPILOT_RESUME_STORAGE_PATH` only when a different private local storage root is required.

### Local production workflow

Keep provider configuration in the gitignored `.env.local` file and OAuth tokens in macOS Keychain; never place secrets in source files. After pulling an update:

```bash
npm install
npm run db:migrate
npm run build
npm run app:start
```

Open [http://localhost:3000/today](http://localhost:3000/today). Stop the local server with `Ctrl+C`. On ordinary days, Dylan only needs to start the app and use Today; daily pipeline refresh, draft approval, Gmail draft creation, manual-send confirmation, and outcome reporting are available in the UI.

The simulation-only [Candidate Review](http://localhost:3000/candidate-review) and [Draft Studio](http://localhost:3000/draft-studio) workspaces are local. Run `npm run db:migrate` and `npm run db:seed` after upgrading so import, review, strategy-registry, fictional-evidence, and draft schema are present.

## Personal test bench

From a credential-free Personal worktree with dependencies installed, run
`npm run personal:testbench` and open <http://127.0.0.1:3331/candidates?bucket=peers>.
An optional port argument follows `--`. Setup initializes a fictional SQLite
database under that worktree's `data/personal-testbench/` on first launch.
Subsequent launches reuse the fixture and its local Sent history.

Use `npm run personal:testbench -- 3333 rehearsal start` after `npm run build`
to run a built preview on port 3333 with a separate named fixture. Paste the
printed `http://127.0.0.1:…` address into Safari or Firefox on the same Mac.
Use **Find people** in Peers or Recruiters and choose a saved target. The
optional exact company domain and Industry filter narrow results. Each
search allows one fixture search and up to three fixture enrichments.
Open a candidate and select **Create draft**. **Save draft** keeps edits in this browser.
**Simulate send** uses the normal final confirmation and records fictional
history in **Sent**. The preview disables Apollo and Gmail credentials and
binds to IPv4 loopback.

For a separate live Apollo workspace, build first and run
`npm run personal:testbench -- 3336 live start` from the Personal testbench.
The launcher passes the existing Personal Apollo key to the loopback server
and stores live state in `data/personal-live/`. It reads suppression and
contact history from the owner’s operational database in read-only mode.
Keep the fixture and live URLs on separate ports.

Open <http://127.0.0.1:3336/candidates?bucket=all&findMore=true> for the live
workspace. **Target roles**, **Industries**, and **Companies** accept multiple
values, including custom entries. Apollo accepts exact industry names. All
can search any combination of the five groups; each individual tab searches
only its own group. Each group has separate zero-credit pages and retained
results. A result can open an editable draft before it has a verified address.
**Save draft** persists edits to the isolated Personal database.

**Settings → Apollo usage** shows the operation ledger and can refresh the
balance. Looking up contact details requires included-only billing, a fresh
positive balance, and explicit confirmation. A full name can be available
even when an address cannot be verified.

**Settings → Sending mailbox** can check the existing Personal account or
start same-account Gmail OAuth with the configured loopback callback. A new
authorization is saved in the preview's own Keychain entry. Gmail creation
and sending each require a verified work address and explicit confirmation.
The preview leaves background mailbox synchronization disabled.

For the same five-group UI with fictional Apollo responses, use
`npm run personal:testbench -- 3338 apollo-rehearsal start` after building.
The rehearsal has no provider credentials and cannot access Gmail.

## Local database

The default SQLite file is `data/networkpilot.sqlite`. Set `NETWORKPILOT_DATABASE_PATH` to another local file when needed. Database files, SQLite journals, environment files, and build output are ignored by Git.

The Gmail integration is disabled by default. When enabled, it requests `gmail.compose` for immutable draft creation and an explicit human-triggered `users.drafts.send` of that same NetworkPilot-created draft, plus `gmail.readonly` for lifecycle reconciliation. Read-only synchronization links exact provider message/thread identities, detects legitimate participant replies, and recognizes only standard permanent DSNs as hard bounces. It contains no generic message send, SMTP, scheduling, automatic resend, or automatic reply. See [`docs/gmail-draft-only.md`](docs/gmail-draft-only.md) for OAuth, Keychain, MIME, polling, idempotency, privacy, and uncertain-evidence boundaries. Run `npm run check:no-email-send` with the normal validation suite.

The command center supports distinct Professional and Recruiter outreach tracks. Recruiter classification, qualification, bounded planning, and 60–110 word draft previews are local and deterministic.

`Refresh Today’s Pipeline` persists a deterministic campaign-day plan with a target of 10 Professional and 5 Recruiter contacts. It consumes safe Candidate Reserve supply first, applies prior-contact, suppression, opt-out, cooldown, verification, qualification, and one-company-across-tracks gates, and reports any shortfall rather than weakening them. If reserve is insufficient, an explicitly confirmed refresh may selectively enrich already persisted search candidates through Apollo, subject to a hard 20-enrichment daily-refresh cap and credit telemetry. A normal second request reuses the existing plan; `Refresh Again` is deliberately labeled as a potentially paid advanced rerun. Weekend refreshes prepare the next eligible weekday without recommending weekend sending.

- `npm run db:migrate` — apply pending versioned SQL migrations
- `npm run db:seed` — idempotently insert 180 original fabricated prospects, two eligible provider-shaped fixtures, review fixtures, and campaign settings
- `NODE_ENV=development npm run db:reset` — development-only reset of the exact configured database; then run `npm run db:migrate` and `npm run db:seed` explicitly

The reset command refuses to run unless `NODE_ENV` is `development` or `test`, prints its resolved target, and requires that target to remain inside this project’s real `data` directory without symlink escapes. An existing database containing data must carry the exact `datasetType=fictional` marker. Migration source files are never removed.

## v1.2 simplified workflow

The product is organized around **Today**, **Drafts**, **Sent**, and **Candidates**, with implementation details kept behind secondary System views. Professional and Recruiter tracks remain distinct in the domain while sharing one operator workflow. `dylan-outreach-method-v2` produces deterministic 75–100 word messages by default (120 maximum), starts with recipient relevance, uses exactly one CTA, and rejects em dashes and generic outreach phrases. Historical approved snapshots remain immutable.

**Drafts** contains only unsent work and exposes one primary action for the current state. A confirmed NetworkPilot send or manual-send fallback removes the record from Drafts and places it in the authoritative **Sent** history, where human-reported outcomes are updated. **Candidates** presents the reserve and a first-class **Refresh Candidates** action with a default target of 40 usable candidates, reserve-first behavior, a displayed provider cap, and persisted logical refresh accounting.

The curated company registry is a preferred-employer ranking input rather than a closed universe. Authorized-provider records from legitimate, verifiable employers can enter a separate discovered-company registry. Agencies, scam/shell indicators, unverifiable employers, unsuitable geography, irrelevant functions, suppression, and all person/email hard gates still fail closed. Role-first Apollo discovery queries are bounded and do not require a preferred-company domain.

When Gmail is enabled, lifecycle reconciliation is enabled unless `NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED=false`. Existing compose-only credentials continue to support draft/send but the Sent surface requests a same-account reconnect before reading lifecycle evidence. The local app synchronizes on launch/resume and while visible at a bounded five-minute interval; **Sync now** is available in Sent. A hosted always-on deployment would require a separately reviewed Gmail `watch` + Google Cloud Pub/Sub design.

## Simulation workflow

Two deterministic adapters demonstrate flat and nested provider-shaped inputs without connecting to a provider. Both emit the same neutral source contract with provider/native identity, source-reported organization, timestamps, field provenance, consent evidence, dataset classification, and conservative experience evidence. Import batches are atomic, fingerprint-idempotent, conflict-closed, and retain safe immutable snapshots. Exact `role-classification-v2` mappings never default to the first role in a family; experience gates use the supported lower bound.

The Candidate Review queue distinguishes exact target-job analogues from versioned recipient professional functions. New imports use `recipient-function-v2`, `function-role-relevance-v2`, and `recipient-relevance-v2`; historical v1 snapshots remain readable. New imports retain primary and secondary functions, phrase evidence, confidence/review state, target-role affinities, recipient persona, and progression reasons. Audited corrections remain limited to approved roles and cannot override suppression, opt-out, unverified email, insufficient/unknown experience, prohibited seniority, or an unreviewed company. No review action contacts anyone.

The dashboard action creates one atomic targeting-first campaign plan for the campaign-local calendar date. Before creating a new plan, the application layer requires the exact fictional-dataset marker and a non-empty prospect dataset; otherwise the action stays disabled and no randomness or database write occurs. SQLite emits provider-neutral fictional source records; the application validates fingerprints and provenance, deduplicates, normalizes titles and experience, derives and verifies classifications, matches the public strategy registry, derives data quality, applies hard gates, scores, diversifies, and snapshots every decision. Only then is the 15–20 weekday target consumed and persisted. Repeating the action returns the existing plan unchanged. Weekend attempts create a stored no-send result.

New plans rank by versioned `targeting-v2`, which consumes persisted `recipient-relevance-v2` function evidence while retaining independently supported precise-role evidence. Primary functions anchor target-role affinity; secondary functions contribute a bounded bonus and normally cannot displace the primary interpretation. Historical v1 function/relevance and `targeting-v1` snapshots remain readable; the deprecated generic `relevanceScore` is retained only for migration compatibility and never controls planning. The engine limits a plan to one person per company, applies a configurable seven-day company cooldown, and filters prior reservations/contact, suppressions, opt-outs, unverified addresses, insufficient experience, ambiguous classification, and unreviewed companies. Planning creates no outreach or delivery event.

## Scripts

- `npm run dev` — start local development
- `npm run build` / `npm run app:start` — build and serve the supported local production application
- `npm test` / `npm run test:watch` — run the isolated Vitest suite
- `npm run copy:review:offline` — print 40 fictional intent-aware messages without databases or providers; see [the review](docs/outreach-intent-v1-review.md) and [additive Drafts QA](docs/additive-drafts-intent-correction.md)
- `npm run typecheck` — strict TypeScript validation
- `npm run lint` — ESLint with zero warnings allowed
- `npm run check:no-remote-fonts` — fail if application source references Google-hosted fonts
- `npm run check:no-email-send` — permit only the reviewed explicit Gmail draft-send path and reject generic, bulk, scheduled, background, SMTP, or bypass delivery paths
- `npm run check:no-implicit-migrations` — reject runtime imports of migration authority and the retired implicit migration API
- `npm run check:security-audit` — require an empty production audit and permit only the exact temporary development-only advisory exception documented in `docs/security/accepted-dev-advisories.md`
- `npm run manual-send:list` — list confirmable pilot drafts with privacy-safe operation-derived IDs
- `npm run manual-send:confirm` — after sending independently in Gmail, record an explicit operator confirmation by listed ID
- `npm run manual-send:bounce` — atomically record a manual attempt and human-reported address-not-found hard bounce
- `npm run manual-outreach:outcome` — record an audited human-reported pilot outcome locally
- `npm run db:migrate`, `db:seed`, `db:reset` — local fictional persistence operations

## Safety boundary

There is no LinkedIn or CareerShift automation, scraping, browser automation, personal-email or phone discovery, AI API, SMTP, scheduling, background delivery, bulk delivery, or generic message-send path. Apollo access is server-only, explicit, bounded, and used solely for approved professional contact sourcing/enrichment. Gmail write access remains limited to immutable draft creation and an explicit confirmation that sends only the already-approved NetworkPilot-created draft. The separate read-only lifecycle path reads bounded Gmail message/history evidence, stores identifiers and minimal audit evidence rather than message bodies, and never sends or replies. Simulation fixtures remain plainly fictional and isolated from ignored operational databases. Demo mode uses a separate synthetic client workflow and fails closed before live Gmail or Apollo adapters can be constructed.

Interface typography uses repository-independent operating-system sans-serif and monospace stacks. Builds and runtime never fetch remote fonts. Run `npm run check:no-remote-fonts` with the normal validation suite to protect this boundary.

See [docs/architecture.md](docs/architecture.md) and [docs/schema.md](docs/schema.md).

## Apollo adapter foundation

The server-only Apollo read-only adapter is disabled by default. It provides fixed-host People Search and deliberate enrichment boundaries, strict response mapping, secret redaction, persisted credit caps, and bounded retry handling. Tests use injected fictional responses. See [docs/apollo-adapter.md](docs/apollo-adapter.md).

## Targeting and deterministic drafts

Desired early-career job roles are modeled separately from senior networking-recipient personas. Targeting combines configurable company, current-role, function, experience, industry, geography, shared-signal, and derived data-quality components in the explainable `targeting-v2` score for new plans. Public target-company metadata is authoritative for matched tier, enabled state, industry, and company score inputs while fictional employer identity stays separate. Deterministic soft caps improve industry and role-family representation, relax only when needed to fill the qualified target, and persist every relaxation.

Drafts are generated only from selected persisted plan snapshots—without rescoring mutable profiles—and without AI from 24 versioned variants across eight outreach lanes. Dylan graduated in May 2026 with a B.S. in Computer Science; templates vary truthful recent-graduate phrasing instead of describing graduation as future. Every biographical sentence is composed from registered fragments whose complete, ordered fact IDs are persisted. Optional personalization uses only verified fictional evidence and retains its evidence ID; missing or unverified evidence produces a clean fallback. Approval changes simulation review state only and cannot deliver email.

Gmail draft creation, explicit Gmail sending, lifecycle evidence, and manual outreach are separate durable states. A successful send through NetworkPilot records `networkpilot-gmail-send` provenance, the confirmed Gmail response identity, an awaiting-response outreach record, prior-person prevention, and company cooldown without requiring a second manual confirmation. Read-only reconciliation confirms the exact message in Gmail Sent (not delivery), projects qualified replies, and suppresses only after an exact permanent DSN. Ambiguous thread activity remains **Needs review**. The `operator-confirmed-manual-send` and human outcome fallbacks remain available; opt-outs feed the suppression system. See [docs/gmail-draft-only.md](docs/gmail-draft-only.md).

Variant rotation uses a documented FNV-1a 32-bit hash of the template catalog version, simulation run ID, fictional prospect ID, and outreach lane. It uses no wall clock or randomness, so identical context regenerates the same version while recipients distribute across variants.

### Private Personal workspace and profile

The Personal profile setup is available in an opt-in, loopback-only workspace. Use
a Personal worktree with dependencies installed and without shared `.env` files.
It has its own SQLite database and résumé directory under
`data/personal-workspaces/<name>/`. The existing Personal workspace, Gmail
connection, Apollo settings, and résumé attachments are separate.

```sh
npm run personal:workspace:build
npm run personal:workspace -- initialize my-profile 3342
npm run personal:workspace -- sign-in-file my-profile
npm run personal:workspace -- start my-profile 3342
```

Open the address printed by the last command, then choose the sign-in file
printed by the third command. The file works once, within 15 minutes. Use
`sign-in-file` again to recover access. Issuing a new file revokes the preceding
session. The localhost name isolates the workspace cookie from the normal
Personal hostname. The workspace listens on IPv4 loopback only. Do not proxy the
workspace outside this Mac.

Personal Info accepts pasted context and PDF, TXT, or Markdown files up to 4 MB.
On macOS, PDF text is read locally with PDFKit. Paste the relevant text for image
scans, files without usable text, or long résumés. The source copy is optional and
kept in the local workspace database. It can be downloaded or removed from
Personal Info. It is independent of attachment defaults and remains in any
workspace backups made before its removal.

Profile editing and goal selection work without a model. To opt in to the live
OpenAI integration, first add an approved API credential in macOS Keychain Access
as a password item named `NetworkPilot Personal Profile OpenAI`, with your macOS
short username as the account. Start with `--openai` after the port. Generation
requires approval on the displayed text for each request and may use API credit.
Only the reviewed text is sent to the OpenAI Responses API. A résumé file and the
saved profile are not sent, and the returned suggestions are only saved after
your review. The `--rehearsal` start option exercises the same screens with local
fictional suggestions and makes no model, Apollo, or Gmail requests.

In the private workspace, open **Candidates → All → Search with AI** to prepare
editable role and group filters. The disclosure lists the recognized role
titles, checked goals, and career stage sent on request. The proposal only fills
the search form. Company, industry, and quantity selections stay in place.
Profile notes, custom goal text, retained résumé files, and contact records
stay local during this step.

The rehearsal uses fictional people for the separate **Find people** action.
In an owner workspace, **Start from a job posting** loads public Greenhouse or
Lever postings, or accepts pasted details. **Use posting filters** fills the
editable role and company filters. The description stays on screen for
reference. In the rehearsal, **Load demo posting** loads a fictional posting
for Business Operations Analyst at Fictional Cedar College. See the
[recording runbook](docs/personal-demo-runbook.md) for the exact search and a fresh take.
After finding people, select verified rows and choose **Prepare selected drafts**
to review them together. **Skip for now** leaves the draft in the main Drafts
list. The selection can be reviewed without sending anything.
For owner-authorized live sourcing, add `--apollo` to the private workspace's
start command. This reuses the configured Personal Apollo credential and
reads existing Personal suppression/contact history. New search records stay
in the private workspace. Gmail remains disabled in that workspace.

For a verified contact’s draft, **Draft intent** offers recruiter outreach,
peer networking, and referral requests as appropriate for the recipient.
Change the ask or target role, then preview the subject and message.
**Use this wording** puts the preview in the editor. **Save draft** commits your
reviewed text and attachment choice. Existing drafts retain their wording
until you choose to replace it. The starter copy is generated locally.

An explicitly fictional review can use browser credentials. The operator starts
the rehearsal with `--rehearsal --demo-login`. Create a demo login in the browser
with a unique password. First-time setup opens the guided profile wizard. Returning demo
sessions open Drafts, and sign-out is in Settings → Demo account. This option
requires fictional providers and is unavailable in private workspaces with real
provider credentials or records.


### Reviewed facts and wording previews

In Personal Info, use fictional or explicitly reviewed career text to generate
suggestions. Confirm individual source lines under **Facts approved for drafts**
and save. New drafts can use one relevant confirmed fact. Existing drafts keep
their saved wording. The model may also propose roles, goals and writing voice
from explicit source lines, with a separate review before saving.

In Drafts, **Edit with AI** previews small wording changes. The model receives
the instruction and limited draft metadata. The message, recipient, profile
facts, and résumé remain local. Apply a preview to the editor and use **Save
draft** to keep it.

To rehearse without a credential in a new fictional workspace:

```sh
NETWORKPILOT_PRIVATE_BUILD=consolidated-review npm run build
npm run personal:workspace -- initialize my-ai-rehearsal 3359
NETWORKPILOT_PRIVATE_BUILD=consolidated-review npm run personal:workspace -- start my-ai-rehearsal 3359 --rehearsal --demo-login
```

Open the printed URL and create a demo login. For a quick run, paste
`Built SQL dashboards for a public library.` as career context, generate
suggestions, tick the approved fact, and set your goal to **Find a job** with
`Product Analyst` as a target role. Save the profile, then follow **Continue to
Find people**. Generate an AI Search proposal, choose **Use these filters**,
adjust the filters, and select
**Find people**. Open a result with a fictional verified work address, create a
draft, and try **Edit with AI → Preview AI edit → Apply wording to editor → Save draft**.
Use **Simulate send** to check the recipient, message, and attachment before
recording a fictional entry in **Sent**.
**Settings → Demo account → Outreach examples** opens eight editable fictional
examples with source notes. Application follow-up, a collaborator referral, and
a post-conversation thank-you stay in the examples until the underlying history
is confirmed for a real message.

### Private GPT-6 Luna smoke test on this Mac

1. Confirm that your approved OpenAI API project has GPT-6 Luna access and
   API allowance. In **Keychain Access**, select the login keychain and press
   **Command-N**. Name the item `NetworkPilot Personal Profile OpenAI`, set
   Account Name to your macOS short username, and paste the project key into the
   Password field. Keep the key in Keychain. [Apple’s Keychain shortcuts](https://support.apple.com/guide/keychain-access/kyca699a9058/mac)
2. From the Personal checkout serving the consolidated review build, run the
   following commands. This creates a separate workspace and starts it on
   loopback with Apollo and Gmail disabled. Use the one-time owner sign-in file
   at the printed URL. The browser username/password flow is for fictional reviews.

   ```sh
   npm run personal:workspace -- initialize personal-luna-smoke 3358
   npm run personal:workspace -- sign-in-file personal-luna-smoke 3358
   NETWORKPILOT_PRIVATE_BUILD=consolidated-review NETWORKPILOT_PROFILE_OPENAI_MODEL=gpt-6-luna npm run personal:workspace -- start personal-luna-smoke 3358 --openai
   ```

3. In **Settings → Personal Info**, verify `OpenAI · gpt-6-luna`. Paste fictional
   career text and generate suggestions with the displayed consent. Approve a
   fact and save it with a target role and goal. In **Candidates → All → Find
   people**, use **Search with AI** to generate and edit a proposal. Stop before
   sourcing. This verifies the model separately from Apollo and email.
4. For a separately authorized Apollo test, restart only this private workspace
   with `--openai --apollo` and the same build and model values. Set the approved
   role, one group, and a target of one. Review the displayed maximum work-email
   lookups before clicking **Find people**. Create and save one local unsent draft
   only if the run returns a verified work address. Reopen it to confirm the
   saved copy. Keep Gmail disabled.

An error about the Keychain item means the live model process did not start.
If it starts but reports a model credential or permissions error, check the API
project before retrying. Project access and credit eligibility require account
verification. [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna),
[API credit eligibility](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)
