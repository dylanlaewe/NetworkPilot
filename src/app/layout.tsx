import type { Metadata } from "next";
import "./globals.css";
import "./product.css";
import { GmailLifecyclePulse } from "./gmail-lifecycle-pulse";

export const metadata: Metadata = {
  title: {
    default: "NetworkPilot",
    template: "%s — NetworkPilot",
  },
  description: "A private workspace for thoughtful professional outreach planning.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const gmailLifecycleEnabled =
    process.env.NETWORKPILOT_GMAIL_ENABLED === "true" &&
    process.env.NETWORKPILOT_GMAIL_LIFECYCLE_SYNC_ENABLED !== "false";
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        {children}
        <GmailLifecyclePulse enabled={gmailLifecycleEnabled} />
      </body>
    </html>
  );
}
