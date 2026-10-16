---
name: NetworkPilot Quiet Ledger
description: A calm correspondence workspace where relationships move visibly from candidate to conversation.
colors:
  ink: "#25302d"
  muted-ink: "#69736f"
  canvas: "#f6f7f5"
  paper: "#ffffff"
  ledger-plane: "#eef1ef"
  registration-line: "#dfe4e1"
  sage: "#718f86"
  sage-soft: "#e6eeeb"
  signal-blue: "#738b9a"
  signal-blue-soft: "#e9eff2"
  completion-green: "#5e8374"
  review-amber: "#8a6d43"
  review-amber-soft: "#f5f0e7"
  danger-red: "#9a5954"
typography:
  page-title:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "clamp(2.75rem, 4vw, 3.5rem)"
    fontWeight: 610
    lineHeight: 1
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "clamp(1.75rem, 3vw, 2.5rem)"
    fontWeight: 610
    lineHeight: 1.08
    letterSpacing: "-0.032em"
  title:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 610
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
    fontWeight: 650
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
    backgroundColor: "#34413d"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "10px 20px"
    height: "46px"
  editorial-action:
    backgroundColor: "#34413d"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "10px 20px"
    height: "46px"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "10px 12px"
    height: "44px"
  instrument-route:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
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
    backgroundColor: "#f1f3f1"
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

# Design System: NetworkPilot Quiet Ledger

## Overview

**Creative North Star: "Quiet Ledger"**

Quiet Ledger treats NetworkPilot as a calm correspondence workspace: a compact instrument rail frames clean paper-like surfaces, and every relationship is registered as a deliberate human move. The world is precise, spacious, and discreet—more focused working environment than software dashboard.

Flat planes, hairline rules, and stage spines make continuity visible from candidate through draft, send, and reply. Muted sage marks selection, soft blue-gray carries work in motion, and restrained green closes the loop; infrastructure recedes until it needs attention.

**Key Characteristics:**

- A 112px light instrument rail anchors desktop navigation without dominating it.
- Mineral canvas and clean white paper keep long work sessions calm.
- Moderately scaled titles establish place without overpowering the work.
- Flat registers, active markers, and lifecycle nodes show selection and progress.
- Mobile recomposes into a focused single pane with persistent top and bottom navigation.

## Colors

The palette pairs charcoal-green ink with mineral neutrals, then uses three quiet signals—sage for selection, blue-gray for motion, and green for completion.

### Primary

- **Ledger Ink** (`ink`, #25302d): primary text and the small number of decisive action fills.
- **Muted Sage** (`sage`, #718f86): the current route, selected node, and active underline—not general decoration.

### Secondary

- **In-Progress Blue-Gray** (`signal-blue`, #738b9a): work in motion, links, focus, and selected workflow options.
- **Completion Green** (`completion-green`, #5e8374): completed lifecycle nodes and confirmed outcomes.

### Tertiary

- **Review Amber** (`review-amber`, #8a6d43): evidence requiring care or review.
- **Danger Red** (`danger-red`, #9a5954): failed, destructive, bounced, and blocked outcomes.

### Neutral

- **Mineral Canvas** (`canvas`, #f6f7f5): the application field and intentional gutters between registers.
- **Clean Paper** (`paper`, #ffffff): writing, inspection, and readable control surfaces.
- **Ledger Plane** (`ledger-plane`, #eef1ef): queues, hover fields, dividers, and subordinate planes.
- **Registration Line** (`registration-line`, #dfe4e1): one-pixel structure between contiguous regions.
- **Muted Ink** (`muted-ink`, #69736f): supporting facts and labels; never the only carrier of a critical decision.

**The Three Signals Rule.** Sage identifies the active human move, blue-gray means work is in progress, and green means the relationship step is complete; do not interchange them.

**The Scarce Accent Rule.** Sage should occupy only the active marker, selected node, or decisive state on a screen. Its rarity creates authority.

## Typography

**Display Font:** Avenir Next (with Avenir, Segoe UI, and sans-serif fallbacks)
**Body Font:** Avenir Next (with Avenir, Segoe UI, and sans-serif fallbacks)
**Label Font:** Avenir Next (with the same system fallbacks)

**Character:** One humanist sans family carries both the editorial scale and the operational detail. Contrast comes from size, compression, weight, and tracking rather than from mixing typefaces.

### Hierarchy

- **Page Title** (610, 44–56px, 1.0 line-height): desktop route names; Today stays within the same restrained scale.
- **Headline** (610, 28–40px, 1.08 line-height): the active move, person, or high-value decision.
- **Title** (610, 20px, 1.25 line-height): panel headings, message subjects, and major register labels.
- **Body** (400, 15px, 1.7 line-height): correspondence and explanations, generally constrained to about 58–68 characters per line.
- **Ledger Label** (650, 11px, 0.05em tracking): uppercase structural labels such as ROUTE, QUEUE, ACTIVE MOVE, and register headings.

**The Quiet Scale Rule.** Desktop page titles remain clearly larger than application chrome but never dominate the task beneath them.

**The Label Restraint Rule.** Uppercase microtype labels structure the ledger but never carry instructions, warnings, or the primary action alone.

## Layout

Desktop begins with a fixed 112px instrument rail. Major pages use the remaining viewport rather than a centered card stack: a 34px working gutter leads into full-width headers and contiguous register planes. Page headers are typically 126–138px tall, leaving a clear editorial threshold before operational density begins.

Candidates, Drafts, Sent, and Resumes use list-detail registers. The queue occupies roughly 340–390px; the detail or writing plane flexes, separated by a six-pixel canvas gutter where a hard correspondence split is useful. Today uses a large active-move sheet beside a soft mineral queue. System reads as a continuous operating sheet with a quiet index plane.

At 760px and below, the rail becomes a 58px top bar and a 64px bottom route bar, two-pane workspaces become one focused pane, and page titles resolve to 38px. At 390px, dense grids collapse further. Every interactive target is at least 44px, fixed bottom actions honor the safe-area inset, and primary actions remain visible without relying on hover.

**The Contiguous Plane Rule.** Desktop structure is created by adjacent planes, one-pixel registration rules, and canvas gutters—not floating rounded cards.

**The Local Scroll Rule.** Each queue, editor, dialog, or detail plane owns its scroll; sticky context may gain a quiet boundary only after content moves beneath it.

## Elevation & Depth

Quiet Ledger is flat by default. Canvas gutters, tonal planes, one-pixel registration rules, and lifecycle nodes establish depth. Shadows are faint and reserved for transient layers or the outermost working surface; permanent internal registers remain flat.

### Shadow Vocabulary

- **Menu Lift** (`0 18px 44px rgba(37,48,45,.12)`): compact menus and anchored transient controls.
- **Dialog Lift** (`0 24px 68px rgba(37,48,45,.18)`): consequential confirmation and reconciliation dialogs.
- **Command Lift** (`0 26px 72px rgba(37,48,45,.18)`): the light command palette over a translucent mineral scrim.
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
- **Active:** a pale sage field plus a two-pixel muted-sage edge marker; the stage index deepens to sage.
- **State:** hover changes the tonal plane and text color; focus uses the shared blue-gray focus ring.

### Buttons

- **Primary Action:** a 46–50px charcoal control with medium body type for Create draft, Send, upload, and similar local actions.
- **Editorial Action:** a 46px softly rounded charcoal control in sentence case on the Today active-move sheet.
- **Secondary / Ghost:** quiet pills or uncontained text actions, using the ledger plane on hover.
- **Pressed / Focus:** pressed controls translate one pixel; keyboard focus uses a 3px blue-gray ring with a 3px offset.

### Fields

- **Style:** ivory paper, a one-pixel registration border, 8px corners, 44px minimum height, and ink text.
- **Writing Fields:** subject and message fields can become borderless editorial areas inside the paper plane; body copy runs at 16px / 1.72.
- **Focus:** border and ring shift to blue-gray; error meaning remains visible in adjacent text, not color alone.

### Scope Tabs

- **Style:** a contiguous 44px tab row with square corners and no filled selected pill.
- **Active:** stronger ink text and a two-pixel muted-sage underline.
- **Mobile:** replace the scrollable row with one 44px select when space becomes constrained.

### Register Rows

- **Shape:** contiguous, square list rows, typically 88–98px tall, separated by registration lines.
- **Default:** a warm ledger plane with identity first and metadata subordinate.
- **Selected:** clean paper plus a muted-sage active node or marker; never a detached card.
- **Hover / Focus:** the plane deepens slightly and directional affordances become visible.

### Lifecycle Spine

- **Structure:** small circular nodes sit on a one-pixel vertical rule; labels describe candidate, draft, sent, and reply stages.
- **State:** neutral nodes are muted, the live node is sage with a soft halo, in-progress events are blue-gray, and completed events are green.
- **Behavior:** state changes use restrained 140–180ms transitions and become instantaneous under reduced motion.

### Overlays and Command Palette

- **Shape:** 12–14px corners over a translucent mineral scrim; the command palette itself uses a clean paper plane.
- **Depth:** use the matching transient shadow, never a permanent page shadow.
- **Behavior:** focus enters the overlay, Escape closes only the active local surface, and focus returns to the trigger.

## Do's and Don'ts

### Do:

- **Do** use the 112px light rail and restrained 44–56px page titles to keep desktop routes clear but unobtrusive.
- **Do** build list-detail workflows from contiguous ledger planes, registration rules, and deliberate canvas gutters.
- **Do** reserve muted sage for the active human move, blue-gray for in-progress work, and green for completion.
- **Do** keep touch targets at least 44px and recompose the shell at 760px into a focused mobile pane.
- **Do** respect reduced motion and keep state legible when transitions are removed.

### Don't:

- **Don't** restore the rejected 224px sidebar, generic card dashboard, or saturated multi-accent treatment.
- **Don't** wrap every section, statistic, or sentence in a rounded card.
- **Don't** use pills for structural planes, navigation shells, or every available control.
- **Don't** use shadows on permanent desktop registers, editors, inspectors, or headers.
- **Don't** add gradients, glass effects, neon accents, decorative charts, or animation-dependent state.
