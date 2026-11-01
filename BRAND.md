# NetworkPilot Brand

## Brand idea

**A · Original Cutout** is a compact faceted object with an inset chamber. Its asymmetric graphite mass, alloy top face, darker side face, and cut lower corner feel constructed, inspectable, and deliberate. The mark earns meaning through the NetworkPilot name and product behavior rather than pretending to be a literal network, route, N, P, or automation symbol.

**Cutout Architecture** extends the same material logic into the product: graphite structure, mineral ground, chalk work planes, alloy facets, and one cobalt guide. The identity makes NetworkPilot recognizable without making a private daily workspace loud.

## Direction study

The faceted family study compared four volume systems:

| Direction | Construction | Result |
| --- | --- | --- |
| **A · Original Cutout** | Asymmetric block, inset chamber, compact mass | **Chosen.** Most ownable silhouette, strongest small-size behavior, and enough mystery to gain meaning from the NetworkPilot name. |
| B · Bevel | Portal, visible faces, deeper volume | Clear depth, but more generic and architectural. |
| C · Split Volume | Fitted planes, tension, motion | Energetic, but the separated construction overemphasized motion. |
| D · Isoframe | Open cube, balanced planes, maximum dimension | Legible volume, but too close to generic isometric software branding. |

A second meaning study held the Original Cutout as the control against Routed Cutout, Heading Cutout, and Relay Cutout. The control remained strongest: explicit route, waypoint, and network cues made the object easier to explain but less distinctive. The selected identity is therefore the original object, paired consistently with the full NetworkPilot name.

## Logo system

- **Primary depth mark:** graphite face (`#191A1D`), alloy top (`#85888F`), and graphite side (`#3E4045`) on mineral or chalk.
- **Monochrome mark:** the complete silhouette and chamber in graphite for one-color production.
- **Reversed mark:** light face (`#F5F4F1`), light alloy (`#A2A5AC`), and reversed side (`#60636A`) on graphite.
- **Horizontal wordmark:** depth mark plus `NetworkPilot` in Avenir Next/Avenir/Segoe UI, 680 weight.
- **Compact wordmark:** depth mark centered above the full product name. Never abbreviate it to N or NP.
- **Product component:** 28px in the desktop shell, 26px in the mobile header, and 36px as the Today assistant cue. Do not shrink the full depth mark below 24px without a small-size check.
- **Favicon:** use `networkpilot-favicon.svg` at 16px; its square graphite tile and simplified chalk object are the optical cut for that scale.
- **App icon:** use the graphite rounded-square family with the reversed faceted object. Preserve the maskable safe zone.
- **Loading mark:** top and side facets may settle into the completed object. The mark never spins, pulses, or changes semantic color.
- **Clear space:** keep the outer mass, side facet, and chamber unobstructed; never crop the right facet or place text inside the chamber.

Do not rotate, skew, outline, add nodes, insert arrows, flatten the facets into an N or P, or replace the object with a node graph, route map, cockpit, radar, sparkle, rocket, or generic AI emblem.

## Color roles

| Role | Value | Use |
| --- | --- | --- |
| Graphite mass | `#191A1D` | Navigation, primary mark face, primary text, app icon ground |
| Mineral ground | `#F2F1ED` | Product canvas and social-card field |
| Chalk plane | `#FCFCFA` | Editors, inspectors, dialogs, readable work surfaces |
| Alloy facet | `#85888F` | Primary mark top face and dimensional cue |
| Graphite side | `#3E4045` | Primary mark side face and offset facet |
| Guide cobalt | `#3D5AF1` | Action, selection, progress, caret, and keyboard focus |
| Deep guide | `#2F48C9` | Cobalt hover and stronger active state |
| Muted graphite | `#666970` | Supporting labels on light surfaces |
| Mineral line | `#D7D5D0` | Durable plane boundaries |

Guide cobalt is not a logo color. Success, warning, and error remain separate semantic systems and never recolor the mark. The accessibility correction standardizes a three-pixel `#3D5AF1` focus outline with a two-pixel offset and uses the shipped darker light-surface labels plus lighter graphite-surface labels to maintain at least 3:1 contrast on graphite, mineral, and chalk.

## Typography, icons, and imagery

Daily product typography uses the native UI sans stack. Product headings normally stop at 27–28px, correspondence uses 15px with generous line height, and labels use 12–13px at 620–650 weight. The authored SVG wordmarks use Avenir Next/Avenir/Segoe UI at 680 weight with compact negative tracking.

Product icons remain compact line icons with rounded caps and joins, normally 18–20px at approximately 1.65px stroke weight. They are functional controls, not miniature Cutout marks.

Favor the product, real people, correspondence, and real work context. If dimensional illustration is needed, use one restrained cut plane or the mark itself. Avoid generic node networks, glowing brains, dashboards as decoration, literal cockpits, radar, rockets, and artificial “AI magic” scenes.

## Motion

The identity and product share one authored motion grammar: planar settle.

- The Today focal work face settles from a seven-pixel offset over 460ms with `cubic-bezier(.16,1,.3,1)` and then stays still.
- In product loading, the mark's top and side facets may settle over 1.25s with `cubic-bezier(.2,.8,.2,1)`.
- Static shell, wordmark, favicon, app-icon, email, and social placements do not animate.
- Under `prefers-reduced-motion: reduce`, the final object and final work plane appear immediately.

## Accessibility and labels

- When visible text already says NetworkPilot, mark the adjacent SVG decorative (`aria-hidden="true"`).
- When the mark stands alone as a link or control, give the interactive element the accessible name `NetworkPilot`.
- For editorial or social use, alt text may read: `NetworkPilot Cutout logo`.
- The exported primary SVG title is `NetworkPilot Cutout`; its description is `A compact faceted object with an inset chamber.`
- Never use logo color, facet position, or logo animation as the sole carrier of product status.
- Keyboard focus uses the shared cobalt outline; warning, error, and success retain explicit text or icon labels.

## Asset map

Canonical sources and implementation exports live in `public/brand/`:

- `networkpilot-mark.svg`, `networkpilot-mark-monochrome.svg`, and `networkpilot-mark-reversed.svg`
- `networkpilot-favicon.svg` and PNG favicon exports
- `networkpilot-app-icon.svg`, `networkpilot-mask-icon.svg`, and `networkpilot-maskable-icon.svg`
- Horizontal and compact wordmarks in primary, monochrome, and reversed variants
- `networkpilot-loading-mark.svg`
- `networkpilot-og-source.svg` and `networkpilot-og.png`
- `networkpilot-identity-sheet.svg` and `networkpilot-identity-sheet.png`
- PWA and Apple touch PNG exports

Raster exports carry provenance metadata and should be copied as binary files, not re-saved through an image editor. The selected identity is dated November 2026 on the identity sheet.
