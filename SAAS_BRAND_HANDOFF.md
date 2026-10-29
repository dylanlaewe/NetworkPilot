# NetworkPilot SaaS Brand Integration Handoff

## Why integration is deferred

The verified SaaS repository is `/Users/dylanlaewe/Projects/Active/network-pilot-saas`. On October 29, 2026 it had active uncommitted work in the exact brand integration surfaces: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/pricing/page.tsx`, `src/components/public-shell.tsx`, onboarding actions, auth routes, and related activation files. No SaaS files were changed, reset, or overwritten by the brand task.

Apply this handoff after the active maturity work is committed or moved to a non-overlapping branch.

## Shared package to copy unchanged

Copy the contents of this repository’s `public/brand/` directory to `network-pilot-saas/public/brand/`, excluding any QA-only files (none remain in the final package). The canonical sources are:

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

Copy the PNG exports and their embedded provenance metadata as binary files; do not re-save them through an image editor.

## File-by-file application

| SaaS file | Integration |
| --- | --- |
| `src/components/brand-mark.tsx` | Add the shared React `BrandMark` component from the personal app. Preserve decorative behavior when adjacent text names NetworkPilot; use an accessible name only when the mark stands alone. |
| `src/components/brand-mark.module.css` | Copy the static and loading styles. Keep the paired-turn draw as the only logo motion and preserve the reduced-motion static fallback. The standalone loading SVG is intentionally static; animation belongs in this component only. |
| `src/components/public-shell.tsx` | Replace both `.route-mark` placeholders in `PublicHeader` and `PublicFooter` with `<BrandMark/>`. Keep the existing truthful public copy and navigation. |
| `src/components/app-nav.tsx` | Replace desktop and mobile `.route-mark` placeholders with `<BrandMark/>`. Do not change route structure, workspace identity, guest state, or sign-out behavior. |
| `src/components/auth-entry.tsx` | Replace the auth `.route-mark` placeholder with `<BrandMark/>`. Keep the existing sign-in, sign-up, guest, Google, and email state logic unchanged. |
| `src/app/globals.css` | Remove the old `.route-mark`/child-`i` construction and its rotation/box-shadow hover treatment. Size the real SVG at 28px in product/public shells and 26px in the mobile bar. Do not animate static identity placements. |
| `src/app/layout.tsx` | Keep `APP_URL` as `metadataBase`; add the same icon family, manifest link, OG image metadata, Twitter image metadata, and `themeColor: #2f7568` used by the personal implementation. Preserve current title and truthful SaaS description. |
| `src/app/manifest.ts` | Change `background_color` to `#ffffff`, `theme_color` to `#2f7568`, and provide 192, 512, and maskable 512 PNG entries from `/brand/`. Preserve the SaaS start URL chosen by the product team. |
| `src/app/icon.svg` | Replace the placeholder N icon with `public/brand/networkpilot-app-icon.svg` geometry. |
| `src/app/favicon.ico` | Copy the generated 32px favicon from the personal app. |
| `src/app/app/loading.tsx` | Add the animated `BrandMark` before the loading skeleton or replace the circular loading-focus placeholder with it. Keep `role=status`, the live-region text, and the existing skeleton layout. |
| `src/app/error.tsx` | Replace the generic `!` route node with the static mark; keep the explicit recovery actions and error reference. Error meaning must remain in text, not in logo color. |
| `src/app/app/error.tsx` | Add the static mark near the error heading without replacing the warning copy or recovery actions. |
| `src/app/global-error.tsx` | Inline the two-path white/evergreen SVG beside the NetworkPilot name because this surface cannot rely on the normal shell. Update the old cream/dark-green inline colors to paper, charcoal, and evergreen. |
| `src/app/not-found.tsx` | No direct edit required after `PublicPage` uses the new brand component. Keep the route-recovery copy. |
| `src/app/page.tsx` | No structural redesign. The new `PublicHeader`/`PublicFooter` should carry the identity; use the Continuity Thread only once more if the hero needs a restrained product cue. Do not turn it into background decoration. |
| `src/app/login/page.tsx` | No direct edit required after `AuthEntry` is updated. |
| `src/app/signup/page.tsx` | No direct edit required after `AuthEntry` is updated. |
| `src/app/app/onboarding/page.tsx` | No structural change required. It inherits the product shell; do not introduce a separate onboarding visual identity. |
| `src/app/app/settings/**` | No page-level mark required. Settings, billing, integrations, team, and security inherit the product shell. Preserve provider and billing state semantics. |
| `src/app/app/operator/page.tsx` | No page-level mark required. Operator surfaces inherit the shell; keep operational density and alert semantics unchanged. |
| `src/lib/auth/email-delivery.ts` | Add a compact branded header to HTML email: 40–48px hosted PNG app icon from `${APP_URL}/brand/favicon-48.png` plus visible `NetworkPilot` text and an evergreen rule. Retain the plain-text product name, expiry, single-use, and ignore-if-unrequested copy. Use visible text as fallback when remote images are blocked. |

## Metadata values

Use these paths:

```ts
icons: {
  icon: [
    { url: "/brand/networkpilot-favicon.svg", type: "image/svg+xml", sizes: "any" },
    { url: "/brand/favicon-32.png", type: "image/png", sizes: "32x32" },
    { url: "/brand/favicon-16.png", type: "image/png", sizes: "16x16" },
  ],
  apple: [{ url: "/brand/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
  other: [{ rel: "mask-icon", url: "/brand/networkpilot-mask-icon.svg", color: "#2f7568" }],
},
openGraph: {
  images: [{ url: "/brand/networkpilot-og.png", width: 1200, height: 630, alt: "NetworkPilot — thoughtful outreach, one relationship at a time" }],
},
twitter: { card: "summary_large_image", images: ["/brand/networkpilot-og.png"] },
```

## Required SaaS verification after application

1. Run typecheck, lint, unit tests touching auth/email, and `next build`.
2. Capture marketing home, login/signup, onboarding, Today, billing/settings, operator, error, and loading states at 1440×900 and 390×844.
3. Confirm 16/24/32px icon legibility, monochrome/reversed variants, and the maskable safe zone.
4. Inspect rendered `<head>` output, `/manifest.webmanifest`, all icon responses, and the 1200×630 OG image.
5. Verify focus, reduced motion, long workspace names, guest accounts, email-image blocking, and no horizontal overflow.
6. Run the SaaS repository’s Impeccable detector once, then the independent finish reviewer with those screenshots.
