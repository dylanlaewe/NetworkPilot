import { NextResponse } from "next/server";
import { openPersonalLive } from "@/infrastructure/sqlite/personal-live-discovery";
import { checkPersonalGmail, ownerGmailConnection, personalGmailStore } from "@/infrastructure/sqlite/personal-gmail";
import { beginLocalGmailReauthorization, readGmailConfig } from "@/infrastructure/providers/gmail";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const port = process.env.NETWORKPILOT_PERSONAL_LIVE_PORT;
  const host = request.headers.get("host");
  if (!port || (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || request.headers.get("origin") !== `http://${host}`)
    return new Response(null, { status: 403 });
  const origin = `http://${host}`;
  const settings = (status: string) => NextResponse.redirect(`${origin}/?gmailStatus=${status}#sending-mailbox`, 303);
  try {
    const form = await request.formData();
    if (form.get("operation") === "verify") {
      const repository = openPersonalLive();
      try { await checkPersonalGmail(repository); } finally { repository.close(); }
      return settings("verified");
    }
    if (form.get("operation") !== "connect") return settings("gmail-reauthorization-failed");
    openPersonalLive(true).close();
    const expected = ownerGmailConnection()?.accountEmail;
    if (!expected) return settings("gmail-account-unpinned");
    const url = await beginLocalGmailReauthorization({
      config: readGmailConfig(process.env), expectedAccount: expected, store: personalGmailStore,
      returnOrigin: origin, returnPath: "/", metadata: {
        getGmailConnectionMetadata: () => null,
        saveGmailConnectionMetadata(metadata) {
          const repository = openPersonalLive();
          try { repository.saveGmailConnectionMetadata(metadata); } finally { repository.close(); }
        },
      },
    });
    return NextResponse.redirect(url, 303);
  } catch {
    return settings("gmail-connection-check-failed");
  }
}
