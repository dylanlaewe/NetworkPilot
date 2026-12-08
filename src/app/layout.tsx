import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./product.css";
import { GmailLifecyclePulse } from "./gmail-lifecycle-pulse";

const publicOrigin =
  process.env.NEXT_PUBLIC_NETWORKPILOT_URL?.trim() ||
  (process.env.NODE_ENV === "development" ? "http://localhost:3000" : undefined);
const socialImageUrl = publicOrigin
  ? new URL("/brand/networkpilot-og.png", publicOrigin).toString()
  : undefined;

export const metadata: Metadata = {
  metadataBase: publicOrigin ? new URL(publicOrigin) : undefined,
  title: {
    default: "NetworkPilot",
    template: "%s — NetworkPilot",
  },
  description: "A private workspace for thoughtful professional outreach planning.",
  applicationName: "NetworkPilot",
  manifest: "/manifest.webmanifest",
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
    type: "website",
    siteName: "NetworkPilot",
    title: "NetworkPilot",
    description: "Thoughtful outreach, one relationship at a time.",
    images: socialImageUrl
      ? [{ url: socialImageUrl, width: 1200, height: 630, alt: "NetworkPilot — thoughtful outreach, one relationship at a time" }]
      : undefined,
  },
  twitter: {
    card: "summary_large_image",
    title: "NetworkPilot",
    description: "Thoughtful outreach, one relationship at a time.",
    images: socialImageUrl ? [socialImageUrl] : undefined,
  },
};

export const viewport: Viewport = {
  themeColor: "#191a1d",
  colorScheme: "light",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const personalLive = process.env.NETWORKPILOT_PERSONAL_LIVE_DISCOVERY === "true";
  const privateWorkspace = process.env.NETWORKPILOT_PRIVATE_WORKSPACE === "true";
  const mode = (personalLive || privateWorkspace) && process.env.NETWORKPILOT_PERSONAL_MOCK === "true"
    ? "rehearsal" : personalLive ? "live" : privateWorkspace ? "private" : undefined;
  const gmailLifecycleEnabled =
    process.env.NETWORKPILOT_GMAIL_ENABLED === "true" &&
    process.env.NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED !== "false";
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body data-personal-square={personalLive || privateWorkspace ? "true" : undefined} data-personal-mode={mode}
        data-personal-build={mode ? process.env.NEXT_PUBLIC_NETWORKPILOT_BUILD_REVISION : undefined}>
        {children}
        <GmailLifecyclePulse enabled={gmailLifecycleEnabled} />
      </body>
    </html>
  );
}
