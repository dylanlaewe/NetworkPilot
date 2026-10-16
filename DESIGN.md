---
name: NetworkPilot Signal Ledger
description: A private correspondence ledger where relationships move visibly from candidate to conversation.
colors:
  ink: "#17152b"
  muted-ink: "#6f6a77"
  canvas: "#f1ece3"
  paper: "#fffdf8"
  ledger-plane: "#e9e2d8"
  registration-line: "#d8cfc2"
  coral: "#e65e50"
  coral-soft: "#f8ddd6"
  signal-blue: "#617cf3"
  signal-blue-soft: "#e5e9ff"
  completion-green: "#34785f"
  review-amber: "#94611e"
  review-amber-soft: "#f6ead2"
  danger-red: "#a6433a"
typography:
  page-title:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "clamp(3rem, 5vw, 4.5rem)"
    fontWeight: 690
    lineHeight: 0.92
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "clamp(2rem, 3.5vw, 3.125rem)"
    fontWeight: 690
    lineHeight: 1.03
    letterSpacing: "-0.045em"
  title:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 680
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.7
  ledger-label:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 750
    lineHeight: 1.2
    letterSpacing: "0.07em"
rounded:
  structural: "0px"
  field: "8px"
  status: "10px"
  overlay: "14px"
  contained-panel: "16px"
  pill: "999px"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "34px"
  xxl: "48px"
components:
  primary-action:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "12px 24px"
    height: "50px"
  editorial-action:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.structural}"
    padding: "12px 24px"
    height: "50px"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "10px 12px"
    height: "44px"
  instrument-route:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.ledger-label}"
    rounded: "{rounded.structural}"
    padding: "8px 4px"
    height: "72px"
  scope-tab:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.structural}"
    padding: "8px 13px"
    height: "44px"
  register-row:
    backgroundColor: "{colors.ledger-plane}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.structural}"
    padding: "15px 20px 15px 31px"
    height: "92px"
  status-panel:
    backgroundColor: "{colors.signal-blue-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.status}"
    padding: "12px 14px"
  overlay:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.overlay}"
    padding: "24px"
---

# Design System: NetworkPilot Signal Ledger

## Overview

**Creative North Star: "Signal Ledger"**

Signal Ledger treats NetworkPilot as a private correspondence runbook: a compact instrument rail frames warm ledger paper, and every relationship is registered as a deliberate human move. The world is editorial, exact, and quietly kinetic—more working record than software dashboard.

Flat planes, registration rules, and stage spines make continuity visible from candidate through draft, send, and reply. Coral marks the active human decision, blue carries work in motion, and green closes the loop; infrastructure recedes until it needs attention.

**Key Characteristics:**

- A 112px ink instrument rail anchors desktop navigation.
- Warm canvas and crisp paper replace the pale CRM card field.
- Oversized editorial titles establish place before dense list-detail work begins.
- Flat registers, active markers, and lifecycle nodes show selection and progress.
- Mobile recomposes into a focused single pane with persistent top and bottom navigation.

## Colors

The palette pairs aubergine ink with warm paper, then uses three scarce signals—coral for attention, blue for motion, and green for completion.

### Primary

- **Ledger Ink** (`ink`, #17152b): the instrument rail, high-contrast structural panels, and primary action fill.
- **Active Coral** (`coral`, #e65e50): the current route, selected node, active underline, and decisive hover—not general decoration.

### Secondary

- **In-Progress Blue** (`signal-blue`, #617cf3): work in motion, links, focus, and selected workflow options.
- **Completion Green** (`completion-green`, #34785f): completed lifecycle nodes and confirmed outcomes.

### Tertiary

- **Review Amber** (`review-amber`, #94611e): evidence requiring care or review.
- **Danger Red** (`danger-red`, #a6433a): failed, destructive, bounced, and blocked outcomes.

### Neutral

- **Warm Canvas** (`canvas`, #f1ece3): the application field and intentional gutters between registers.
- **Ivory Paper** (`paper`, #fffdf8): writing, inspection, and readable control surfaces.
- **Ledger Plane** (`ledger-plane`, #e9e2d8): queues, hover fields, dividers, and subordinate planes.
- **Registration Line** (`registration-line`, #d8cfc2): one-pixel structure between contiguous regions.
- **Muted Ink** (`muted-ink`, #6f6a77): supporting facts and labels; never the only carrier of a critical decision.

**The Three Signals Rule.** Coral identifies the active human move, blue means work is in progress, and green means the relationship step is complete; do not interchange them.

**The Scarce Coral Rule.** Coral should occupy only the active marker, selected node, or decisive state on a screen. Its rarity creates authority.

## Typography

**Display Font:** Avenir Next (with Avenir, Segoe UI, and sans-serif fallbacks)
**Body Font:** Avenir Next (with Avenir, Segoe UI, and sans-serif fallbacks)
**Label Font:** Avenir Next (with the same system fallbacks)

**Character:** One humanist sans family carries both the editorial scale and the operational detail. Contrast comes from size, compression, weight, and tracking rather than from mixing typefaces.

### Hierarchy

- **Page Title** (690, 48–72px, 0.92 line-height): desktop route names; Today may expand to 82px when it is the sole first-viewport headline.
- **Headline** (690, 32–50px, 1.03 line-height): the active move, person, or high-value decision.
- **Title** (680, 20px, 1.25 line-height): panel headings, message subjects, and major register labels.
- **Body** (400, 15px, 1.7 line-height): correspondence and explanations, generally constrained to about 58–68 characters per line.
- **Ledger Label** (750, 11px, 0.07em tracking): uppercase structural labels such as ROUTE, QUEUE, ACTIVE MOVE, and register headings.

**The Editorial Scale Rule.** Desktop page titles are visibly larger than application chrome; never collapse them back to dashboard-sized 32px headings.

**The Label Restraint Rule.** Uppercase microtype labels structure the ledger but never carry instructions, warnings, or the primary action alone.

## Layout

Desktop begins with a fixed 112px instrument rail. Major pages use the remaining viewport rather than a centered card stack: a 34px working gutter leads into full-width headers and contiguous register planes. Page headers are typically 126–138px tall, leaving a clear editorial threshold before operational density begins.

Candidates, Drafts, Sent, and Resumes use list-detail registers. The queue occupies roughly 340–390px; the detail or writing plane flexes, separated by a six-pixel canvas gutter where a hard correspondence split is useful. Today uses a large active-move sheet beside an ink queue. System reads as an operating sheet with a dark index plane and a continuous record.

At 760px and below, the rail becomes a 58px top bar and a 64px bottom route bar, two-pane workspaces become one focused pane, and page titles resolve to 38px. At 390px, dense grids collapse further. Every interactive target is at least 44px, fixed bottom actions honor the safe-area inset, and primary actions remain visible without relying on hover.

**The Contiguous Plane Rule.** Desktop structure is created by adjacent planes, one-pixel registration rules, and canvas gutters—not floating rounded cards.

**The Local Scroll Rule.** Each queue, editor, dialog, or detail plane owns its scroll; sticky context may gain a quiet boundary only after content moves beneath it.

## Elevation & Depth

Signal Ledger is flat by default. Canvas gutters, ink reversals, tonal planes, one-pixel registration rules, and lifecycle nodes establish depth. Shadows are reserved for transient layers: command palettes, menus, dialogs, and focused overlays may lift above the ledger; permanent desktop work surfaces do not.

### Shadow Vocabulary

- **Menu Lift** (`0 18px 44px #17152b24`): compact menus and anchored transient controls.
- **Dialog Lift** (`0 24px 68px #17152b3b`): consequential confirmation and reconciliation dialogs.
- **Command Lift** (`0 30px 80px #08071073`): the dark command palette over its blurred ink scrim.
- **Scrolled Boundary** (`0 8px 16px -16px #20211f99`): a subtle local-scroll seam, visible only while content passes beneath sticky context.

**The Flat Ledger Rule.** Never shadow a permanent register, editor, inspector, or page header on desktop.

**The Earned Elevation Rule.** Elevation signals temporary spatial interruption, not visual importance.

## Shapes

The dominant silhouette is square and registered. Structural headers, tabs, rails, page planes, desktop lists, and primary Today actions use zero-radius joins. Fields and compact inline controls use restrained 8px corners; status callouts sit around 10px; overlays use 12–14px; occasional contained mobile panels may reach 16px.

Pills are reserved for discrete actions and compact status controls where the implementation uses them. Lifecycle nodes, avatars, and small progress markers may be circular. Rounded containers must not soften the page into a field of cards.

**The Square Structure Rule.** Geometry that defines page architecture stays flat and square, even when its children use softer controls.

**The Purposeful Pill Rule.** Use full pills for actionable controls and compact status capsules, never as a default container style.

## Components

### Instrument Rail

- **Shape:** a fixed 112px square-edged ink strip on desktop; a 58px top bar and 64px bottom route bar on mobile.
- **Items:** desktop route targets are 72px tall with icons, compact labels, and stage indices.
- **Active:** an ink-lifted field plus a four-pixel coral edge marker; the stage index also warms to coral.
- **State:** hover changes the tonal plane and text color; focus uses the shared blue focus ring.

### Buttons

- **Primary Action:** a 50px ink-filled pill with bold body type for Create draft, Send, upload, and similar local actions.
- **Editorial Action:** a 50px square ink control with uppercase tracking on the Today active-move sheet; hover may turn coral.
- **Secondary / Ghost:** quiet pills or uncontained text actions, using the ledger plane on hover.
- **Pressed / Focus:** pressed controls translate one pixel; keyboard focus uses a 3px blue ring with a 3px offset.

### Fields

- **Style:** ivory paper, a one-pixel registration border, 8px corners, 44px minimum height, and ink text.
- **Writing Fields:** subject and message fields can become borderless editorial areas inside the paper plane; body copy runs at 16px / 1.72.
- **Focus:** border and ring shift to signal blue; error meaning remains visible in adjacent text, not color alone.

### Scope Tabs

- **Style:** a contiguous 44px tab row with square corners and no filled selected pill.
- **Active:** stronger ink text and a three-pixel coral underline.
- **Mobile:** replace the scrollable row with one 44px select when space becomes constrained.

### Register Rows

- **Shape:** contiguous, square list rows, typically 88–98px tall, separated by registration lines.
- **Default:** a warm ledger plane with identity first and metadata subordinate.
- **Selected:** ivory paper plus a coral active node or marker; never a detached card.
- **Hover / Focus:** the plane deepens slightly and directional affordances become visible.

### Lifecycle Spine

- **Structure:** small circular nodes sit on a one-pixel vertical rule; labels describe candidate, draft, sent, and reply stages.
- **State:** neutral nodes are muted, the live node is coral with a soft halo, in-progress events are blue, and completed events are green.
- **Behavior:** state changes use restrained 140–180ms transitions and become instantaneous under reduced motion.

### Overlays and Command Palette

- **Shape:** 12–14px corners over a darkened ink scrim; the command palette itself uses an ink tonal plane.
- **Depth:** use the matching transient shadow, never a permanent page shadow.
- **Behavior:** focus enters the overlay, Escape closes only the active local surface, and focus returns to the trigger.

## Do's and Don'ts

### Do:

- **Do** use the 112px ink rail and oversized 48–72px page titles to make desktop routes unmistakable.
- **Do** build list-detail workflows from contiguous ledger planes, registration rules, and deliberate canvas gutters.
- **Do** reserve coral for the active human move, blue for in-progress work, and green for completion.
- **Do** keep touch targets at least 44px and recompose the shell at 760px into a focused mobile pane.
- **Do** respect reduced motion and keep state legible when transitions are removed.

### Don't:

- **Don't** restore the rejected pale CRM world, 224px sidebar, Inter typography, or green-as-general-accent treatment.
- **Don't** wrap every section, statistic, or sentence in a rounded card.
- **Don't** use pills for structural planes, navigation shells, or every available control.
- **Don't** use shadows on permanent desktop registers, editors, inspectors, or headers.
- **Don't** add gradients, glass effects, neon accents, decorative charts, or animation-dependent state.
