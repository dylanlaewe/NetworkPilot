# NetworkPilot SaaS Cutout Architecture Handoff

## Current integration status

The verified SaaS repository is `/Users/dylanlaewe/Projects/Active/network-pilot-saas`. It was clean when this handoff was refreshed on November 1, 2026. This documentation task did not modify that repository; applying the identity remains a separate implementation task.

The SaaS product truth, routes, auth behavior, billing, operator tools, guest mode, and existing public copy remain authoritative. This handoff changes identity, shared visual tokens, metadata, and the minimum shell styling needed to support them. It does not authorize a SaaS workflow redesign.

## Source of truth to copy

Copy this repository's `public/brand/` directory to `network-pilot-saas/public/brand/`. The canonical Cutout sources are:

- `networkpilot-mark.svg`
- `networkpilot-mark-monochrome.svg`
- `networkpilot-mark-reversed.svg`
- `networkpilot-favicon.svg`
- `networkpilot-app-icon.svg`
- `networkpilot-maskable-icon.svg`
- `networkpilot-mask-icon.svg`
- `networkpilot-wordmark-horizontal.svg`
- `networkpilot-wordmark-horizontal-monochrome.svg`
- `networkpilot-wordmark-horizontal-reversed.svg`
- `networkpilot-wordmark-compact.svg`
- `networkpilot-wordmark-compact-monochrome.svg`
- `networkpilot-wordmark-compact-reversed.svg`
- `networkpilot-loading-mark.svg`
- `networkpilot-og-source.svg`
- `networkpilot-identity-sheet.svg`

Copy PNG exports and their embedded provenance metadata as binary files; do not re-save them through an image editor. The primary mark is graphite/alloy, the reversed mark is the fixed light facet family, and Guide Cobalt is not a logo color.

## Shared implementation to port

Port the personal app's current `src/app/brand-mark.tsx` and `src/app/brand-mark.module.css` into SaaS-local components. Keep the three faceted paths and these behaviors:

- default size 28px;
- graphite face `#191A1D`, alloy top `#85888F`, graphite side `#3E4045`;
- contextual reversed values on graphite surfaces;
- loading-only top and side facet settle at 1.25s with `cubic-bezier(.2,.8,.2,1)`;
- no static-placement animation;
- `prefers-reduced-motion: reduce` removes facet animation;
- decorative SVG behavior when adjacent text already says NetworkPilot;
- accessible name `NetworkPilot` when the mark stands alone.

## File-by-file application

| SaaS file | Required integration |
| --- | --- |
| `src/components/brand-mark.tsx` | Add the shared faceted `BrandMark`. Preserve `size`, `appearance`, `loading`, `label`, and decorative semantics. |
| `src/components/brand-mark.module.css` | Port the graphite/alloy facets and settle keyframes. Keep loading motion facet-based; do not add path-draw animation. |
| `src/components/public-shell.tsx` | Replace both `.route-mark` placeholders in `PublicHeader` and `PublicFooter` with the real mark. Keep public navigation and truthful copy unchanged. |
| `src/components/app-nav.tsx` | Replace desktop and mobile `.route-mark` placeholders with the real mark. Use the reversed facet values on the graphite rail/top bar; preserve workspace, guest, route, and sign-out behavior. |
| `src/components/auth-entry.tsx` | Replace the auth `.route-mark` placeholder with the primary Cutout. Keep all Google, email, guest, preview, and recovery states unchanged. |
| `src/app/globals.css` | Remove the old `.route-mark`/child-`i` construction and any rotation or decorative hover. Introduce Cutout Architecture tokens, the three-pixel `#3D5AF1` focus outline with two-pixel offset, and corrected muted labels. Keep existing page behavior intact. |
| `src/app/layout.tsx` | Preserve `APP_URL` as `metadataBase`, current title, SaaS description, authors, and robots. Add the full icon family, OG/Twitter image metadata, manifest, and graphite theme color listed below. |
| `src/app/manifest.ts` | Preserve the SaaS start URL `/`. Set `background_color` to `#f2f1ed`, `theme_color` to `#191a1d`, and add 192, 512, and maskable 512 PNG entries. |
| `src/app/icon.svg` | Replace the placeholder icon with `networkpilot-app-icon.svg` geometry. |
| `src/app/favicon.ico` | Copy the generated 32px favicon from the personal app. |
| `src/app/app/loading.tsx` | Add `<BrandMark loading />` to the existing status/skeleton. Keep `role="status"`, live-region text, and the current skeleton layout. |
| `src/app/error.tsx` | Replace the generic `!` route node with the static Cutout. Keep recovery actions and error reference; error meaning remains in text, not logo color. |
| `src/app/app/error.tsx` | Add the static Cutout near the error heading without changing the no-auto-retry statement, Help path, or recovery actions. |
| `src/app/global-error.tsx` | Inline the three faceted paths because this surface cannot depend on the normal shell. Use mineral `#F2F1ED`, graphite `#191A1D`, alloy `#85888F`, graphite side `#3E4045`, and the cobalt action color. |
| `src/app/not-found.tsx` | No direct change is required after `PublicPage` uses the real mark. Keep route-recovery copy. |
| `src/app/page.tsx` | No structural redesign. The shared public header/footer carry the identity; if the hero uses the mark, use it once as a product cue rather than background decoration. |
| `src/app/login/page.tsx` | No direct change is required after `AuthEntry` is updated. |
| `src/app/signup/page.tsx` | No direct change is required after `AuthEntry` is updated. |
| `src/app/app/onboarding/page.tsx` | No separate onboarding identity. Inherit the app shell and preserve activation semantics. |
| `src/app/app/settings/**` | No page-level mark. Inherit the shell and preserve provider, team, security, integration, and billing state. |
| `src/app/app/operator/page.tsx` | No page-level mark. Preserve operational density and explicit alert semantics. |
| `src/lib/auth/email-delivery.ts` | Add a compact branded HTML header: hosted 40–48px app-icon PNG plus visible `NetworkPilot` text. Use visible text as fallback when images are blocked. Change email ink to graphite, supporting copy to the corrected muted value, and CTA to Guide Cobalt; preserve plain text, expiry, single-use, and ignore-if-unrequested copy. |

## Shared Cutout Architecture values

| Token | Value | SaaS use |
| --- | --- | --- |
| Graphite | `#191A1D` | Product rail, primary text, metadata theme color |
| Mineral | `#F2F1ED` | Application and manifest background |
| Chalk | `#FCFCFA` | Editors, panels, menus, dialogs |
| Alloy | `#85888F` | Primary mark top facet |
| Graphite side | `#3E4045` | Primary mark side facet and offset facets |
| Guide Cobalt | `#3D5AF1` | Primary actions, selection, caret, and focus |
| Deep Guide | `#2F48C9` | Cobalt hover |
| Muted Graphite | `#666970` | Supporting labels on light surfaces |
| Mineral Line | `#D7D5D0` | Durable boundaries |

The focus treatment is `outline: 3px solid #3D5AF1; outline-offset: 2px`. Confirm at least 3:1 contrast on graphite, mineral, and chalk. Use the lighter shipped dark-surface labels for the graphite rail rather than reusing `#666970` there.

## Metadata values

Use these personal-app paths while preserving the SaaS title and copy:

```ts
icons: {
  icon: [
    { url: "/brand/networkpilot-favicon.svg", type: "image/svg+xml", sizes: "any" },
    { url: "/brand/favicon-32.png", type: "image/png", sizes: "32x32" },
    { url: "/brand/favicon-16.png", type: "image/png", sizes: "16x16" },
  ],
  apple: [{ url: "/brand/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
  other: [{ rel: "mask-icon", url: "/brand/networkpilot-mask-icon.svg", color: "#191a1d" }],
},
openGraph: {
  images: [{
    url: "/brand/networkpilot-og.png",
    width: 1200,
    height: 630,
    alt: "NetworkPilot — thoughtful outreach, one relationship at a time",
  }],
},
twitter: { card: "summary_large_image", images: ["/brand/networkpilot-og.png"] },
```

Use `themeColor: "#191a1d"` in the viewport metadata. The mask icon color is graphite, not cobalt. The OG asset already contains the mineral field, graphite mass, faceted mark, and a narrow cobalt guide.

## Required SaaS verification

1. Run typecheck, lint, unit tests touching auth/email, and `next build`.
2. Capture marketing home, pricing, login, signup, onboarding, Today, settings/billing, operator, loading, not-found, page-error, workspace-error, and global-error states at 1440×900 and 390×844.
3. Confirm the primary, monochrome, reversed, favicon, app-icon, and maskable variants at their shipped sizes and backgrounds.
4. Inspect rendered `<head>`, `/manifest.webmanifest`, icon responses, mask-icon color, theme color, and the 1200×630 OG image.
5. Verify the three-pixel cobalt focus outline on graphite, mineral, and chalk; dark-surface muted labels; reduced motion; long workspace names; guest accounts; and no horizontal overflow.
6. Verify the mark never changes color to represent success, warning, error, loading, provider health, or billing state.
7. Test email with remote images enabled and blocked; visible NetworkPilot text, action, expiry, and single-use copy must remain understandable.
8. Run the SaaS repository's Impeccable detector, then its independent finish review with the final screenshots.
