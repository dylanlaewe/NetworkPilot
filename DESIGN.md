---
name: NetworkPilot Cutout Architecture
description: A calm professional networking workspace built from graphite mass, mineral ground, chalk work planes, alloy facets, and one cobalt guide.
colors:
  graphite: "#191a1d"
  graphite-raised: "#2d2f36"
  graphite-side: "#3e4045"
  mineral: "#f2f1ed"
  chalk: "#fcfcfa"
  alloy: "#85888f"
  reversed-face: "#f5f4f1"
  reversed-alloy: "#a2a5ac"
  guide: "#3d5af1"
  guide-hover: "#2f48c9"
  guide-soft: "#e8ebff"
  muted: "#666970"
  line: "#d7d5d0"
  soft: "#e9e8e4"
  soft-hover: "#e2e1dc"
  success: "#39745f"
  warning: "#8a641f"
  warning-soft: "#f8f1df"
  danger: "#a44d47"
typography:
  headline:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "27px"
    fontWeight: 670
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  title:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "22px"
    fontWeight: 670
    lineHeight: 1.28
    letterSpacing: "-0.025em"
  body:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.62
  supporting:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    lineHeight: 1.4
  wordmark:
    fontFamily: "Avenir Next, Avenir, Segoe UI, sans-serif"
    fontSize: "37px"
    fontWeight: 680
    lineHeight: 1
    letterSpacing: "-1.4px"
rounded:
  small-cut: "8px 8px 3px 8px"
  control: "10px"
  plane: "14px 14px 5px 14px"
  dialog: "14px 14px 5px 14px"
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
    size: "28px"
    height: "28px"
    width: "28px"
  primary-action:
    backgroundColor: "{colors.guide}"
    textColor: "{colors.chalk}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
    height: "44px"
  secondary-action:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.graphite}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "9px 16px"
    height: "44px"
  field:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.graphite}"
    typography: "{typography.supporting}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
    height: "44px"
  navigation-item:
    backgroundColor: "transparent"
    textColor: "#b2b3b9"
    typography: "{typography.supporting}"
    rounded: "{rounded.small-cut}"
    padding: "8px 10px"
    height: "42px"
  navigation-item-active:
    backgroundColor: "{colors.graphite-raised}"
    textColor: "{colors.reversed-face}"
    typography: "{typography.supporting}"
    rounded: "{rounded.small-cut}"
    padding: "8px 10px"
    height: "42px"
  focal-plane:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.plane}"
    padding: "26px"
  segmented-filter:
    backgroundColor: "#e6e5e0"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "2px"
    height: "42px"
  command-surface:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.dialog}"
    padding: "8px"
---

# Design System: NetworkPilot Cutout Architecture

## Overview

**Creative North Star: "Cutout Architecture"**

Cutout Architecture turns one memorable faceted object into a calm operating environment. The A · Original Cutout mark is an asymmetric compact mass with a diagonal top face, a darker side face, and an inset chamber. It is distinctive because it behaves like a constructed object, not because it literalizes a network, a letter, or automation.

The workspace extends that material logic without becoming decorative 3D. A graphite navigation mass frames a warm mineral canvas; chalk work planes carry people, messages, and decisions; alloy facets and offset edges establish rank; one controlled cobalt guide identifies the next action and keyboard focus. Familiar controls, moderate type, and one dominant work surface keep the product quiet and direct.

**Key Characteristics:**

- A 240px graphite navigation rail anchors desktop and compacts to 216px before mobile recomposes the shell.
- Mineral canvas separates the environment from chalk-white working planes without a field of floating cards.
- Asymmetric clipped corners and offset facets create a recognizable material grammar at focal moments.
- Guide cobalt appears only for action, selection, progress, and the shared high-contrast focus outline.
- The faceted Cutout mark uses graphite and alloy, never semantic state color.
- One planar-settle motion family gives focal work a brief authored entrance; reduced motion is fully static.
- Mobile uses a 56px graphite top bar and 64px labeled bottom navigation while preserving one obvious next action.

## Colors

The palette is a material hierarchy: graphite structure, mineral ground, chalk content, alloy facets, and one cobalt guide, with semantic colors reserved for explicit state.

### Primary

- **Guide Cobalt** (`guide`): decisive actions, selected rails, active lifecycle diamonds, text carets, and the universal keyboard-focus outline.
- **Deep Guide** (`guide-hover`): hover and stronger active treatment for cobalt actions.
- **Guide Wash** (`guide-soft`): restrained selection halos and supporting fields behind active cobalt state.

### Secondary

- **Alloy Facet** (`alloy`): the top face of the primary Cutout mark and occasional dimensional metadata.
- **Graphite Side** (`graphite-side`): the mark's receding side face and offset structural facets.
- **Reversed Face** (`reversed-face`) and **Reversed Alloy** (`reversed-alloy`): the light mark family on graphite backgrounds.

### Tertiary

- **Success** (`success`): healthy or safely completed product state.
- **Review Ochre** (`warning`) and **Review Wash** (`warning-soft`): attention that does not imply failure.
- **Failure Red** (`danger`): blocked, destructive, bounced, or unhealthy outcomes.

### Neutral

- **Graphite Mass** (`graphite`): navigation, primary text, monochrome marks, and the structural dark plane.
- **Raised Graphite** (`graphite-raised`): active navigation and dark-surface interaction feedback.
- **Mineral Ground** (`mineral`): the application canvas behind the current work.
- **Chalk Plane** (`chalk`): editors, inspectors, menus, dialogs, and readable working surfaces.
- **Muted Graphite** (`muted`): supporting copy and labels on light surfaces; dark navigation uses the corrected lighter label values implemented locally.
- **Mineral Line** (`line`): durable one-pixel separation between adjacent planes.
- **Soft Mineral** (`soft`) and **Soft Hover** (`soft-hover`): queue backgrounds, segmented controls, and restrained hover feedback.

**The One Guide Rule.** Cobalt is a scarce directional signal, not a decorative brand wash; use it only where the interface points, selects, progresses, or focuses.

**The Material Mark Rule.** The logo remains graphite and alloy on light ground or the fixed reversed facet family on graphite. Success, warning, error, and loading state never recolor the mark.

**The Contrast Continuity Rule.** Every keyboard target uses the same three-pixel Guide Cobalt outline with a two-pixel offset. Light-surface muted labels use the shipped darkened values, while graphite-surface labels use their corrected lighter values; focus and supporting text maintain at least 3:1 contrast in every context.

## Typography

**Display Font:** the native UI sans stack (ui-sans-serif with Apple system, BlinkMacSystemFont, Segoe UI, and sans-serif fallbacks)
**Body Font:** the same native UI sans stack
**Label Font:** the same native UI sans stack
**Wordmark Font:** Avenir Next with Avenir, Segoe UI, and sans-serif fallbacks

**Character:** Compact, measured application typography lets the material system carry identity without turning daily work into a campaign page. Weight and spacing establish hierarchy; ornamental display faces do not.

### Hierarchy

- **Headline** (670, 27px, 1.2 line-height): route titles and the Today greeting; mobile may reduce the greeting to 24px.
- **Title** (670, 22px, 1.28 line-height): the focal task or current high-value decision.
- **Body** (400, 15px, 1.62 line-height): correspondence, evidence, and primary application copy, generally constrained to 62–72 characters per line.
- **Supporting** (400, 14px, 1.6 line-height): explanation and secondary task context.
- **Label** (620–650, 12–13px): actions, state, metadata, and navigation without ornamental tracking.
- **Wordmark** (680, asset-scaled): the full NetworkPilot name paired with the Cutout mark; never replace it with an N or NP monogram.

**The Moderate Scale Rule.** Daily route headings establish place without behaving like marketing headlines; the normal product ceiling is 27–28px.

**The Sentence-Case Rule.** Navigation, actions, structural labels, and statuses read like ordinary interface language. Uppercase is limited to authored asset metadata, never used as routine product decoration.

## Layout

Desktop uses a fixed 240px graphite rail and a mineral workspace; from 761–900px the rail narrows to 216px. Primary pages begin with a compact route bar, then give the remaining viewport to one centered work face. Today uses an 860px conversation column. Candidate and Sent workspaces reach 1240px; Resumes reaches 1180px; Settings remains a narrower 920px operating document. Drafts pairs a 330px queue with one flexible message plane.

The spacing rhythm stays compact: 8–12px inside controls, 16–24px between related content, and 24–30px around desktop work regions. List and detail planes share boundaries instead of becoming separate cards. Each pane owns its scroll, and sticky context may add only a subtle scrolled edge.

At 760px and below, the sidebar becomes a fixed 56px graphite header and a 64px labeled bottom navigation. List-detail screens show one plane at a time, actions retain at least 44px targets, and long names, messages, filenames, and evidence wrap without horizontal overflow.

**The One Work Face Rule.** Every route presents one dominant editor, decision plane, list-detail register, or operating document—not a grid of equal-weight cards.

**The Responsive Recomposition Rule.** Mobile changes composition while preserving labels, hierarchy, and safe action placement; it is never a scaled-down desktop.

## Elevation & Depth

Depth is restrained and structural. Tonal faces and offset facets establish permanent hierarchy before shadow is considered. Chalk work planes use a quiet ambient lift; transient menus and dialogs receive stronger offset shadow because they temporarily move above the current task.

### Shadow Vocabulary

- **Register Lift** (`0 18px 44px #1d1e210d`): large chalk list-detail and operating planes over mineral ground.
- **Focal Settle** (`0 20px 46px #1d1e2116`): the single recommended task after its 460ms planar entrance.
- **Menu Offset** (`12px 18px 46px #1d1e2126`): compact transactional menus with a visible cut corner.
- **Command Lift** (`12px 18px 54px #1112163d`): the command surface over its graphite scrim.

**The Facet Before Shadow Rule.** Use tone, shared edges, and one offset face to express rank; shadow never substitutes for structure.

**The Temporary Lift Rule.** Strong shadow belongs only to a transient layer or the singular focal task, never every permanent panel.

## Shapes

Cutout Architecture uses familiar 8–10px controls, then clips one lower corner on authored planes. Focal surfaces and dialogs use an asymmetric 14px / 14px / 5px / 14px silhouette. Smaller identity and document cues echo the same logic at 8px / 8px / 3px / 8px. Pills remain limited to compact status or identity labels.

The Original Cutout mark is a compact faceted object: an asymmetric graphite shell, diagonal alloy top face, darker right face, lower-left break, and an inset chamber. Its silhouette is an object, not a letterform, network diagram, arrow, or cockpit emblem.

**The Single Cut Rule.** One clipped corner or offset facet is enough to establish the world; repeating the motif on every control turns structure into ornament.

**The Intact Object Rule.** Keep the Cutout's chamber, top facet, side facet, and asymmetric mass intact. Do not rotate, outline, flatten into an N or P, add nodes, or convert it into generic isometric decoration.

## Components

### Original Cutout Mark and Wordmarks

- **Primary Mark:** graphite face, alloy top, and graphite-side facet on mineral or chalk. Product placements use 28px on desktop, 26px in the mobile header, and 36px for the Today assistant cue.
- **Reversed Mark:** fixed light face and alloy facets on graphite. Dark-shell CSS uses context-corrected light facet values while the exported reversed source remains canonical for external use.
- **Favicon and App Icons:** use the dedicated square favicon at 16px and the graphite app-icon family at larger launcher sizes; do not squeeze the full depth mark into favicon scale.
- **Wordmarks:** pair the mark with the full `NetworkPilot` name in Avenir Next/Avenir/Segoe UI at 680 weight. Horizontal and compact compositions retain the full name.
- **Motion:** the authored motion grammar is a planar settle. The Today work face settles once over 460ms; loading may shift the mark's top and side facets over 1.25s. Reduced motion removes both and shows the final construction immediately.
- **Accessibility:** hide the SVG when adjacent text already names NetworkPilot. A standalone interactive mark receives the accessible name `NetworkPilot`; editorial alt text may read `NetworkPilot Cutout logo`.

### Graphite Navigation

- **Shell:** a 240px graphite mass with a subtle right boundary; it compacts to 216px before mobile.
- **Items:** 42px rows pair 19px line icons with sentence-case labels and the small-cut corner silhouette.
- **Active:** raised graphite, light text, and a three-pixel cobalt inset rail. Muted inactive labels use the corrected lighter graphite-surface values.
- **Mobile:** a graphite top bar keeps the reversed mark; the bottom navigation stays light and labeled.

### Buttons

- **Primary:** Guide Cobalt fill, chalk text, 10px corners, 44px minimum height, and compact 650-weight labels.
- **Hover / Pressed:** Deep Guide on hover with a small upward acknowledgement; enabled press scales to 98.5% where the local component supports it.
- **Secondary:** chalk fill, graphite text, and a mineral hairline; it stays visibly subordinate to the next action.
- **Focus / Disabled:** every variant uses the shared cobalt outline. Disabled controls remain legible with neutral fill and explicit state text.

### Segmented Navigation

- **Style:** a soft-mineral 10px group with two-pixel padding and 8px child segments.
- **Active:** the selected segment becomes chalk with graphite text and a quiet five-pixel ambient lift.
- **Mobile:** replace the segment row with a labeled 44px select when width is constrained.

### Work Planes and Registers

- **Focal Task:** a chalk plane with the asymmetric cutout corner, 26px padding, an offset graphite-side facet, and the one-time settle motion.
- **List-Detail Register:** soft-mineral queue beside a chalk editor or inspector, joined by one-pixel boundaries. Selection is a three-pixel cobalt inset rail, not an accent-filled card.
- **Operating Document:** Settings and similar dense surfaces use one chalk sheet with tonal header faces instead of stacked cards.

### Inputs / Fields

- **Style:** chalk background, mineral hairline, 10px corners, 44px minimum height, and 14–16px readable text.
- **Editor Fields:** subject and message fields may lose the surrounding box when the whole chalk plane already provides containment.
- **Focus / Error:** use the same cobalt focus outline everywhere; pair semantic color with nearby text and never rely on color alone.

### Command Surface

- **Trigger:** a quiet utility row at the bottom of the graphite rail.
- **Overlay:** a chalk dialog with a clipped lower corner over a translucent graphite scrim.
- **Selection:** soft mineral with a three-pixel cobalt inset rail; search, results, and footer remain one continuous plane.

## Do's and Don'ts

### Do:

- **Do** use graphite mass, mineral ground, chalk work planes, alloy facets, and Guide Cobalt as a clear material hierarchy.
- **Do** keep one dominant decision or editor in view and let healthy infrastructure recede.
- **Do** use asymmetric clipping and offset facets only at focal or structural moments.
- **Do** preserve the Original Cutout's complete faceted geometry and full NetworkPilot name.
- **Do** use the shared three-pixel cobalt focus outline, darkened muted labels on mineral and chalk, and corrected lighter labels on graphite.
- **Do** preserve 44px targets, visible labels, safe wrapping, and static reduced-motion fallbacks on compact screens.

### Don't:

- **Don't** retain or reintroduce the retired identity, palette, mark, or motion language.
- **Don't** turn the Cutout into an N or P monogram, node graph, route map, arrow, cockpit, radar, sparkle, rocket, or generic AI symbol.
- **Don't** flood the canvas with cobalt, gradients, glass, ornamental isometric scenes, or repeated 3D decoration.
- **Don't** encode success, warning, error, or loading state by recoloring the mark.
- **Don't** turn every section into a floating card or give permanent planes transient-layer shadow.
- **Don't** hide primary actions, lifecycle meaning, or navigation labels to make a compact viewport fit.
