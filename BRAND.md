# NetworkPilot Brand

## Brand idea

**Continuity Thread** is a pair of open correspondence turns with a shared passage. One side carries the thoughtful message, the other carries the next turn, and the open center leaves room for the useful relationship action that follows. The forms never close into a knot: NetworkPilot preserves continuity without implying automation, certainty, or a finished relationship.

Use the identity to make the product recognizable, not louder. NetworkPilot remains a quiet conversational workspace with white work surfaces, mist-gray navigation, charcoal ink, and restrained evergreen.

## Direction study

Three original directions were tested in one color at 16, 24, and 32 pixels:

| Direction | Idea | Result |
| --- | --- | --- |
| **Continuity Thread** | Paired open correspondence turns sharing a forward passage | **Chosen.** Meaningful without text, flexible across product, auth, email, and marketing, and supported by a distinct optical favicon cut. |
| Reply Fold | A folded message edge turning outward into a reply | Strong for email, but read too narrowly as “send” and weakened the relationship-history story. |
| Contact Index | An address-book tab with a forward opening | Useful and legible, but felt static and CRM-like rather than conversational. |

The chosen direction also outperformed catalog-inspired alternatives that depended on dense grids, coded labels, or interface spectacle. Those systems conflicted with NetworkPilot’s calm operating environment; their useful discipline survives as strict small-size geometry, systematic spacing, and one purposeful loading motion.

## Logo system

- **Primary mark:** evergreen Continuity Thread on white or mist.
- **Horizontal wordmark:** primary mark plus `NetworkPilot` in the platform UI sans, 650 weight.
- **Compact wordmark:** primary mark plus a two-line full name. Do not abbreviate it to “NP.”
- **Monochrome:** charcoal on light backgrounds.
- **Reversed:** white on charcoal or evergreen.
- **App icon:** white Continuity Thread on an evergreen rounded square.
- **Optical favicon:** at 16 pixels, use `networkpilot-favicon.svg`; its wider central separation keeps both open terminals distinct. Do not use this simplified cut above favicon scale.
- **Minimum size:** 24 CSS pixels for the primary mark; 16 pixels for the optical favicon; 24 pixels for the app icon; 120 pixels wide for the horizontal wordmark.
- **Clear space:** keep at least one stroke width around the mark and half the mark’s height around a wordmark.

Do not rotate, close, interweave, outline twice, add nodes, add sparkles, place text inside the path, or recolor the mark with semantic warning/error colors.

## Color roles

| Role | Value | Use |
| --- | --- | --- |
| Evergreen signal | `#2F7568` | Primary mark, focus, selection, progress, healthy state |
| Deep evergreen | `#28665B` | Hover or stronger interaction state |
| Charcoal ink | `#202123` | Wordmarks, primary text, decisive actions |
| Paper | `#FFFFFF` | Reading and writing surfaces |
| Mist | `#F7F7F8` | Navigation and quiet grouped surfaces |
| Hairline | `#E5E5E7` | Durable boundaries |

Evergreen remains scarce. Blue, ochre, and red retain semantic meanings and never become logo colors.

## Typography, icons, and imagery

Use the native UI sans stack already defined by the product. Hierarchy comes from moderate scale, 400–650 weights, compact tracking, and generous line height. The wordmark is typeset rather than treated as a decorative display face.

Product icons are compact line icons with rounded caps and joins, normally 18–20 pixels and approximately 1.6px stroke weight. Do not mix filled pictograms, emoji, or ornamental AI imagery into the system.

Favor real people, correspondence, and work context when imagery is useful. Otherwise use the product itself. Avoid generic node networks, glowing brains, dashboards-as-decoration, rockets, radar, and artificial “AI magic” scenes.

## Motion

The static mark does not wiggle, pulse, or rotate. A loading or connection state may draw the open thread once per cycle with an ease-out curve in the product component. Under `prefers-reduced-motion: reduce`, show the complete static mark immediately. The standalone `networkpilot-loading-mark.svg` is deliberately static so embedded documents and third-party surfaces cannot bypass that preference.

## Accessibility and labels

- When the full product name is visible beside the mark, mark the SVG decorative (`aria-hidden="true"`).
- When the mark stands alone as a link or control, give the interactive element the accessible name `NetworkPilot`.
- For editorial or social use, alt text may read: `NetworkPilot Continuity Thread logo`.
- Do not encode status with the logo or color alone.
- White on evergreen and charcoal on white both exceed WCAG AA for their intended uses.

## Asset map

Source SVGs and implementation exports live in `public/brand/`. The primary source is `networkpilot-mark.svg`; `networkpilot-favicon.svg` is the 16px optical cut; the social-card source is `networkpilot-og-source.svg`. Horizontal and compact wordmarks each ship in evergreen, monochrome, and reversed variants. Raster exports are generated from these source files and should not be hand-edited.
