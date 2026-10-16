# NetworkPilot architecture

## Outreach tracks

NetworkPilot has two explicit, provider-independent strategies: `professional` and `recruiter`. Historical Gmail draft, manual-outreach, and audit rows migrate with `professional` as their immutable default, so no existing record is reinterpreted. New candidate imports derive exclusive track ownership from versioned domain classification. A clear recruiter title at a reviewed employer belongs only to Recruiter Track; agency, ambiguous-employer, coordinator, generic-HR, and executive cases fail closed.

Recruiter Track uses `recruiter-classification-v1`, `recruiter-relevance-v1`, `recruiter-catalog-v1`, and `recruiter-subject-v1`. Recruiter relationship eligibility is based on the current recruiting role and reviewed employer evidence; total career history is not treated as recruiter tenure and does not inherit the professional track's five-year minimum. Both tracks share suppression, prior-person, one-company-per-day, and normal seven-day company cooldown state. Recruiter copy is generated locally and remains review-only; this milestone creates no Gmail drafts.

Future application-aware ranking may prioritize a recruiter at a company where Dylan has an authoritative application record and may mention that application only from that record. Milestone 12 deliberately does not implement application tracking or infer requisition ownership.

## Boundaries

NetworkPilot follows three inward-facing layers:

- **Domain (`src/domain`)** owns provider-neutral candidates, normalization/classification, targeting, diversification, events, timezone, cooldown, and planning policy. It imports neither Next.js nor SQLite.
- **Application (`src/application`)** coordinates the daily simulation and dashboard read model through a `SimulationRepository` interface. It owns idempotency checks and the transaction use case, without SQL.
- **Infrastructure (`src/infrastructure`)** implements that interface with local SQLite, maps database rows to domain values, runs migrations, and supplies the Next.js server runtime instance.

Replacing SQLite with PostgreSQL requires a new repository implementation, not a rewrite of campaign policy.

## v1.2 product workflow

The primary product concepts are Today, Drafts, Sent, and Candidates. Today is a compact next-action summary. Drafts contains only unsent immutable messages and projects one primary action from internal lifecycle state. Sent is the authoritative outreach CRM. Candidates is the reserve and sourcing surface. System details remain secondary.

Candidate refresh is separate from daily planning. It measures usable reserve against a configurable target (40 by default), bounds provider work to the smaller of the deficit and configured cap, and persists one logical event with search calls, enrichment credits, additions, and qualified additions.

Curated companies are preferred employers, not a hard allowlist. Authorized-provider results can create a separate discovered-company record only after deterministic identity and safety checks. Preferred status provides a modest score boost; it never overrides role relevance, geography, email verification, suppression, or recipient qualification.

## Persistence model

Versioned SQL migrations create companies, fictional prospects, simulation runs, reason-coded decision snapshots, outreach events, suppression entries, and key/value campaign settings. Precise instants are stored as UTC ISO timestamps. Runs also store their campaign-local date and the IANA timezone used to derive it. See [schema.md](schema.md).

Legacy qualification rows remain readable for migration compatibility. New campaign-plan decisions store complete immutable targeting JSON rather than joins that change retroactively when a prospect or strategy is edited.

### Resume Library and attachment snapshots

The private Resume Library separates metadata from file bytes. SQLite stores an opaque resume ID, operator label, sanitized original filename, role-lane hint, size, SHA-256 identity, upload time, active state, and a content-addressed storage key. Exact PDF bytes live under the gitignored local application storage root (`data/resumes/` by default) with restrictive file permissions. Upload validation enforces a `.pdf` extension, PDF signature, 10 MB limit, safe leaf filename, and storage-root containment.

Draft review defaults to no attachment. Recruiter lanes may display an advisory matching resume, but only an explicit selection is approved. The approved Gmail operation snapshots the selected resume ID, display label, sanitized filename, size, SHA-256, and storage key. Renaming or deactivating the library row cannot rewrite that snapshot. Gmail draft creation verifies the stored bytes against the frozen size and hash before producing one `application/pdf` MIME attachment. No-attachment messages retain the existing plain-text MIME path. Sent/CRM projections show only the frozen display label, never the storage path.

## Provider-ready ingestion and review

`CandidateSourceRecord` is the neutral boundary for a future authorized adapter. It has no fictional-employer requirement and keeps source-reported organization, reviewed strategy-company match, and optional fictional simulation alias as different facts. Current adapters are deterministic local fixtures only: one flat and one nested. `SimulationCandidateSourceRecord` is explicitly named as the legacy seeded planning envelope.

The application owns import validation and normalization through `IngestionRepository`; SQLite owns transactions and storage only. A batch snapshots adapter/version, dataset class, counts, fingerprint, safe source identity, normalization/classification versions, validation outcomes, failures, and timestamps. Identical fingerprints return the stored batch. Invalid identifiers, live dataset classes, and conflicting native identities fail before persistence; the transaction prevents partial candidate batches.

Target-role classification remains exact and token-aware in `role-classification-v2`; it describes jobs Dylan could pursue, not the recipient's occupation. New imports separately use `recipient-function-v2`, which recognizes controlled multi-word title phrases, records primary and secondary functions, and preserves evidence, confidence, review state, and context explanations. `function-role-relevance-v2` creates career-path affinities without claiming role identity: primary-function affinities sort first, secondary affinities are capped, and occupationally specific strong affinity requires matching phrase evidence. `recipient-relevance-v2` uses full primary relevance, at most a five-point secondary bonus, and the existing bounded precise-role bonus. Historical v1 snapshots remain interpretable. Recipient persona/seniority remains independent. `experience-v1` intersects supplied evidence conservatively, persists minimum and maximum supported years, marks exact/bounded/inferred/unknown values, and routes approximate, absent, or conflicting evidence to review. The five-year gate reads only the minimum.

Imported records move through imported, normalized, review-required, eligible, rejected, suppressed, and planned lifecycle vocabulary. Candidate Review writes immutable before/after audit snapshots with action, reason, and time. A reviewed correction may resolve role ambiguity only from the approved taxonomy; it cannot override consent, verification, experience, seniority, or authoritative company gates. Automatically eligible fixtures are materialized into the existing fictional planning source, then pass through normal normalization, scoring, uniqueness, cooldown, repeat-contact, and diversification policy. Plans and drafts remain immutable snapshots.

### Apollo boundary

The first concrete provider boundary lives entirely under `src/infrastructure/providers/apollo`. It translates versioned Apollo-shaped evidence into `CandidateSourceRecord`; it cannot set NetworkPilot roles, personas, eligibility, company desirability, scores, suppression, plans, drafts, or delivery state. Its fixed-host HTTP transport is server-only, bounded, redirect-denying, and inert unless the explicit feature flag and credential are both present.

Search and enrichment are separate operations. Search uses coarse approved filters, defaults to manager/director/senior, forces similar-title expansion off, and never promotes a search result to verified email. Enrichment reserves persisted conservative exposure before transport and prohibits personal-email, phone, and waterfall retrieval. Provider employment periods flow to domain-owned `experience-v1`, which merges overlaps and fails incomplete or contradictory evidence closed. SQLite stores estimated exposure, attempts, optional observed consumption, and provider failure categories; retries share the original authorization. See [apollo-adapter.md](apollo-adapter.md) for the assumed, not-yet-live-validated contract.

## Idempotency and transaction boundary

`simulation_runs.campaign_date` has a unique constraint. The use case checks for an existing completed date both before and inside an SQLite `IMMEDIATE` transaction. The run header, plan lifecycle, decisions, snapshots, and diversification relaxations are committed together. Any thrown failure rolls the transaction back; a database uniqueness violation prevents concurrent duplicate dates.

Before any new run or random target is created, an application-layer readiness guard requires `datasetType` to equal exactly `fictional` and the prospect count to be non-zero. The repository exposes dataset status without leaking SQLite into the use case. Previously stored same-day runs remain readable even if readiness is later lost.

The randomly chosen daily target is stored on first creation and never rerolled for repeated requests. Weekend requests use the same idempotent path and persist an auditable `weekend-no-send` run with a zero target.

## Campaign time

An injected UTC instant is formatted with `Intl.DateTimeFormat` using the configured IANA campaign timezone (default `America/New_York`). The resulting local date and weekday drive scheduling. The application never changes the machine timezone. Invalid timezone identifiers fail validation. This approach handles UTC date differences and daylight-saving transitions through the platform timezone database.

## Event semantics

The domain vocabulary distinguishes `qualified`, `rejected`, `selected`, `drafted`, legacy `simulated-sent`, reserved `actually-sent`, human-reported `operator-confirmed-manual-send`, human-reported `operator-reported-hard-bounce`, `replied`, `suppressed`, and `cancelled`. Active persisted plan selections act as non-contacting reservations for repeat-person and cooldown policy; cancelled and failed plans are excluded. An operator-confirmed manual send is contact-impacting at its operator-supplied effective time. A hard bounce records that the operator attempted the send but reported immediate invalid-recipient failure; it permanently suppresses that candidate/address and blocks the company only for the campaign-local day rather than claiming a successful seven-day company contact. Neither state is inferred from Gmail draft creation or described as provider-confirmed delivery.

Stable decision codes are: `suppressed`, `opted-out`, `email-unverified`, `insufficient-experience`, `previously-contacted`, `company-in-cooldown`, `duplicate-company-in-run`, `eligible-below-cutoff`, and `selected`.

## Simulation-to-live isolation

The local simulation creates plans and deterministic drafts. The separately gated Gmail adapter can create drafts only and contains no delivery endpoint. A provider-neutral local application use case may record that an operator says they already sent a confirmed Gmail draft outside NetworkPilot; it has no provider dependency and cannot inspect a mailbox. `actually-sent` remains reserved vocabulary and is unused. There is no browser automation, inbox processor, or delivery control.

A future live system would require separate authorization, source, research/drafting, scheduler, delivery, and reply adapters plus explicit mode gating and threat review. Those components are architectural placeholders only and are not connected in this milestone.

The v1.1 Gmail boundary is deliberately narrower than a general delivery adapter. Only a human-confirmed application action may send the exact already-created Gmail draft through `users.drafts.send`. The persisted send state prevents duplicate calls, uncertain responses require reconciliation, and success records contact state automatically. SMTP, `messages.send`, scheduling, bulk/background sending, and mailbox reading remain absent. External Gmail sends continue through the explicit manual-confirmation fallback.

Demo mode is a separate synthetic client workflow with deterministic `.invalid` fixtures and mock provider behavior. The Today route returns it before any production datastore is loaded, and both live provider adapters reject construction while demo mode is active. It never redacts a real datastore after loading it.

## Targeting and draft studio

Current desired roles are early-career opportunities Dylan could pursue; recipient personas are experienced people who may provide useful perspective. The two are distinct domain types, so targeting a director never implies applying for a director role. Long-term leadership, ownership, and delivery responsibility are recorded as direction rather than current-role eligibility.

The editable public-company strategy registry is isolated from the fictional `companies` and `prospects` tables. Tier 1 and Tier 2 companies receive preference, Tier 3 requires exceptional role upside, and excluded, unreviewed, disabled, or unknown companies fail a hard gate. Company recognition is only one score component; sector-specific technical and mission interest remain first-class.

Historical `targeting-v1` plans retain their original eight named weighted components, explanations, totals, and hard-gate results. New planning uses `targeting-v2`, which consumes the provider-neutral `recipient-relevance-v2` snapshot. Primary function contributes full career-path relevance, secondary supported functions contribute only a bounded bonus, and a precise target-role analogue retains its bounded bonus. Secondary evidence cannot independently sort ahead of primary-function affinities. Lack of an exact analogue no longer zeroes a functionally relevant recipient. Industry and geography are preferences rather than absolute filters. Weights must be finite, non-negative, and total 100; ranking ties resolve by stable candidate ID.

The sender fact registry contains only approved atomic statements about Dylan’s education, May 2026 graduation, internship, skills, integration work, interests, geography, and long-term direction. Dylan is a recent graduate, not currently completing his degree. Templates reference registered sentence fragments; each fragment declares its required fact IDs, and catalog construction derives the template’s unique ordered fact list. Rendering fails closed if metadata differs or a fact is unknown, disabled, or unapproved. Personalization sentences can use only verified fictional evidence and preserve evidence IDs; unverified or absent evidence falls back without inference.

Current Professional and Recruiter rendering also passes through the versioned `dylan-voice-v1` policy. The current catalogs use new version identities, reject em dashes and banned generic networking phrases at render time, and do not reinterpret historical approved or sent snapshots.

Each of eight template lanes has direct/practical, career-curiosity, and technical/operational-common-ground variants with different structure, facts, reasoning, requests, rhythm, and subjects. Rotation applies a specified FNV-1a 32-bit hash to `catalogVersion|runId|prospectId|lane`, then takes the unsigned result modulo the sorted eligible variants. The catalog and template versions are persisted, so rotation is deterministic and version behavior is explicit.

Draft rows snapshot rendered content, template/catalog versions, fact IDs, evidence IDs, targeting score/version/components/explanations, and the complete fictional recipient/company targeting context. Their idempotency key combines prospect, run context, template, and template version. Historical display reads that JSON snapshot rather than mutable prospect, company, or profile rows. Generated, needs-review, approved-for-simulation, rejected, and superseded states contain no delivery state. Draft approval has no relationship to the separate future delivery boundary.

Fictional targeting profiles persist a fabricated title, function/role family, persona, desired-role reference, industry, geography, experience context, role and functional alignment, shared signal, data quality, and role-specific upside. Separate fictional-company profiles hold scenario tier and three desirability inputs. Explicit simulation aliases connect those imaginary scenarios to reviewed registry strategy without claiming that fictional people work for public companies.

## Candidate normalization and targeting-first planning

`CandidateInput` is the legacy simulation planning input. Future authorized adapters must instead implement the neutral `CandidateSourceRecord`; provider-specific field names end at the adapter boundary. Arbitrary raw payload and secret retention are deliberately absent.

The application produces a `NormalizedCandidateRecord` containing validated source identity and fingerprint, normalized title, interpreted experience, derived role/persona/industry/geography, authoritative company match, derived quality and explicit fictional signals, explanation/review/rejection codes, and `classification-v1`. Prefilled fixture classifications are assertions only: disagreement with derived evidence fails closed.

Pure token-aware rules reject chief titles, CEO/CFO/CTO/CIO/COO, president, founder/co-founder, owner, and executive chair without matching partial words such as “chiefly” or “ownership.” Entry-level peers fail closed. VP contacts require the selective persona policy. Domain matches take precedence; supplied unrecognized or conflicting domains fail closed, exact names require no conflicting domain, and simulation aliases require an explicit reviewed marker. Disabled, excluded, unreviewed, unknown, and industry-conflicting matches fail closed. No fuzzy matching exists.

The matched public registry row—not the fictional scenario profile—is authoritative for company ID, tier, enabled state, industry, recognition, career upside, technical interest, review state, and provenance. `fictionalEmployer`, `strategyCompanyMatch`, `matchMethod`, and `fictionalScenario=true` remain separate in the plan snapshot, so an alias cannot become an employment claim.

Hard gates run before scoring: suppression, opt-out, verification, minimum experience, prior reservation/contact, cooldown, prohibited seniority, company review/tier, and unrelated or unknown recipient function. An absent exact target-role analogue is retained as classification evidence but is no longer itself a rejection reason when `recipient-function-v2` confidently supports an approved function. New plans rank with stored `targeting-v2` semantics and deterministic candidate ID; historical plans continue to read their stored v1 function/relevance and `targeting-v1` meanings without reclassification. The legacy generic relevance field is deprecated source data and is not a planning input.

Industry and role-family caps are deterministic soft preferences. A first pass honors both; a second pass relaxes only for otherwise-qualified candidates when needed to reach the target. Each relaxation is stored with its reason. Score and eligibility always outrank representation, while one company per day and cooldown remain hard.

Plans move through `created`, `evaluated`, `planned`, `drafted`, `simulation-approved`, `cancelled`, or `failed`. Same-day planning is idempotent and transactional. Cancelling creates no contact-impacting history and removes its selections from active reservations. Strategy changes never rewrite historical plan JSON; they require a new date or future explicit plan-version workflow. Draft Studio accepts selected persisted plan snapshots, copies their score and components exactly, and never rescales mutable source rows.

## Daily operating loop

The `/today` command center reads a privacy-safe projection of the configured operational datastore. It presents outreach health, reserve stages, provider safety state, and a deterministic recommendation of no more than five qualified recipients from distinct companies. Human outcome actions call the existing application use cases; React components do not classify candidates or own Apollo or Gmail transport behavior.

Recommended contacts now expose a complete deterministic message preview. `local-generated` content becomes an immutable `approved-for-gmail-draft` snapshot only after a separate operator action; a second explicit confirmation may send only that exact provider draft. Immediately before either externalization step, the application reloads mutable suppression, opt-out, prior-contact, cooldown, connection, account, scope, and existing-operation state. Existing Gmail operations remain idempotent; there is no generic message-send path.

Operational SQLite paths are runtime state, not build inputs. Dynamic path and existence checks carry Turbopack tracing-ignore annotations, and server render projections open the configured database read-only in effect (no migration or state mutation during rendering). This prevents `.sqlite` files from entering Next.js build output while retaining explicit runtime database selection.

The v1 daily refresh is an application-owned, human-triggered use case. It plans a configurable target of 15 with a preferred 10 Professional / 5 Recruiter mix, using qualified reserve first. One company may appear only once across both tracks. A campaign-day result is persisted and reused by normal same-day refreshes. An explicit Refresh Again operation creates a new generation and warns about possible provider use. Weekend invocations prepare the next New York weekday. Selective Apollo replenishment is permitted only after the operator confirms the displayed maximum 20-credit exposure; provider budgeting remains independently enforced below the UI.

Draft generations accumulate within the campaign day. Operators may add 1–20 reserve-only drafts at any time, with a 60/40 Professional-to-Recruiter target and a discovered-company preference when quality supply permits. Skip is an audited campaign-day disposition that records neither contact nor cooldown; permanent “don’t show again” is a candidate-only suppression. Replacement and Add Drafts never invoke a provider and continue to enforce person, company, cooldown, and active-draft deduplication.

The bounded reserve workflow is source → normalize → classify → reserve → pre-enrichment rank → selectively enrich → qualify → plan → draft → operator review. The v1 manual daily refresh has a separate hard ceiling of 20 logical enrichments and 15 recommendations. Automatic scheduling, automatic Gmail drafting, and automatic email delivery remain absent. A separate Gmail read-only lifecycle reconciler uses persisted history cursors, exact sent identities, participant/reply headers, and conservative DSN evidence; uncertain activity never becomes a reply or bounce automatically.
