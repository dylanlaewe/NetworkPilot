# NetworkPilot Personal review handoff

December 7, 2026. Offline contract for exchanging a reviewed outreach draft with the Career Outreach Bot. [Fictional packet](fixtures/personal-review-handoff.json).

## What Personal already does

Candidates takes an employer, target role and recipient group. The existing search and verification flow checks title relevance and employer identity, deduplicates contacts, and requires a verified address at the employer’s domain before drafting. Drafts keeps edits, and its existing approval checks validate the exact recipient, message and attachment decision. The match reason identifies which fields support the contact and leaves hiring responsibility unknown where the evidence does not establish it.

The posting form fills search filters. It does not bind a draft to an application receipt or establish an official requisition. The missing piece is an exact join to a record the Bot or operator already owns. This pass supplies a versioned packet, a reference matcher and a test through the existing Personal pipeline. It adds no app screen, live exporter, application database or Bot connection.

## Packet and exact match

| Field | Owner and use |
| --- | --- |
| `version`, `mode`, `purpose` | Version 1 of this example is fictional and review-only. The consumer can display it in a dry run. It conveys no authority to send or change an application record. |
| `target` | Employer display label, canonical employer domain, target role and the application source namespace. The Bot or operator supplies the requisition ID, application receipt ID, or both from the authoritative record. |
| `contact` | Personal provides the recipient bucket, confirmed work route, and short title/provider evidence. A verified route and relevant title do not establish control of a specific hire. |
| `draft` | Reviewed snapshot of the saved subject, body and attachment decision. The example uses the normal recruiter copy and an edited subject. An edit to the recipient, wording or attachment after review requires fresh review. The example carries no attachment bytes, storage paths, raw provider payloads, profile record or credentials. |

First scope to the exact canonical employer domain and application source. Treat both IDs as opaque, case-sensitive values and preserve punctuation and leading zeros. With a receipt ID, require exactly one receipt match. If a requisition is also supplied, require it to agree with that same record. With only a requisition, require exactly one scoped record. Check the role label after selecting the record. The role comparison ignores case and repeated whitespace and never selects between otherwise ambiguous records. Conflicting IDs, duplicate receipts, missing identifiers and duplicate applications for the same requisition return unresolved. The app and consumer should keep the item in review in those cases. A posting URL, person name or employer/title resemblance cannot establish the join.

## Fictional rehearsal and the Apollo trial

The rehearsal scoped a Product Analyst search at Fictional Cedar Works to recruiters. The four fixture rows included a repeated contact, a wrong-role contact and a wrong-employer contact. One unique, role-relevant contact with a verified fictional work address survived. The test created the ordinary recruiter draft, saved an edited subject, reopened it and ran the existing approval checks without creating a delivery operation.

| Fixture response | Unique verified matches | Search / enrichment / balance requests | Elapsed to verified result | Lead-credit evidence |
| --- | ---: | --- | ---: | --- |
| Exact operation consumption | 1 | 1 / 1 / 2 | 11 ms | 1 simulated credit confirmed, 0 unknown |
| Operation omitted consumption | 1 | 1 / 1 / 2 | 5 ms | 0 confirmed, 1 attempt with unknown consumption. The simulated account moved by 1. |

The timings are one local run per fixture and exclude draft review. All four requests per case went to an in-process fixture. Actual Apollo calls and charges were zero. These timings and yields do not estimate live performance.

For a later authorized trial, record the elapsed time from submitting a fresh search to reviewable results. Count unique, in-scope contacts with verified work addresses, deduplicated across runs. Report new verifications separately from reused contacts, and distinguish exact provider-reported credits from attempts with unknown consumption. Account-wide changes can corroborate use but cannot supply a missing per-operation charge. Keep this scorecard aggregate. A local match, a prepared packet and manual approval are separate outcomes.

Run the checks with:

```sh
NETWORKPILOT_REPORT_REVIEW_FIXTURE=1 npm test -- src/infrastructure/sqlite/personal-review-handoff.test.ts --reporter=verbose
```
