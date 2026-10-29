---
name: NetworkPilot Conversational Workspace
description: A quiet personal networking workbench identified by the open, conversational Continuity Thread.
colors:
  ink: "#202123"
  muted-ink: "#6b6c70"
  canvas: "#ffffff"
  paper: "#ffffff"
  sidebar: "#f7f7f8"
  soft: "#f1f1f2"
  soft-hover: "#ececee"
  line: "#e5e5e7"
  evergreen: "#2f7568"
  evergreen-hover: "#28665b"
  evergreen-soft: "#e7f0ed"
  signal: "#527c88"
  signal-soft: "#eaf1f3"
  warning: "#8a641f"
  warning-soft: "#f8f1df"
  danger: "#a44d47"
typography:
  headline:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "26px"
    fontWeight: 620
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  title:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "21px"
    fontWeight: 620
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  body:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  supporting:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 620
    lineHeight: 1.2
rounded:
  sm: "8px"
  control: "10px"
  panel: "14px"
  focal: "16px"
  pill: "999px"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "30px"
  xxl: "48px"
components:
  brand-mark-primary:
    backgroundColor: "transparent"
    textColor: "{colors.evergreen}"
    size: "24px"
    height: "24px"
    width: "24px"
  primary-action:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "9px 15px"
    height: "42px"
  neutral-action:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
    height: "44px"
  field:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.ink}"
    typography: "{typography.supporting}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
    height: "44px"
  navigation-item:
    backgroundColor: "transparent"
    textColor: "#4d4e52"
    typography: "{typography.supporting}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    height: "42px"
  navigation-item-active:
    backgroundColor: "#e9e9eb"
    textColor: "{colors.ink}"
    typography: "{typography.supporting}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    height: "42px"
  focal-task:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.focal}"
    padding: "24px"
  segmented-filter:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.control}"
    padding: "2px"
    height: "42px"
---

# Design System: NetworkPilot Conversational Workspace

## Overview

**Creative North Star: "Continuity Thread"**

NetworkPilot feels like a private conversation with a capable networking assistant. Its signature is the Continuity Thread: paired open correspondence turns with a shared passage from one thoughtful exchange into the next useful relationship action. The forms stay open rather than closing into a knot, preserving continuity without implying automation, certainty, or a finished relationship.

A persistent neutral sidebar keeps the product familiar, while the main canvas gives one decision room to breathe. Charcoal ink, paper-white work surfaces, mist-gray navigation, and scarce evergreen keep the interface direct, low-noise, and premium through proportion and restraint rather than decoration. Correspondence, people, and the next useful action lead; pipeline machinery and healthy infrastructure recede. Familiar conversational-workspace structure is a usability model, never permission to copy another product's logo, assets, or brand identity.

**Key Characteristics:**

- A 248px mist-gray sidebar anchors the desktop workspace; it compacts to 218px before becoming mobile chrome.
- Centered reading and writing surfaces keep the active relationship decision dominant.
- Moderate type, short labels, line icons, and ordinary controls make the interface feel immediately legible.
- White and near-white planes carry nearly the entire interface; evergreen appears only for selection, progress, focus, and healthy status.
- The paired open-turn mark gives the quiet workspace a recognizable identity without becoming decoration or a state indicator.
- Mobile uses a 56px top bar and a 64px labeled bottom navigation instead of shrinking the desktop sidebar.

## Colors

The palette is deliberately near-monochrome: charcoal and cool grays establish the workspace, with evergreen as the single brand signal and muted semantic colors reserved for system state.

### Primary

- **Evergreen Signal** (`evergreen`): active lifecycle nodes, selected-row rails, healthy state, links that advance the workflow, and the text caret.
- **Deep Evergreen** (`evergreen-hover`): stronger evergreen interaction states where the default signal needs clear hover contrast.
- **Evergreen Wash** (`evergreen-soft`): the halo or soft field behind an evergreen state, never a large decorative surface.

### Secondary

- **Quiet Signal Blue** (`signal`): in-progress provider or delivery state when it must remain distinct from selection and success.
- **Signal Mist** (`signal-soft`): a supporting field for in-progress information.

### Tertiary

- **Review Ochre** (`warning`) and **Review Wash** (`warning-soft`): conditions that need attention without implying failure.
- **Failure Red** (`danger`): bounced, blocked, destructive, or unhealthy outcomes.

### Neutral

- **Charcoal Ink** (`ink`): primary text, brand marks, and decisive action fills.
- **Muted Ink** (`muted-ink`): supporting copy, metadata, timestamps, and inactive control text.
- **Paper Canvas** (`canvas`, `paper`): the workspace and readable working surfaces.
- **Mist Sidebar** (`sidebar`): persistent navigation, grouped controls, and low-priority panels.
- **Soft Gray** (`soft`) and **Hover Gray** (`soft-hover`): selected segments, quiet count tiles, and interaction feedback.
- **Hairline** (`line`): one-pixel boundaries between durable regions.

**The One Accent Rule.** Evergreen carries selection, progress, focus, and healthy state; it is not a decorative fill and should remain visually scarce.

**The Semantic Exception Rule.** Blue, ochre, and red appear only when state meaning requires them. They do not compete with evergreen as brand colors.

**The Fixed Mark Rule.** The primary mark is evergreen, the monochrome mark is charcoal, and reversed marks are white; warning, error, progress, and success never recolor the logo or use it as a status indicator.

## Typography

**Display Font:** the native UI sans stack (ui-sans-serif with Apple system, BlinkMacSystemFont, Segoe UI, and sans-serif fallbacks)
**Body Font:** the same native UI sans stack
**Label Font:** the same native UI sans stack

**Character:** One familiar system family keeps the interface fast, crisp, and application-like. Hierarchy comes from measured size, compact weights, spacing, and color rather than a display face or ornamental typography.

### Hierarchy

- **Headline** (620, 26px, 1.25 line-height): route titles and the Today greeting; mobile may reduce the greeting to 23px.
- **Title** (620, 21px, 1.3 line-height): the recommended task or comparable focused decision.
- **Body** (400, 15px, 1.5 line-height): primary application copy and familiar control text.
- **Supporting** (400, 14px, 1.6 line-height): explanations and task context, generally constrained to 62–72 characters per line.
- **Label** (590–620, 12–13px): compact actions, metadata, and status language. Structural group labels may step down to 11px without uppercase tracking.

**The Moderate Scale Rule.** Application headings establish place without behaving like marketing headlines; the normal desktop ceiling is 26px.

**The Sentence-Case Rule.** Navigation, actions, and structural labels read like ordinary interface language. Do not introduce tracked uppercase kickers as visual decoration.

## Layout

Desktop uses a fixed 248px sidebar and a white workspace; from 761–900px the sidebar narrows to 218px. Primary work begins with compact 26px route headers, then uses either a centered column or a list-detail composition. Today centers an 820px conversation column. Candidates can expand to 1240px with a responsive list/detail split; Drafts, Sent, and Resumes pair a roughly 330–340px queue with a flexible detail or writing plane.

The spacing rhythm is compact and even: 8–12px inside controls, 16–24px inside content groups, and 24–30px around desktop page regions. Durable panels align to their neighboring content instead of forming a tiled dashboard. Long-form copy stays near 62–72ch.

At 760px and below, the sidebar disappears. A fixed 56px header and 64px labeled bottom navigation frame one focused column; list-detail screens show one pane at a time. At 390px, lifecycle labels remain visible at 8px with shortened connectors. Controls and mobile navigation retain at least a 44px interaction target where applicable.

**The One Work Surface Rule.** Every route presents one dominant decision, editor, list-detail pair, or briefing—not a grid of equal-weight widgets.

**The Responsive Recomposition Rule.** Mobile preserves labels and hierarchy by changing composition; it is never a scaled-down desktop layout.

## Elevation & Depth

The permanent application is almost flat. White, mist gray, selection rails, and one-pixel hairlines create durable hierarchy. A focal Today task may use a barely visible two-part ambient shadow; menus, filters, and dialogs use stronger but still diffuse lift because they temporarily sit above the workspace.

### Shadow Vocabulary

- **Hairline Lift** (`0 1px 2px rgba(0,0,0,.07)`): selected segments and tiny hover acknowledgement.
- **Focal Whisper** (`0 1px 2px rgba(0,0,0,.04), 0 10px 30px rgba(0,0,0,.03)`): the single recommended task on Today.
- **Menu Lift** (`0 18px 46px rgba(32,33,35,.13)`): anchored filter and upload surfaces.
- **Dialog Lift** (`0 24px 70px rgba(0,0,0,.18)`): command and confirmation dialogs over a dim scrim.

**The Flat Workspace Rule.** Permanent queues, inspectors, headers, and editors stay unshadowed; use plane contrast, hairlines, and selection rails instead.

**The Temporary Lift Rule.** Strong elevation is reserved for a transient layer that interrupts the current task.

## Shapes

Small controls and navigation use compact 8–10px corners. List-detail workspaces and calm containers use 14px corners, while the singular Today task may reach 16px. Circles belong to avatars, status nodes, and small identity cues. The brand mark is its own silhouette: two confident monoline correspondence turns with rounded terminals, a shared central passage, and visibly open ends. Full pills are limited to compact identity or status badges; they are not the default shape for buttons or navigation.

**The Quiet Corner Rule.** Corners soften the workspace without turning every region into a card: 8–10px for controls, 14px for panels, and 16px only for a focal surface.

**The Functional Circle Rule.** Circular geometry communicates identity or state, never ornament.

**The Open Thread Rule.** Keep both correspondence turns open, separate, and legible; never close, interweave, double-outline, rotate, or add nodes to the mark.

## Components

### Brand Mark and Wordmarks

- **Primary Mark:** evergreen Continuity Thread on paper or mist, never smaller than 24 CSS pixels. Keep at least one stroke width of clear space around it.
- **Optical Favicon:** use the dedicated 16px favicon cut, whose wider central separation preserves both open terminals. Do not enlarge that simplified cut or substitute the standard mark at favicon scale.
- **Wordmarks:** pair the mark with the full `NetworkPilot` name in the native UI sans at 650 weight. Horizontal wordmarks need at least half the mark's height of clear space and a minimum width of 120px; never abbreviate the identity to an N or NP monogram.
- **App Icon:** place the white Continuity Thread on an evergreen rounded square, never smaller than 24 CSS pixels.
- **Motion:** identity placements remain static at rest. Only a product loading or connection state may draw the open paths once per cycle with the 1.25-second ease-out trace; reduced-motion mode shows the complete static mark immediately. Embedded and third-party assets stay static.
- **Accessibility:** when the full product name is adjacent, hide the SVG from assistive technology. A standalone interactive mark receives the accessible name `NetworkPilot`; editorial or social alt text may read `NetworkPilot Continuity Thread logo`.

### Sidebar Navigation

- **Shell:** a 248px mist-gray rail with a one-pixel right boundary, 10px side padding, and grouped Workspace and Library destinations.
- **Items:** 42px rows pair 19px line icons with 14px sentence-case labels inside 8px corners.
- **Active:** a quiet gray fill and stronger ink; evergreen is reserved for narrower selection or progress marks elsewhere.
- **Utility:** New outreach is a bordered 44px action near the top; the profile occupies the bottom of the rail.

### Buttons

- **Primary:** charcoal fill, white text, 10px corners, 42–48px height, and compact sentence-case labels.
- **Secondary / Ghost:** white or transparent with a neutral hairline; hover uses mist gray.
- **Pressed / Focus:** press scales to 98.5%; keyboard focus uses a three-pixel desaturated evergreen outline with a two-pixel offset.
- **Disabled:** neutral gray fill and muted text keep the control visible without suggesting availability.

### Segmented Filters

- **Style:** a mist-gray 10px container with two-pixel padding and 8px child segments.
- **Active:** the selected segment becomes white with a hairline lift; it does not receive a loud accent fill.
- **Mobile:** when width is constrained, replace the segment row with a labeled 44px select.

### Cards / Containers

- **Focal Task:** the only softly lifted permanent card, using a 16px corner, a neutral hairline, and 24px padding.
- **List-Detail Workspace:** a 14px bordered frame containing a mist-gray queue and white detail plane; selection is shown by a three-pixel evergreen inset rail.
- **Quiet State Panel:** a 14px soft-gray surface for empty or caught-up feedback.

### Inputs / Fields

- **Style:** white or mist-gray background, neutral hairline, 10px corners, 44px minimum height, and 14px text.
- **Focus:** shift to the shared three-pixel evergreen focus outline; caret uses evergreen.
- **Error / Disabled:** pair semantic color with explicit nearby text; do not rely on color alone.

### Lifecycle Stepper

- **Structure:** short horizontal connectors join seven-pixel circular nodes with persistent text labels.
- **State:** completed and active stages use evergreen; upcoming stages use neutral gray.
- **Compact:** at 390px labels remain visible at 8px and connectors shorten to seven pixels.

### Command Palette

- **Trigger:** a quiet sidebar utility row near the profile.
- **Overlay:** a 16px white dialog over a translucent black scrim, with a 58px search row and 10px results.
- **Selection:** mist gray plus a narrow evergreen inset rail; focus follows the shared outline treatment.

## Do's and Don'ts

### Do:

- **Do** use the persistent neutral sidebar, centered work, and ordinary icon-led controls to make navigation immediately familiar.
- **Do** keep one dominant task or relationship decision in view and let healthy infrastructure recede.
- **Do** reserve evergreen for selection, progress, focus, and healthy status.
- **Do** use the paired open Continuity Thread at 24px or larger and the dedicated optical cut only at 16px favicon scale.
- **Do** keep the mark static at rest and provide the complete static mark immediately when reduced motion is requested.
- **Do** use 8–16px corners intentionally and keep permanent work surfaces nearly flat.
- **Do** preserve visible labels, 44px touch targets, keyboard focus, and reduced-motion behavior on compact screens.

### Don't:

- **Don't** copy another company's logo, assets, brand marks, or proprietary visual identity; borrow only the familiar conversational-workspace topology.
- **Don't** restore oversized editorial headings, stage rails, command-center decoration, or a generic card dashboard.
- **Don't** flood the canvas with evergreen, semantic colors, gradients, glass, or ornamental effects.
- **Don't** replace the Continuity Thread with a node graph, N or NP monogram, closed knot, sparkle, rocket, radar, or generic AI symbol.
- **Don't** recolor or animate the logo to communicate warning, error, progress, success, or any other product status.
- **Don't** turn every section into a floating rounded card or give permanent panels dialog-level shadows.
- **Don't** hide lifecycle meaning, primary actions, or navigation labels to make a compact viewport fit.
