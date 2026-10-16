# Gmail compose, explicit draft-send, and read-only lifecycle boundary

NetworkPilot uses Gmail's official API to place an RFC 2822/MIME message into the authenticated user's Drafts folder, explicitly send only that reviewed provider draft, and reconcile its lifecycle through a separate read-only path. The repository test suite uses fictional injected responses and authorizes no live OAuth or Gmail request.

## Product and API boundary

The provider-neutral application layer receives an explicitly approved, immutable NetworkPilot draft snapshot. That snapshot contains the professional recipient address, safe display name, subject, body, plan and draft identities, catalog version, evidence identifiers, and an idempotency identity. Gmail never selects or scores a person, calls Apollo, chooses a template, regenerates text, or modifies personalization.

The production Gmail transport allowlist contains only:

- `POST https://gmail.googleapis.com/gmail/v1/users/me/drafts` for approved draft creation.
- `POST https://gmail.googleapis.com/gmail/v1/users/me/drafts/send` only for a separately confirmed send of that exact NetworkPilot-created draft.
- `GET https://gmail.googleapis.com/gmail/v1/users/me/profile` to pin identity and anchor the current Gmail history cursor.
- `GET .../users/me/history` for incremental `messageAdded` IDs after the persisted cursor.
- `GET .../users/me/messages` for bounded full-sync recovery after a missing or expired cursor.
- `GET .../users/me/messages/{id}?format=full` for exact sent identity, participant headers, and standard DSN evidence.

Draft creation sends a deterministic CRLF-compliant, plain-text MIME message encoded with base64URL in `message.raw`. It supports safe Unicode headers and rejects header injection or invalid recipients. It omits From so Gmail applies the authenticated identity, and it provides no CC, BCC, attachments, HTML, or tracking.

NetworkPilot has no generic `messages.send`, generic Gmail executor, SMTP transport, scheduling, bulk/background sending, or automatic reply. The automated `npm run check:no-email-send` scan permits the single reviewed draft-send adapter path and rejects known bypass endpoints and libraries. Read endpoints live in a separate adapter with GET-only transport calls. This is an application-level control: Google's `gmail.compose` scope can technically manage drafts and send messages, so the OAuth scope alone is not a sufficient safety boundary.

## Local desktop OAuth

The design uses Google's Desktop application OAuth client with Authorization Code + PKCE, a random state value, a ten-minute state lifetime, and an exact `127.0.0.1` loopback callback. It does not use an out-of-band flow or embedded webview. A future explicit local operator command may open the authorization URL in the system browser and temporarily listen on the configured loopback port; no automatic authorization begins at application startup.

With lifecycle sync enabled, the exact requested set is `https://www.googleapis.com/auth/gmail.compose` plus `https://www.googleapis.com/auth/gmail.readonly`. Setting `NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED=false` retains compose-only operation. Stored compose-only credentials remain valid for drafts and explicit sends, but the Sent page asks for same-account reauthorization before lifecycle synchronization. Any scope outside those two is rejected. Refresh preserves the original scope when Google omits `scope`, handles expiration, and clears secret state on `invalid_grant`. Disconnect attempts token revocation and always deletes local token state.

Access and refresh tokens are stored behind a storage-neutral secret interface. The included macOS implementation uses the login Keychain via the operating-system `security` utility and has no plaintext fallback on unsupported platforms. SQLite stores only non-secret connection metadata: account identity when confirmed, exact granted scopes, lifecycle state, and timestamp. OAuth client configuration is injected server-side; `.env.local` and downloaded credential files remain untracked.

The account is discovered with the Gmail profile endpoint and persisted in Keychain and non-secret connection metadata. Draft creation fails closed until an unambiguous account is pinned. Lifecycle sync separately requires `gmail.readonly`; account discovery alone does not justify that scope.

## Idempotency and uncertain outcomes

Approval creates a durable operation from the immutable snapshot:

`approved-for-gmail-draft` → `creating-gmail-draft` → `gmail-draft-created`

The operation records its deterministic NetworkPilot identity, immutable approved snapshot, provider, adapter version, attempt time, provider draft/message identifiers, completion time, and safe error category. It never stores OAuth tokens. Once provider identifiers are confirmed, retries return the existing operation without another POST.

POST requests are never automatically retried. If a timeout, transport loss, rate limit, server response, or malformed success leaves creation uncertain, the operation enters `reconciliation-required`; another automatic POST is blocked. A definitive failure can enter `failed`, but still requires a later explicit operator action. Reconciliation tooling is deliberately deferred.

Sending uses a second persisted state machine: `not-sent` → `sending` → `sent` or `send-status-uncertain`. The application rechecks immutable identity, suppression, opt-out, prior contact, hard bounce, company cooldown, account pinning, exact compose scope, runtime credentials, and exact Gmail draft identity immediately before the send. A double click or repeated request cannot create a second provider call. Any uncertain provider result blocks retry pending reconciliation. Gmail-confirmed success records its protected response identity and creates an awaiting-response contact record with `networkpilot-gmail-send` provenance. The external manual-confirmation workflow remains available and unchanged.

`NETWORKPILOT_GMAIL_ENABLED` defaults to `false`. When disabled, authorization, token refresh, identity discovery, draft creation, draft sending, and lifecycle reads fail before external activity. Lifecycle sync defaults on only after Gmail itself is enabled and can be independently disabled.

## Lifecycle reconciliation

Each generated MIME message carries a deterministic NetworkPilot `Message-ID`. The reconciler also stores Gmail's immutable message ID and thread ID returned by the explicit send. On every run it fetches those exact IDs as well as new history IDs. A sent observation requires the expected provider ID, `SENT` label, exact recipient, and exact immutable subject; it confirms presence in Gmail Sent, not delivery.

An inbound message becomes a reply only when it is in the linked thread, is not sent by the operator, is not an automated/list response, and either comes from the intended recipient or explicitly references the owned RFC Message-ID. A different legitimate participant in the thread without that reference is retained as `uncertain-observed`; it does not change the relationship outcome. Self-mail, vacation replies, list mail, bulk precedence, mailer-daemon, postmaster, and no-reply senders are ignored.

A hard bounce requires a standard `message/delivery-status` report with `Action: failed`, a `5.x.x` status, the exact original RFC Message-ID, and the intended final/original recipient. Delays, subject-line guesses, unmatched DSNs, and ambiguous reports do not suppress an address. A qualified bounce changes an awaiting/no-response relationship to `hard-bounce` and creates the existing durable suppression. A later conflict with an already settled reply is retained as evidence and presents `Needs review` without overwriting the manual relationship outcome.

The persisted Gmail history cursor advances only after a complete run. A 404/expired history cursor starts a bounded full rescan beginning one day before the earliest tracked send. Pagination and message counts are capped; duplicate notifications and restarts are idempotent through deterministic event identities and database uniqueness. A lease prevents overlapping local runs. Rate-limit retry timing, auth loss, transient failures, partial runs, and every run's counts are stored for recovery. Provider timestamps more than five minutes in the future are clamped to local observation time.

The local app synchronizes once on launch, again after a visible resume/focus/online transition when the five-minute bound has elapsed, and every five minutes while visible and online. **Sync now** bypasses that time gate but not leases or safety limits. A local browser process is not always-on infrastructure: true hosted push would require a separately reviewed Gmail `watch` subscription, renewable watch lifecycle, authenticated Google Cloud Pub/Sub endpoint, dead-letter/replay policy, and a polling recovery path. That future hosted path is intentionally not mixed into the local runtime.

SQLite stores provider message/thread/RFC IDs, cursor/run state, event type/time, and minimal evidence such as matched booleans, sender domain, DSN status/action, and a bounded diagnostic. It does not store fetched Gmail body text. Lifecycle events are append-only. The Sent UI exposes last successful sync, attention/reconnect states, manual retry, exact lifecycle history, and a human outcome fallback without exposing provider identifiers.

For an explicitly Headquarters-authorized controlled validation, the local-only command is `NETWORKPILOT_GMAIL_ENABLED=true npm run gmail:controlled-live -- /absolute/path/to/client-secret.json`. The credential must be a Google Desktop client JSON stored outside the repository. The command never prints its values, permits one profile request and at most two draft-create requests, validates MIME before each POST, refuses a repeated validation after its durable start marker, and makes no Apollo request. The repository default remains disabled.

The separately authorized human-reviewed pilot uses `gmail:human-reviewed-pilot`. It reuses the immutable operational-scale plan and drafts, rechecks mutable suppression, opt-out, contact, cooldown, and prior-Gmail-operation gates, selects no more than eight companies with diversity preference, and validates all MIME locally before enabling its one profile and eight draft-create caps. NetworkPilot places approved drafts into Gmail; Dylan alone visually reviews, edits, and decides whether to send them manually. Draft creation never implies a send.

## Reauthorization and uncertain-send reconciliation

When a refresh token is revoked or expires with `invalid_grant`, NetworkPilot deletes the unusable Keychain entry and persists `reauthorization-required`. Today and Sent then offer **Reconnect Gmail**. This starts the same loopback Authorization Code + PKCE flow, requests the configured exact scope set, stages the returned credential in memory, and verifies the account. Only the already-pinned account may be committed to macOS Keychain; a different account or any failed flow leaves readiness unchanged. SQLite receives only connected-state metadata, a hash of the account identity, the exact scope list, and an append-only reauthorization audit event.

An explicit send that lacks a terminal provider result is never retried. The Today page instead offers **Resolve Send Status**. The operator must inspect Gmail and may record sent with the actual timestamp, record not-sent, or leave the state uncertain. Sent reconciliation records awaiting response and normal cooldown with `operator-reconciled-sent` provenance; not-sent reconciliation returns the immutable draft to normal mutable-gate evaluation without sending it. Reconciliation never calls Gmail and never fabricates `gmail-send-confirmed` evidence.

## Human-reported manual outreach

First list the persisted Gmail-created operations and copy the stable `npms-…` operator ID:

```bash
npm run manual-send:list
```

The list is read-only and privacy-safe: it shows a redacted recipient, company, title, subject, Gmail-draft status, manual-attempt status, effective sent time, persisted outcome, suppression, and derived response state. A hard bounce therefore remains visibly distinct from a normal awaiting-response contact even though both have a confirmed manual attempt. It never prints recipient addresses, Gmail IDs, Apollo IDs, tokens, immutable snapshot IDs, or operation IDs. By default both operator commands use the explicit pilot datastore `data/apollo-operational-scale-enrichment.sqlite`. A deliberate alternative may be supplied only with `NETWORKPILOT_MANUAL_OUTREACH_DATABASE_PATH`; the generic application database setting is ignored, and the selected sanitized path is printed.

After Dylan independently presses Send in Gmail, this local-only command can record that fact. It makes no Gmail request, does not inspect Sent Mail, and cannot deliver anything:

```bash
npm run manual-send:confirm -- \
  --id '<npms-id from manual-send:list>' \
  --sent-at '2026-09-10T14:30:00.000Z' \
  --confirm-i-sent-this-in-gmail
```

The explicit phrase is required. The operation is `operator-confirmed-manual-send`, never provider-confirmed delivery. It records the immutable snapshot and Gmail operation identities, resolved prospect/company identities, confirmation and effective-send timestamps, source `operator`, version, initial `awaiting-response` outcome, and one audit event. Repeating it returns the existing record without another event or second cooldown.

Future outcomes are also human-reported with `npm run manual-outreach:outcome -- --id '<npms-id>' --outcome replied`. Supported ordinary values are `awaiting-response`, `replied`, `meeting-scheduled`, `declined`, `opt-out`, and `no-response`. An opt-out creates an ordinary suppression immediately. Metrics count these states against the explicit denominator `operator-confirmed-manual-send` and expose the first/last effective-send observation window; they do not claim a reply rate.

An immediate address-not-found failure uses a stricter atomic command after the operator has manually pressed Send:

```bash
npm run manual-send:bounce -- \
  --id '<npms-id>' \
  --sent-at '2026-09-10T12:32:00-04:00' \
  --confirm-i-received-address-not-found
```

This records the manual attempt, terminal human-reported `hard-bounce` outcome, durable candidate/address suppression, and two audit events in one transaction. It makes no provider call. Repeating it is idempotent. A hard bounce permanently blocks the bad candidate/address but, because it did not reach the recipient, its company cooldown lasts only through that campaign-local calendar day. Normal confirmed manual sends retain the full configured seven-day company cooldown. The same-day rule prevents immediately moving to another employee after a failure without misrepresenting the bounce as successful company contact.

## Scope and deployment implications

`gmail.readonly` is a restricted Google OAuth scope. A personal local installation still needs the correct OAuth consent configuration; distribution or server-side storage/transmission can trigger Google verification and, depending on the deployment, a security assessment. The local design keeps tokens in macOS Keychain and lifecycle evidence in the operator's SQLite database. Review Google's current user-data and restricted-scope requirements before distributing or hosting this capability.
