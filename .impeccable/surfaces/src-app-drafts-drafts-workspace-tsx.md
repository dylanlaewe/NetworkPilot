---
version: 1
slug: "src-app-drafts-drafts-workspace-tsx"
primary_target: "src/app/drafts/drafts-workspace.tsx"
related_targets:
  - "src/app/candidates/candidates-workspace.tsx"
  - "src/app/sent/relationship-workspace.tsx"
---

# Signal Ledger workflow

## Direction contract

**THESIS:** Network Pilot is a private correspondence runbook, not a generic pale CRM. Every route makes the next human move and the continuity of that relationship visible, while Candidates → Drafts → Sent remains the standard product path and internal pipeline machinery stays hidden.

**OWN-WORLD:** Signal Ledger uses an ink-aubergine shell, warm paper canvas, crisp ivory work surfaces, coral attention, blue in-progress signals, and green completion. A compact dark rail, precise registration rules, 10–14px corners, editorial type scale, and one continuous relationship thread make it recognizable with all copy removed.

**STORY:** Dylan opens a daily route, immediately sees the one relationship that deserves focus, and follows a visible thread through qualification, drafting, sending, reply, and history. The interface stays calm and private while making momentum, uncertainty, and the next move legible at a glance.

**FIRST VIEWPORT:** A 236px ink rail frames a warm runbook. Today opens with a large active-move sheet and a connected queue. Candidates, Drafts, and Sent use dense list-detail workspaces with a coral active marker and state nodes on the same thread; Drafts gives the letter-like editor most of the canvas and keeps Send at its lower edge. Mobile becomes a focused single pane with a persistent bottom route bar and no hidden primary action.

**FORM:** The chosen form is Signal Ledger, grounded candidate 3, assigned by seed `c57d59dd`. Its signature interaction is the relationship thread: selecting or advancing work moves a live state node through candidate, draft, sent, and reply vocabulary without replacing normal navigation or controls.

**POLICY:** Unverified employer trust alone and missing detailed leadership-responsibility evidence alone do not block a truthful personal-networking introduction. Show uncertainty in optional Details. Do not manufacture trust, responsibility, scope, or hiring-authority claims. Known recruiting services and real email/contact-policy blockers still fail closed.

**LANGUAGE:** Use Find people, Create draft for one selected person, Create drafts for an additive batch, Send for the visible external workflow, and Sent for history. Do not expose Add Drafts, Generate Drafts, reserve activation, review-item preparation, or separate approval/Gmail-draft buttons in the normal journey.

**SAFETY:** Find people discloses possible Apollo spend and requires explicit confirmation. Create drafts never calls Apollo. Only the final send confirmation may begin the external sequence. Freeze exact displayed content and attachment, recheck server-side gates, reuse idempotent Gmail operations, and stop on failed or uncertain external activity without automatic resend.

**TITLE TRUTH:** Candidate rows and message context show retained source titles independently from bucket labels. CEO-only, President-only, and combined CEO/President titles remain distinct. Missing source titles are disclosed rather than replaced by a bucket name.

**COMPONENT CRAFT:** Find people, Create drafts, final Send confirmation, and compact bucket/filter/overflow menus share readable type roles, 44px controls, predictable primary/secondary action placement, visible focus, safe Escape behavior, and container-width stacking. Long content wraps; local headers/action regions may become sticky with a restrained scrolled boundary; each surface owns its scroll and returns focus to its trigger.

**REJECTED:** Unified Review navigation, swipe cards, forced person-by-person progression, automatic drafts immediately after sourcing, mandatory employer certification, mandatory leadership-scope research, permanent diagnostic rails, and any new architecture initiative.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Finish criteria

- Full, partial, zero, empty-pool, duplicate-click, changed-selection, Gmail-failure, and uncertain-send states are immediately legible.
- Candidate and bucket selection remain client-local and responsive.
- Hover, pressed, selected, pending, focus, disabled, success, and error states are visible.
- Desktop 1440×900 and 1280×800, plus mobile 390×844 and 360×800, have no overlap, clipping, hidden primary action, or horizontal overflow.
- The exact application-service journey passes against an isolated database and mocked providers, with zero live Apollo or Gmail activity.
- Mixed peer fixtures preserve suitable product, analysis, engineering, and implementation breadth before enrichment without overriding explicit filters or creating rigid quotas.
- Transactional panels pass long-content, 320-CSS-pixel, enlarged-text, reduced-motion, focus-entry/return, Escape, and top/middle/bottom scroll checks without overlap or obscured actions.
